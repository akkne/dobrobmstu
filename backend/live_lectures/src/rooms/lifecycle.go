package rooms

import (
	"context"
	"log"
	"time"

	"github.com/jackc/pgx/v5"
)

func (o operation) revoke(r *room, m *member, kind string) error {
	var target *string
	if m == nil {
		r.state = "ending"
	} else {
		target = &m.id
		m.state = "left"
		m.expires = o.now
		if kind == "remove" {
			m.state = "removing"
			m.removed = &o.now
		}
		if err := o.saveMember(*m); err != nil {
			return err
		}
	}
	r.revision++
	if err := o.saveRoom(*r); err != nil {
		return err
	}
	_, err := o.tx.Exec(o.ctx, `INSERT INTO "AccessChanges" ("RoomId","Revision","Kind","TargetAdmissionId","ChatApplied","MediaApplied") VALUES($1,$2,$3,$4,false,false)`, r.id, r.revision, kind, target)
	return err
}

func sleep(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

type stageError struct {
	stage string
	cause error
}

func (e *stageError) Stage() string { return e.stage }
func (e *stageError) Error() string { return e.stage }
func (e *stageError) Unwrap() error { return e.cause }

// Run retains the same row lock as the preceding controller for its entire lifetime.
func (s *Service) Run(ctx context.Context) (failure error) {
	stage := "migrations"
	defer func() {
		if failure != nil {
			failure = &stageError{stage, failure}
		}
	}()
	if err := s.migrate(ctx); err != nil {
		return err
	}
	stage = "leader"
	leader, err := pgx.ConnectConfig(ctx, s.db.Config().ConnConfig.Copy())
	if err != nil {
		return err
	}
	defer leader.Close(context.Background())
	tx, err := leader.Begin(ctx)
	if err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `UPDATE "ControllerLocks" SET "Held"=true WHERE "Id"=1`)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return fail(503, "database_unavailable")
	}
	stage = "reconcile"
	defer s.ready.Store(false)
	var lastWarning time.Time
	for {
		recovery, cancel := context.WithTimeout(ctx, 10*time.Second)
		err = s.media.Recover(recovery)
		cancel()
		if err == nil {
			break
		}
		if time.Since(lastWarning) >= time.Minute {
			log.Print("media recovery pending")
			lastWarning = time.Now()
		}
		if err = sleep(ctx, 2*time.Second); err != nil {
			return err
		}
	}
	for {
		if _, err = tx.Exec(ctx, `SELECT 1`); err != nil {
			return err
		}
		if err = s.expire(ctx); err != nil {
			return err
		}
		if err = s.apply(ctx); err != nil {
			return err
		}
		s.ready.Store(true)
		if err = sleep(ctx, time.Second); err != nil {
			return err
		}
	}
}

func (s *Service) expire(ctx context.Context) error {
	_, err := s.write(ctx, Command{}, func(o operation) (Result, error) {
		rows, err := o.tx.Query(ctx, `SELECT `+roomFields+` FROM "LiveRooms" r WHERE "State"='live' AND
		("HostDeadlineAt"<=$1 OR EXISTS(SELECT FROM "RoomMembers" m WHERE m."RoomId"=r."Id" AND m."State"='present' AND m."ExpiresAt"<=$1))`, o.now)
		if err != nil {
			return Result{}, err
		}
		rooms, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (room, error) { return scanRoom(row) })
		if err != nil {
			return Result{}, err
		}
		for _, r := range rooms {
			if !r.deadline.After(o.now) {
				if err = o.revoke(&r, nil, "end"); err != nil {
					return Result{}, err
				}
				continue
			}
			rows, err := o.tx.Query(ctx, `SELECT `+memberFields+` FROM "RoomMembers" WHERE "RoomId"=$1 AND "State"='present' AND "ExpiresAt"<=$2 ORDER BY "UserId"`, r.id, o.now)
			if err != nil {
				return Result{}, err
			}
			members, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (member, error) { return scanMember(row) })
			if err != nil {
				return Result{}, err
			}
			for _, m := range members {
				if err = o.revoke(&r, &m, "expire"); err != nil {
					return Result{}, err
				}
			}
		}
		return Result{}, nil
	})
	return err
}

type change struct {
	room        string
	rev         int64
	kind        string
	target      *string
	chat, media bool
}

func (s *Service) apply(ctx context.Context) error {
	rows, err := s.db.Query(ctx, `SELECT "RoomId"::text,"Revision","Kind","TargetAdmissionId"::text,"ChatApplied","MediaApplied" FROM "AccessChanges" WHERE NOT ("ChatApplied" AND "MediaApplied") ORDER BY "RoomId","Revision"`)
	if err != nil {
		return err
	}
	changes, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (change, error) {
		var c change
		err := row.Scan(&c.room, &c.rev, &c.kind, &c.target, &c.chat, &c.media)
		return c, err
	})
	if err != nil {
		return err
	}
	var blockedRoom string
	for _, c := range changes {
		chatDone, mediaDone := c.chat, c.media
		budget, cancel := context.WithTimeout(ctx, 5*time.Second)
		var mediaResult chan bool
		if !mediaDone {
			mediaResult = make(chan bool, 1)
			go func() { mediaResult <- s.media.Close(budget, c.room, c.target) == nil }()
		}
		if !chatDone && blockedRoom != c.room {
			chatDone = s.chat.Apply(budget, c.room, c.rev, c.kind == "end") == nil
		}
		if mediaResult != nil {
			mediaDone = <-mediaResult
		}
		cancel()
		if !chatDone {
			blockedRoom = c.room
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if c.chat == chatDone && c.media == mediaDone {
			continue
		}
		_, err = s.write(ctx, Command{}, func(o operation) (Result, error) {
			if _, err := o.tx.Exec(ctx, `UPDATE "AccessChanges" SET "ChatApplied"=$3,"MediaApplied"=$4 WHERE "RoomId"=$1 AND "Revision"=$2`, c.room, c.rev, chatDone, mediaDone); err != nil {
				return Result{}, err
			}
			if chatDone && mediaDone {
				switch c.kind {
				case "end":
					_, err := o.tx.Exec(ctx, `UPDATE "LiveRooms" SET "State"='ended',"EndedAt"=$2 WHERE "Id"=$1 AND "State"='ending'`, c.room, o.now)
					return Result{}, err
				case "remove":
					_, err := o.tx.Exec(ctx, `UPDATE "RoomMembers" SET "State"='removed' WHERE "RoomId"=$1 AND "AdmissionId"=$2 AND "State"='removing'`, c.room, c.target)
					return Result{}, err
				}
			}
			return Result{}, nil
		})
		if err != nil {
			return err
		}
		if !chatDone || !mediaDone {
			log.Printf("access change pending revision=%d chat=%t media=%t", c.rev, chatDone, mediaDone)
		}
	}
	return nil
}
