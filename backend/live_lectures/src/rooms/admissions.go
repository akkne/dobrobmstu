package rooms

import (
	"context"
	"errors"
	"time"

	"burmalstu/calling-service/src/contracts"
	"github.com/jackc/pgx/v5"
)

func (o operation) verify(r room, m member) error {
	p := o.c.Profile
	if p.Role == "teacher" && r.host == p.ID && m.role == "host" {
		return nil
	}
	if p.Role != "student" || m.role != "listener" || !matches(o.c.AdmissionToken, o.s.admission(r.id, p.ID, m.id)) {
		return hidden()
	}
	return nil
}
func (o operation) require(r room) (contracts.Access, error) {
	var empty contracts.Access
	m, err := o.member(o.c.Profile.ID)
	if err != nil {
		return empty, err
	}
	if err = o.verify(r, m); err != nil {
		return empty, err
	}
	if err = r.live(o.now); err != nil {
		return empty, err
	}
	if m.state == "removed" || m.state == "removing" {
		return empty, fail(403, "participant_removed")
	}
	if m.state != "present" || !m.expires.After(o.now) {
		return empty, fail(410, "admission_expired")
	}
	return contracts.Access{RoomID: r.id, UserID: m.user, DisplayName: m.name, AdmissionID: m.id, IsHost: m.role == "host", Revision: r.revision, ExpiresAt: m.expires}, nil
}

func (s *Service) Require(ctx context.Context, p contracts.Profile, roomID, admissionToken string) (contracts.Access, error) {
	var access contracts.Access
	_, err := s.read(ctx, Command{Profile: p, RoomID: roomID, AdmissionToken: admissionToken}, func(o operation) (Result, error) {
		r, err := o.room()
		if err != nil {
			return Result{}, err
		}
		access, err = o.require(r)
		return Result{}, err
	})
	return access, dbError(err)
}

