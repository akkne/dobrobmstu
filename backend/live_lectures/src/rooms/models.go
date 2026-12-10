package rooms

import (
	"context"
	"crypto/rand"
	"fmt"
	"time"

	"burmalstu/calling-service/src/contracts"
	"github.com/jackc/pgx/v5"
)

type Operation string

const (
	ListRooms                Operation = "list"
	Overview                 Operation = "overview"
	GetRoom                  Operation = "get"
	StartRoom                Operation = "create"
	PrepareRoom              Operation = "prepare"
	EndRoom                  Operation = "end"
	GetLessonInvitation      Operation = "lesson-invitation"
	GetInvitation            Operation = "invitation"
	RotateInvitation         Operation = "rotate"
	AdmitParticipant         Operation = "admit"
	RenewPresence            Operation = "presence"
	LeaveRoom                Operation = "leave"
	ListParticipants         Operation = "roster"
	RemoveParticipant        Operation = "remove"
	ListRemovals             Operation = "removals"
	CreatePersonalInvitation Operation = "personal"
)

type Command struct {
	Operation                                                          Operation
	RoomID, TargetID, LessonHost, AdmissionToken, Title, Token, Cursor string
	Profile                                                            contracts.Profile
	Limit                                                              *int
	ExpectedVersion                                                    int64
	Days                                                               int
}
type Result struct {
	Status     int
	Body       any
	Location   string
	RetryAfter int
}
type object = map[string]any

func ok(body any) Result                   { return Result{Status: 200, Body: body} }
func noContent() Result                    { return Result{Status: 204} }
func pending(body any) Result              { return Result{Status: 202, Body: body, RetryAfter: 2} }
func created(path string, body any) Result { return Result{Status: 201, Location: path, Body: body} }
func fail(status int, code string) error   { return &contracts.Error{Status: status, Code: code} }
func hidden() error                        { return fail(404, "not_found") }
func randomID() string {
	var b [16]byte
	rand.Read(b[:])
	b[6] = (b[6] & 15) | 64
	b[8] = (b[8] & 63) | 128
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[:4], b[4:6], b[6:8], b[8:10], b[10:])
}

type room struct {
	id, host, name, title, state       string
	prepared, started, deadline, ended *time.Time
	version                            int64
	until                              time.Time
	revision                           int64
}

func (r room) createdAt() time.Time {
	if r.prepared != nil {
		return *r.prepared
	}
	return *r.started
}
func (r room) dto() object {
	return object{"id": r.id, "title": r.title, "host": object{"id": r.host, "displayName": r.name}, "state": r.state, "createdAt": r.createdAt(), "startedAt": r.started, "endedAt": r.ended}
}
func (r room) live(now time.Time) error {
	if r.state == "prepared" {
		return fail(409, "room_not_started")
	}
	if r.state != "live" || r.deadline == nil || !r.deadline.After(now) {
		return fail(409, "room_closed")
	}
	return nil
}

const roomFields = `"Id"::text,"HostUserId"::text,"HostDisplayName","Title","State","PreparedAt","StartedAt","HostDeadlineAt","EndedAt","InviteVersion","InviteUntil","AccessRevision"`

func scanRoom(row pgx.Row) (room, error) {
	var r room
	err := row.Scan(&r.id, &r.host, &r.name, &r.title, &r.state, &r.prepared, &r.started, &r.deadline, &r.ended, &r.version, &r.until, &r.revision)
	return r, err
}

type member struct {
	room, user, name, role, state, id string
	hash                              *string
	joined, last, expires             time.Time
	removed                           *time.Time
	version                           int64
	personal                          *time.Time
}

const memberFields = `"RoomId"::text,"UserId"::text,"DisplayName","Role","State","AdmissionId"::text,"AcceptedInviteHash","JoinedAt","LastSeenAt","ExpiresAt","RemovedAt","PersonalInviteVersion","PersonalInviteUntil"`

func scanMember(row pgx.Row) (member, error) {
	var m member
	err := row.Scan(&m.room, &m.user, &m.name, &m.role, &m.state, &m.id, &m.hash, &m.joined, &m.last, &m.expires, &m.removed, &m.version, &m.personal)
	return m, err
}

type operation struct {
	s   *Service
	ctx context.Context
	tx  pgx.Tx
	c   Command
	now time.Time
}

func (o operation) room() (room, error) {
	return scanRoom(o.tx.QueryRow(o.ctx, `SELECT `+roomFields+` FROM "LiveRooms" WHERE "Id"=$1`, o.c.RoomID))
}
func (o operation) member(user string) (member, error) {
	return scanMember(o.tx.QueryRow(o.ctx, `SELECT `+memberFields+` FROM "RoomMembers" WHERE "RoomId"=$1 AND "UserId"=$2`, o.c.RoomID, user))
}
func (o operation) saveRoom(r room) error {
	_, err := o.tx.Exec(o.ctx, `INSERT INTO "LiveRooms" ("Id","HostUserId","HostDisplayName","Title","State","PreparedAt","StartedAt","HostDeadlineAt","EndedAt","InviteVersion","InviteUntil","AccessRevision")
	VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
	ON CONFLICT ("Id") DO UPDATE SET "HostDisplayName"=EXCLUDED."HostDisplayName","State"=EXCLUDED."State","StartedAt"=EXCLUDED."StartedAt","HostDeadlineAt"=EXCLUDED."HostDeadlineAt","EndedAt"=EXCLUDED."EndedAt","InviteVersion"=EXCLUDED."InviteVersion","InviteUntil"=EXCLUDED."InviteUntil","AccessRevision"=EXCLUDED."AccessRevision"`, r.id, r.host, r.name, r.title, r.state, r.prepared, r.started, r.deadline, r.ended, r.version, r.until, r.revision)
	return err
}
func (o operation) saveMember(m member) error {
	_, err := o.tx.Exec(o.ctx, `INSERT INTO "RoomMembers" ("RoomId","UserId","DisplayName","Role","State","AdmissionId","AcceptedInviteHash","JoinedAt","LastSeenAt","ExpiresAt","RemovedAt","PersonalInviteVersion","PersonalInviteUntil")
	VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
	ON CONFLICT ("RoomId","UserId") DO UPDATE SET "DisplayName"=EXCLUDED."DisplayName","State"=EXCLUDED."State","AdmissionId"=EXCLUDED."AdmissionId","AcceptedInviteHash"=EXCLUDED."AcceptedInviteHash","JoinedAt"=EXCLUDED."JoinedAt","LastSeenAt"=EXCLUDED."LastSeenAt","ExpiresAt"=EXCLUDED."ExpiresAt","RemovedAt"=EXCLUDED."RemovedAt","PersonalInviteVersion"=EXCLUDED."PersonalInviteVersion","PersonalInviteUntil"=EXCLUDED."PersonalInviteUntil"`, m.room, m.user, m.name, m.role, m.state, m.id, m.hash, m.joined, m.last, m.expires, m.removed, m.version, m.personal)
	return err
}
