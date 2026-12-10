package rooms_test

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"burmalstu/calling-service/src/contracts"
	"burmalstu/calling-service/src/rooms"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type dependencies struct{ unavailable atomic.Bool }

func (*dependencies) Recover(context.Context) error                { return nil }
func (*dependencies) Close(context.Context, string, *string) error { return nil }
func (*dependencies) ConnectedAdmissions(context.Context, string) (map[string]bool, error) {
	return nil, nil
}
func (d *dependencies) Apply(context.Context, string, int64, bool) error {
	if d.unavailable.Load() {
		return errors.New("offline")
	}
	return nil
}

func database(t *testing.T) string {
	t.Helper()
	uri := os.Getenv("LIVE_TEST_CONNECTION")
	if uri == "" {
		t.Skip("set LIVE_TEST_CONNECTION to a disposable PostgreSQL admin URL")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, uri)
	if err != nil {
		t.Fatal(err)
	}
	name := fmt.Sprintf("live_rooms_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{name}.Sanitize()
	if _, err = admin.Exec(ctx, "CREATE DATABASE "+quoted); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		defer admin.Close(ctx)
		if _, err := admin.Exec(ctx, "DROP DATABASE "+quoted+" WITH (FORCE)"); err != nil {
			t.Error(err)
		}
	})
	u, err := url.Parse(uri)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + name
	q := u.Query()
	q.Set("pool_max_conns", "1")
	u.RawQuery = q.Encode()
	return u.String()
}

func wait(t *testing.T, predicate func() bool) {
	t.Helper()
	until := time.Now().Add(8 * time.Second)
	for !predicate() {
		if time.Now().After(until) {
			t.Fatal("timed out")
		}
		time.Sleep(20 * time.Millisecond)
	}
}