func (o operation) admission(r room, m member) object {
	return object{"room": r.dto(), "admissionId": m.id, "admissionToken": o.s.admission(r.id, m.user, m.id), "expiresAt": m.expires}
}
func (o operation) admit() (Result, error) {
	p := o.c.Profile
	if p.Role != "student" {
		return Result{}, fail(403, "forbidden")
	}
	secret := o.c.Token
	if len(secret) == 0 || len(secret) > 256 {
		return Result{}, fail(400, "invalid_input")
	}
	r, err := o.room()
	if errors.Is(err, pgx.ErrNoRows) {
		return Result{}, fail(404, "invalid_invitation")
	}
	if err != nil {
		return Result{}, err
	}
	m, err := o.member(p.ID)
	fresh := errors.Is(err, pgx.ErrNoRows)
	if err != nil && !fresh {
		return Result{}, err
	}
	hash := digest(secret)
	duplicate := !fresh && m.id == o.c.TargetID && m.hash != nil && matches(*m.hash, hash)
	general := r.until.After(o.now) && matches(secret, o.s.invite(r.id, "", r.version, r.until))
	personal := m.personal != nil && m.personal.After(o.now) && matches(secret, o.s.invite(r.id, p.ID, m.version, *m.personal))
	lesson := matches(secret, o.lessonToken(r, o.now)) || matches(secret, o.lessonToken(r, o.now.Add(-5*time.Minute)))
	if !duplicate && !general && !personal && !lesson {
		return Result{}, fail(404, "invalid_invitation")
	}
	if err = r.live(o.now); err != nil {
		return Result{}, err
	}
	if (m.state == "removed" || m.state == "removing") && !personal {
		return Result{}, fail(403, "participant_removed")
	}
	if duplicate {
		if m.state != "present" || !m.expires.After(o.now) {
			return Result{}, fail(410, "admission_expired")
		}
		return ok(o.admission(r, m)), nil
	}
	var used bool
	err = o.tx.QueryRow(o.ctx, `SELECT EXISTS(SELECT FROM "RoomMembers" WHERE "RoomId"=$1 AND "AdmissionId"=$2) OR EXISTS(SELECT FROM "AccessChanges" WHERE "RoomId"=$1 AND "TargetAdmissionId"=$2)`, r.id, o.c.TargetID).Scan(&used)
	if err != nil {
		return Result{}, err
	}
	if used {
		return Result{}, fail(409, "id_conflict")
	}
	if m.state == "present" && m.expires.After(o.now) {
		return Result{}, fail(409, "admission_exists")
	}
	var count int
	err = o.tx.QueryRow(o.ctx, `SELECT count(*) FROM "RoomMembers" WHERE "RoomId"=$1 AND "Role"='listener' AND "State"='present' AND "ExpiresAt">$2`, r.id, o.now).Scan(&count)
	if err != nil {
		return Result{}, err
	}
	if count >= 100 {
		return Result{}, fail(409, "room_full")
	}
	if m.state == "present" {
		if err = o.revoke(&r, &m, "expire"); err != nil {
			return Result{}, err
		}
	}
	m.room = r.id
	m.user = p.ID
	m.name = p.DisplayName
	m.role = "listener"
	m.state = "present"
	m.id = o.c.TargetID
	m.hash = &hash
	m.joined = o.now
	m.last = o.now
	m.expires = o.now.Add(45 * time.Second)
	m.personal = nil
	m.removed = nil
	if err = o.saveMember(m); err != nil {
		return Result{}, err
	}
	return created(prefix+r.id+"/admissions/"+m.id, o.admission(r, m)), nil
}
func (o operation) self() (room, member, error) {
	r, err := o.room()
	if err != nil {
		return r, member{}, err
	}
	m, err := o.member(o.c.Profile.ID)
	if err != nil {
		return r, m, err
	}
	return r, m, o.verify(r, m)
}
func (o operation) heartbeat() (Result, error) {
	r, m, err := o.self()
	if err != nil {
		return Result{}, err
	}
	if err = r.live(o.now); err != nil {
		return Result{}, err
	}
	if m.state == "removed" || m.state == "removing" {
		return Result{}, fail(403, "participant_removed")
	}
	if m.state != "present" || !m.expires.After(o.now) {
		if m.role != "host" {
			return Result{}, fail(410, "admission_expired")
		}
		if m.state == "present" {
			if err = o.revoke(&r, &m, "expire"); err != nil {
				return Result{}, err
			}
		}
		m.id = randomID()
		m.state = "present"
		m.joined = o.now
	}
	if m.role == "host" {
		deadline := o.now.Add(2 * time.Minute)
		r.deadline = &deadline
		if err = o.saveRoom(r); err != nil {
			return Result{}, err
		}
	}
	m.last = o.now
	m.expires = o.now.Add(45 * time.Second)
	if err = o.saveMember(m); err != nil {
		return Result{}, err
	}
	return ok(object{"expiresAt": m.expires}), nil
}
func (o operation) leave() (Result, error) {
	r, m, err := o.self()
	if err != nil {
		return Result{}, err
	}
	switch r.state {
	case "ending":
		return pending(nil), nil
	case "ended":
		return noContent(), nil
	}
	if m.state == "present" {
		if err = o.revoke(&r, &m, "leave"); err != nil {
			return Result{}, err
		}
		return pending(nil), nil
	}
	var waiting bool
	err = o.tx.QueryRow(o.ctx, `SELECT EXISTS(SELECT FROM "AccessChanges" WHERE "RoomId"=$1 AND "TargetAdmissionId"=$2 AND NOT ("ChatApplied" AND "MediaApplied"))`, r.id, m.id).Scan(&waiting)
	if err != nil {
		return Result{}, err
	}
	if waiting {
		return pending(nil), nil
	}
	return noContent(), nil
}
func (o operation) moderate() (Result, error) {
	r, err := o.owner()
	if err != nil {
		return Result{}, err
	}
	if err = r.live(o.now); err != nil {
		return Result{}, err
	}
	if o.c.Operation == RemoveParticipant && r.host == o.c.TargetID {
		return Result{}, fail(403, "forbidden")
	}
	m, err := o.member(o.c.TargetID)
	if err != nil {
		return Result{}, err
	}
	if o.c.Operation == RemoveParticipant {
		if m.state == "removed" {
			return noContent(), nil
		}
		if m.state != "removing" {
			if err = o.revoke(&r, &m, "remove"); err != nil {
				return Result{}, err
			}
		}
		return pending(nil), nil
	}
	if m.state == "removing" {
		return pending(nil), nil
	}
	if m.state != "removed" {
		return Result{}, hidden()
	}
	if m.personal == nil || !m.personal.After(o.now) {
		until := o.now.Add(15 * time.Minute)
		m.personal = &until
		m.version++
		if err = o.saveMember(m); err != nil {
			return Result{}, err
		}
	}
	return o.invitation(r, m.user, m.version, *m.personal), nil
}
func (o operation) removals() (Result, error) {
	r, err := o.owner()
	if err != nil {
		return Result{}, err
	}
	if err = r.live(o.now); err != nil {
		return Result{}, err
	}
	rows, err := o.tx.Query(o.ctx, `SELECT "UserId"::text,"DisplayName","RemovedAt" FROM "RoomMembers" WHERE "RoomId"=$1 AND "State" IN ('removing','removed') ORDER BY "RemovedAt" DESC,"UserId"`, r.id)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []object{}
	for rows.Next() {
		var id, name string
		var removed time.Time
		if err := rows.Scan(&id, &name, &removed); err != nil {
			return Result{}, err
		}
		items = append(items, object{"userId": id, "displayName": name, "removedAt": removed})
	}
	if err = rows.Err(); err != nil {
		return Result{}, err
	}
	return ok(object{"items": items}), nil
}
func (s *Service) roster(ctx context.Context, c Command) (Result, error) {
	var asOf time.Time
	var members []member
	_, err := s.read(ctx, c, func(o operation) (Result, error) {
		r, err := o.room()
		if err != nil {
			return Result{}, err
		}
		if _, err = o.require(r); err != nil {
			return Result{}, err
		}
		asOf = o.now
		rows, err := o.tx.Query(ctx, `SELECT `+memberFields+` FROM "RoomMembers" WHERE "RoomId"=$1 AND "State"='present' AND "ExpiresAt">$2 ORDER BY ("Role"<>'host'),"JoinedAt","UserId"`, r.id, asOf)
		if err != nil {
			return Result{}, err
		}
		members, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (member, error) { return scanMember(row) })
		return Result{}, err
	})
	if err != nil {
		return Result{}, err
	}
	// A media operation may itself recheck admission. Release the database connection first.
	connected, err := s.media.ConnectedAdmissions(ctx, c.RoomID)
	if err != nil {
		return Result{}, fail(503, "media_unavailable")
	}
	if _, err = s.Require(ctx, c.Profile, c.RoomID, c.AdmissionToken); err != nil {
		return Result{}, err
	}
	items := make([]object, 0, len(members))
	for _, m := range members {
		presence := "online"
		if m.last.Add(20 * time.Second).Before(asOf) {
			presence = "reconnecting"
		}
		audio := "waiting"
		if connected[m.id] {
			audio = "connected"
		}
		items = append(items, object{"userId": m.user, "displayName": m.name, "role": m.role, "joinedAt": m.joined, "presence": presence, "audio": audio})
	}
	return ok(object{"asOf": asOf, "count": len(items), "items": items}), nil
}
