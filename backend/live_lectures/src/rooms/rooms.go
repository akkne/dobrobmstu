package rooms

import (
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const prefix = "/api/v1/live-rooms/"
const epochTicks int64 = 621355968000000000

func ticks(t time.Time) int64 { return epochTicks + t.Unix()*10000000 + int64(t.Nanosecond()/100) }
func (o operation) owner() (room, error) {
	if o.c.Profile.Role != "teacher" {
		return room{}, fail(403, "forbidden")
	}
	r, err := o.room()
	if err != nil {
		return r, err
	}
	if r.host != o.c.Profile.ID {
		return r, hidden()
	}
	return r, nil
}
func (o operation) list() (Result, error) {
	if o.c.Profile.Role != "teacher" {
		return Result{}, fail(403, "forbidden")
	}
	size := 50
	if o.c.Limit != nil {
		size = *o.c.Limit
	}
	if size < 1 || size > 100 {
		return Result{}, fail(400, "invalid_input")
	}
	query := `SELECT ` + roomFields + ` FROM "LiveRooms" WHERE "HostUserId"=$1 AND "State"<>'ended'`
	args := []any{o.c.Profile.ID, size + 1}
	if o.c.Cursor != "" {
		raw, err := base64.RawURLEncoding.DecodeString(o.c.Cursor)
		parts := strings.Split(string(raw), "/")
		if err != nil || len(parts) != 2 || !isUUID(parts[1]) {
			return Result{}, fail(400, "invalid_input")
		}
		n, err := strconv.ParseInt(parts[0], 10, 64)
		if err != nil || n < 0 || n > 3155378975999999999 {
			return Result{}, fail(400, "invalid_input")
		}
		offset := n - epochTicks
		t := time.Unix(offset/10000000, offset%10000000*100).UTC()
		query += ` AND (COALESCE("PreparedAt","StartedAt"),"Id") < ($3,$4)`
		args = append(args, t, parts[1])
	}
	rows, err := o.tx.Query(o.ctx, query+` ORDER BY COALESCE("PreparedAt","StartedAt") DESC,"Id" DESC LIMIT $2`, args...)
	if err != nil {
		return Result{}, err
	}
	defer rows.Close()
	items := []object{}
	var cursor *string
	var last room
	for rows.Next() {
		r, err := scanRoom(rows)
		if err != nil {
			return Result{}, err
		}
		if len(items) == size {
			key := base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprintf("%d/%s", ticks(last.createdAt()), last.id)))
			cursor = &key
			break
		}
		items = append(items, r.dto())
		last = r
	}
	if err := rows.Err(); err != nil {
		return Result{}, err
	}
	return ok(object{"items": items, "nextCursor": cursor}), nil
}
func isUUID(id string) bool {
	if len(id) != 36 {
		return false
	}
	for i, c := range id {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			if c != '-' {
				return false
			}
		} else if !(c >= '0' && c <= '9' || c >= 'a' && c <= 'f' || c >= 'A' && c <= 'F') {
			return false
		}
	}
	return true
}
func (o operation) save() (Result, error) {
	p := o.c.Profile
	if p.Role != "teacher" {
		return Result{}, fail(403, "forbidden")
	}
	title := strings.TrimSpace(o.c.Title)
	if title == "" || utf8.RuneCountInString(title) > 160 {
		return Result{}, fail(400, "invalid_input")
	}
	prepare := o.c.Operation == PrepareRoom
	r, err := o.room()
	fresh := errors.Is(err, pgx.ErrNoRows)
	if fresh {
		r = room{id: o.c.RoomID, host: p.ID, name: p.DisplayName, title: title, state: "prepared", version: 1, until: o.now.Add(24 * time.Hour)}
		if prepare {
			r.prepared = &o.now
			if err = o.saveRoom(r); err != nil {
				return Result{}, err
			}
			return created(prefix+r.id, r.dto()), nil
		}
	} else {
		if err != nil {
			return Result{}, err
		}
		if r.host != p.ID {
			return Result{}, hidden()
		}
		if r.title != title {
			return Result{}, fail(409, "id_conflict")
		}
		if prepare || r.state != "prepared" {
			return ok(r.dto()), nil
		}
	}
	var active bool
	if err := o.tx.QueryRow(o.ctx, `SELECT EXISTS(SELECT FROM "LiveRooms" WHERE "HostUserId"=$1 AND "State" IN ('live','ending'))`, p.ID).Scan(&active); err != nil {
		return Result{}, err
	}
	if active {
		return Result{}, fail(409, "active_room_exists")
	}
	deadline := o.now.Add(2 * time.Minute)
	r.state = "live"
	r.name = p.DisplayName
	r.started = &o.now
	r.deadline = &deadline
	if err := o.saveRoom(r); err != nil {
		return Result{}, err
	}
	if err := o.saveMember(member{room: r.id, user: p.ID, name: p.DisplayName, role: "host", state: "present", id: randomID(), joined: o.now, last: o.now, expires: o.now.Add(45 * time.Second)}); err != nil {
		return Result{}, err
	}
	if fresh {
		return created(prefix+r.id, r.dto()), nil
	}
	return ok(r.dto()), nil
}
func (o operation) get() (Result, error) {
	r, err := o.room()
	if err != nil {
		return Result{}, err
	}
	if r.host != o.c.Profile.ID || o.c.Profile.Role != "teacher" {
		if _, err := o.require(r); err != nil {
			return Result{}, err
		}
	}
	return ok(r.dto()), nil
}
func (o operation) end() (Result, error) {
	r, err := o.owner()
	if err != nil {
		return Result{}, err
	}
	switch r.state {
	case "ended":
		return ok(r.dto()), nil
	case "prepared":
		r.state = "ended"
		r.ended = &o.now
		r.version++
		if err := o.saveRoom(r); err != nil {
			return Result{}, err
		}
		return ok(r.dto()), nil
	case "live":
		if err := o.revoke(&r, nil, "end"); err != nil {
			return Result{}, err
		}
	}
	return pending(r.dto()), nil
}
func (o operation) invitation(r room, user string, version int64, until time.Time) Result {
	return ok(object{"url": o.s.portal + "/live/join/" + r.id + "#invite=" + o.s.invite(r.id, user, version, until), "version": version, "expiresAt": until})
}
func (o operation) general() (Result, error) {
	r, err := o.owner()
	if err != nil {
		return Result{}, err
	}
	if r.state != "prepared" {
		if err := r.live(o.now); err != nil {
			return Result{}, err
		}
	}
	if o.c.Operation == RotateInvitation {
		if r.version != o.c.ExpectedVersion {
			return Result{}, fail(409, "invite_changed")
		}
		r.version++
		r.until = o.now.Add(24 * time.Hour)
		if err := o.saveRoom(r); err != nil {
			return Result{}, err
		}
	}
	return o.invitation(r, "", r.version, r.until), nil
}

func (o operation) lessonInvitation() (Result, error) {
	if o.c.Profile.Role != "student" {
		return Result{}, fail(403, "forbidden")
	}
	r, err := o.room()
	if errors.Is(err, pgx.ErrNoRows) {
		return Result{}, fail(409, "room_not_started")
	}
	if err != nil {
		return Result{}, err
	}
	if r.host != o.c.LessonHost {
		return Result{}, hidden()
	}
	if err := r.live(o.now); err != nil {
		return Result{}, err
	}
	return ok(object{"roomId": r.id, "token": o.lessonToken(r, o.now)}), nil
}