func TestControllerLifecycle(t *testing.T) {
	uri := database(t)
	deps := new(dependencies)
	var nanos atomic.Int64
	nanos.Store(time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC).UnixNano())
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	start := func() (*rooms.Service, func()) {
		s, err := rooms.Open(ctx, uri, "https://portal.example", []byte("test-secret"), deps, deps, rooms.WithClock(func() time.Time { return time.Unix(0, nanos.Load()).UTC() }))
		if err != nil {
			t.Fatal(err)
		}
		run, stop := context.WithCancel(ctx)
		done := make(chan error, 1)
		go func() { done <- s.Run(run) }()
		stopAll := func() {
			stop()
			err := <-done
			if err != nil && !errors.Is(err, context.Canceled) && run.Err() == nil {
				t.Error(err)
			}
			s.Close()
		}
		return s, stopAll
	}
	service, stop := start()
	stopped := false
	defer func() {
		if !stopped {
			stop()
		}
	}()
	wait(t, service.Ready)
	const rid = "00000000-0000-4000-8000-000000000001"
	const aid = "00000000-0000-4000-8000-000000000002"
	host := contracts.Profile{ID: "00000000-0000-4000-8000-000000000003", DisplayName: "Преподаватель", Role: "teacher"}
	user := contracts.Profile{ID: "00000000-0000-4000-8000-000000000004", DisplayName: "Student", Role: "student"}
	room := rooms.Command{RoomID: rid, Title: "Lecture", Profile: host}
	call := func(cmd rooms.Command, op rooms.Operation, status int, code string) map[string]any {
		t.Helper()
		cmd.Operation = op
		r, err := service.Do(ctx, cmd)
		if code != "" {
			var e *contracts.Error
			if !errors.As(err, &e) || e.Status != status || e.Code != code {
				t.Fatalf("%s: expected %d %s, got %v", op, status, code, err)
			}
			return nil
		}
		if err != nil || r.Status != status {
			t.Fatalf("%s: expected %d, got %d %v", op, status, r.Status, err)
		}
		data, err := json.Marshal(r.Body)
		if err != nil {
			t.Fatal(err)
		}
		var result map[string]any
		if err = json.Unmarshal(data, &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	if p := call(room, "prepare", 201, ""); p["state"] != "prepared" || p["startedAt"] != nil {
		t.Fatal(p)
	}
	call(room, "prepare", 200, "")
	stranger := room
	stranger.Profile = user
	call(stranger, "prepare", 403, "forbidden")
	stranger.Profile.Role = "teacher"
	call(stranger, "get", 404, "not_found")
	conflicting := room
	conflicting.Title = "Another lecture"
	call(conflicting, "prepare", 409, "id_conflict")
	other := room
	other.RoomID = "00000000-0000-4000-8000-000000000005"
	call(other, "prepare", 201, "")
	one := 1
	room.Limit = &one
	first := call(room, "list", 200, "")
	room.Cursor = first["nextCursor"].(string)
	if second := call(room, "list", 200, ""); len(second["items"].([]any)) != 1 || second["nextCursor"] != nil {
		t.Fatal(second)
	}
	token := strings.Split(call(room, "invitation", 200, "")["url"].(string), "#invite=")[1]
	att := rooms.Command{RoomID: rid, TargetID: aid, Profile: user, Token: "wrong"}
	call(att, "admit", 404, "invalid_invitation")
	att.Token = token
	call(att, "admit", 409, "room_not_started")
	calendar := rooms.Command{RoomID: rid, Profile: user, LessonHost: host.ID}
	call(calendar, rooms.GetLessonInvitation, 409, "room_not_started")
	call(room, "create", 200, "")
	wrongHost := calendar
	wrongHost.LessonHost = user.ID
	call(wrongHost, rooms.GetLessonInvitation, 404, "not_found")
	invite := call(calendar, rooms.GetLessonInvitation, 200, "")
	if invite["roomId"] != rid {
		t.Fatal("wrong lesson room")
	}
	att.Token = invite["token"].(string)
	foreign := att
	foreign.Profile.ID = "00000000-0000-4000-8000-000000000099"
	call(foreign, "admit", 404, "invalid_invitation")
	call(other, "create", 409, "active_room_exists")
	racing := att
	racing.TargetID = "00000000-0000-4000-8000-000000000008"
	type outcome struct {
		command rooms.Command
		result  rooms.Result
		err     error
	}
	outcomes := make(chan outcome, 2)
	for _, cmd := range []rooms.Command{att, racing} {
		go func() {
			cmd.Operation = "admit"
			result, err := service.Do(ctx, cmd)
			outcomes <- outcome{cmd, result, err}
		}()
	}
	wins := 0
	for range 2 {
		outcome := <-outcomes
		if outcome.err != nil {
			var e *contracts.Error
			if !errors.As(outcome.err, &e) || e.Code != "admission_exists" {
				t.Fatal(outcome.err)
			}
			continue
		}
		if outcome.result.Status != 201 {
			t.Fatal(outcome.result)
		}
		att = outcome.command
		att.AdmissionToken = outcome.result.Body.(map[string]any)["admissionToken"].(string)
		wins++
	}
	if wins != 1 {
		t.Fatalf("concurrent winners: %d", wins)
	}
	call(att, "admit", 200, "")
	call(att, "presence", 200, "")
	if roster := call(att, "roster", 200, ""); roster["count"] != float64(2) {
		t.Fatal(roster)
	}
	deps.unavailable.Store(true)
	room.TargetID = user.ID
	call(room, "remove", 202, "")
	call(att, "admit", 403, "participant_removed")
	standby, stopStandby := start()
	defer stopStandby()
	time.Sleep(1100 * time.Millisecond)
	if standby.Ready() {
		t.Fatal("two leaders")
	}
	stop()
	stopped = true
	service = standby
	deps.unavailable.Store(false)
	wait(t, standby.Ready)
	call(room, "remove", 204, "")
	personal := strings.Split(call(room, "personal", 200, "")["url"].(string), "#invite=")[1]
	att.TargetID = "00000000-0000-4000-8000-000000000006"
	att.Token = personal
	att.AdmissionToken = call(att, "admit", 201, "")["admissionToken"].(string)
	call(att, "leave", 202, "")
	att.TargetID = "00000000-0000-4000-8000-000000000007"
	call(att, "admit", 404, "invalid_invitation")
	nanos.Add(int64(3 * time.Minute))
	wait(t, func() bool { return call(room, "get", 200, "")["state"] == "ended" })
	call(other, "end", 200, "")
}

func TestUpgradeLegacyRoomAndCapacity(t *testing.T) {
	uri := database(t)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(uri)
	if err != nil {
		t.Fatal(err)
	}
	db, err := pgx.ConnectConfig(ctx, cfg.ConnConfig)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close(ctx)
	for _, file := range []string{"history", "20261209181652_Initial", "20261209182601_StateConstraints"} {
		sql, err := os.ReadFile("../../../src/rooms/migrations/" + file + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(sql)); err != nil {
			t.Fatal(err)
		}
	}
	const roomID = "aaaaaaaa-0000-4000-8000-000000000001"
	const hostID = "bbbbbbbb-0000-4000-8000-000000000001"
	now := time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)
	_, err = db.Exec(ctx, `INSERT INTO "LiveRooms" ("Id","HostUserId","HostDisplayName","Title","State","StartedAt","HostDeadlineAt","InviteVersion","InviteUntil","AccessRevision") VALUES ($1,$2,'Host','Legacy','live',$3,$4,7,$5,0)`, roomID, hostID, now, now.Add(time.Hour), now.Add(24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	deps := new(dependencies)
	service, err := rooms.Open(ctx, uri, "https://portal.example", []byte("test-secret"), deps, deps, rooms.WithClock(func() time.Time { return now }))
	if err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- service.Run(ctx) }()
	defer func() { cancel(); <-done; service.Close() }()
	wait(t, service.Ready)
	var count int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM "__EFMigrationsHistory"`).Scan(&count); err != nil || count != 3 {
		t.Fatalf("EF migration history: %d %v", count, err)
	}
	var prepared *time.Time
	var started time.Time
	if err = db.QueryRow(ctx, `SELECT "PreparedAt","StartedAt" FROM "LiveRooms" WHERE "Id"=$1`, roomID).Scan(&prepared, &started); err != nil || prepared != nil || !started.Equal(now) {
		t.Fatalf("legacy timestamps: %v %v %v", prepared, started, err)
	}
	// This value was independently calculated from the original controller's invitation format.
	const token = "gv7keYLsaXrLt1T-3B1LWe50hPg9MhZL6Mczf1l9Y3g"
	for i := 1; i <= 101; i++ {
		cmd := rooms.Command{Operation: "admit", RoomID: roomID, Token: token, TargetID: fmt.Sprintf("cccccccc-0000-4000-8000-%012x", i), Profile: contracts.Profile{ID: fmt.Sprintf("dddddddd-0000-4000-8000-%012x", i), Role: "student", DisplayName: "Student"}}
		result, err := service.Do(ctx, cmd)
		if i <= 100 {
			if err != nil || result.Status != 201 {
				t.Fatalf("listener %d: %v %d", i, err, result.Status)
			}
		} else {
			var domain *contracts.Error
			if !errors.As(err, &domain) || domain.Code != "room_full" {
				t.Fatalf("capacity: %v", err)
			}
		}
	}
}
