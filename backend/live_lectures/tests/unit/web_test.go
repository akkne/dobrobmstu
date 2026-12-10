package unit_test

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"burmalstu/calling-service/src/contracts"
	"burmalstu/calling-service/src/rooms"
	"burmalstu/calling-service/src/web"
)

const teacher = "00000000-0000-4000-8000-000000000001"
const other = "00000000-0000-4000-8000-000000000002"
const roomID = "aaaaaaaa-2222-4000-8000-000000000001"
const base = "/api/v1/live-rooms"
const key = "test-chat-service-key"

type fakeRooms struct {
	ready    bool
	commands []rooms.Command
	receipts []contracts.Profile
}

func (f *fakeRooms) Ready() bool { return f.ready }
func (f *fakeRooms) Do(_ context.Context, c rooms.Command) (rooms.Result, error) {
	f.commands = append(f.commands, c)
	return rooms.Result{Status: 201, Location: "/room", RetryAfter: 2, Body: map[string]string{"ok": "yes"}}, nil
}
func (f *fakeRooms) Require(_ context.Context, p contracts.Profile, room, admission string) (contracts.Access, error) {
	f.receipts = append(f.receipts, p)
	if admission != "admission" {
		return contracts.Access{}, &contracts.Error{Status: 404, Code: "not_found"}
	}
	return contracts.Access{RoomID: room, UserID: p.ID, DisplayName: p.DisplayName, AdmissionID: teacher, Revision: 3, ExpiresAt: time.Now().UTC()}, nil
}

type fixture struct {
	handler http.Handler
	store   *fakeRooms
	now     time.Time
}

func fixtureFor(t *testing.T, identity http.HandlerFunc) *fixture {
	t.Helper()
	server := httptest.NewServer(identity)
	t.Cleanup(server.Close)
	f := &fixture{store: &fakeRooms{ready: true}, now: time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)}
	f.handler = web.NewHandler(web.Config{SSO: server.URL, Portal: "https://portal.example", ServiceKey: key}, f.store, nil, func() time.Time { return f.now })
	return f
}
func profile(w http.ResponseWriter, id string) {
	_ = json.NewEncoder(w).Encode(map[string]any{"id": id, "displayName": "Lecturer", "role": "teacher", "disabled": false, "extra": "sso metadata"})
}
func (f *fixture) call(method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	for k, v := range headers {
		r.Header.Set(k, v)
	}
	if body != "" && r.Header.Get("Content-Type") == "" {
		r.Header.Set("Content-Type", "application/json")
	}
	w := httptest.NewRecorder()
	f.handler.ServeHTTP(w, r)
	return w
}
func assertCode(t *testing.T, w *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	var body struct{ Code, Message, RequestID string }
	if w.Code != status || json.Unmarshal(w.Body.Bytes(), &body) != nil || body.Code != code || body.Message == "" || body.RequestID == "" || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("expected %d %s, got %d %s", status, code, w.Code, w.Body.String())
	}
}

func TestRateLimitReplenishesThreeEachSecondAndKeepsProfilesSeparate(t *testing.T) {
	f := fixtureFor(t, func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") == "Bearer other" {
			profile(w, other)
		} else {
			profile(w, teacher)
		}
	})
	h := map[string]string{"Authorization": "Bearer one", "Accept-Language": "ru;q=0,en-US;q=0.9"}
	for i := 0; i < 60; i++ {
		if w := f.call("GET", base, "", h); w.Code != 201 {
			t.Fatalf("burst %d: %d", i, w.Code)
		}
	}
	w := f.call("GET", base, "", h)
	assertCode(t, w, 429, "rate_limited")
	if w.Header().Get("Retry-After") != "1" || w.Header().Get("Content-Language") != "en" || !strings.Contains(w.Body.String(), "Try again later.") {
		t.Fatal(w.Result().Header)
	}
	if w = f.call("GET", base, "", map[string]string{"Authorization": "Bearer other"}); w.Code != 201 {
		t.Fatal(w.Code)
	}
	f.now = f.now.Add(time.Second)
	for i := 0; i < 3; i++ {
		if w = f.call("GET", base, "", h); w.Code != 201 {
			t.Fatal(w.Code)
		}
	}
	assertCode(t, f.call("GET", base, "", h), 429, "rate_limited")
	h["X-Chat-Service-Key"] = key
	h["X-Live-Admission"] = "admission"
	if w = f.call("GET", "/internal/chat-access/"+roomID, "", h); w.Code != 200 {
		t.Fatal(w.Body.String())
	}
}

func TestMiddlewareVerifiesKeyReadinessOriginAndFreshIdentity(t *testing.T) {
	count := 0
	f := fixtureFor(t, func(w http.ResponseWriter, r *http.Request) {
		count++
		if r.URL.Path != "/api/v1/users/me" || r.Method != "GET" || r.Header.Get("X-Live-Admission") != "" || r.Header.Get("X-Chat-Service-Key") != "" {
			t.Error("unexpected SSO request")
		}
		if count == 1 {
			if r.Header.Get("Cookie") != "__Host-sso=test-session" {
				t.Error("session cookie not isolated")
			}
		} else if r.Header.Get("Cookie") != "" {
			t.Error("bearer sent with cookie")
		}
		if count == 3 {
			w.WriteHeader(403)
			return
		}
		profile(w, teacher)
	})
	path := "/internal/chat-access/" + roomID
	h := map[string]string{"Cookie": "unrelated=test; __Host-sso=test-session", "X-Live-Admission": "admission"}
	assertCode(t, f.call("POST", path, "", h), 403, "forbidden")
	h["X-Chat-Service-Key"] = key
	f.store.ready = false
	assertCode(t, f.call("POST", path, "", h), 503, "database_unavailable")
	f.store.ready = true
	assertCode(t, f.call("POST", path, "", h), 403, "forbidden")
	h["Origin"] = "https://portal.example"
	if w := f.call("POST", path, "", h); w.Code != 200 || !strings.Contains(w.Body.String(), `"roomId":"`+roomID+`"`) {
		t.Fatal(w.Body.String())
	}
	h["Authorization"] = "Basic invalid"
	assertCode(t, f.call("GET", path, "", h), 401, "unauthorized")
	h["Authorization"] = "Bearer one"
	delete(h, "Origin")
	if w := f.call("POST", path, "", h); w.Code != 200 {
		t.Fatal(w.Code)
	}
	assertCode(t, f.call("GET", path, "", h), 401, "unauthorized")
	if count != 3 || len(f.store.receipts) != 2 {
		t.Fatalf("SSO %d access %d", count, len(f.store.receipts))
	}
}

func TestCommandsParseAndValidateWireContract(t *testing.T) {
	f := fixtureFor(t, func(w http.ResponseWriter, r *http.Request) { profile(w, teacher) })
	h := map[string]string{"Authorization": "Bearer x", "X-Live-Admission": "receipt"}
	path := base + "/" + strings.ToUpper(roomID)
	for _, tc := range []struct{ method, path, body, op string }{
		{"GET", base + "?limit=20&cursor=x%2By", "", "list"}, {"PUT", path, `{"title":"Optics"}`, "create"}, {"PUT", path + "/prepare", `{"title":"Optics"}`, "prepare"},
		{"GET", path, "", "get"}, {"GET", path + "/", "", "get"}, {"PUT", path + "/end", "", "end"}, {"GET", path + "/invitation", "", "invitation"}, {"POST", path + "/invitation/rotate", `{"expectedVersion":4}`, "rotate"},
		{"PUT", path + "/admissions/" + other, `{"token":"invite"}`, "admit"}, {"PUT", path + "/presence", "", "presence"}, {"DELETE", path + "/presence", "", "leave"},
		{"GET", path + "/participants", "", "roster"}, {"DELETE", path + "/participants/" + other, "", "remove"}, {"GET", path + "/removals", "", "removals"}, {"PUT", path + "/removals/" + other + "/invitation", "", "personal"},
	} {
		w := f.call(tc.method, tc.path, tc.body, h)
		if w.Code != 201 || w.Header().Get("Location") != "/room" || w.Header().Get("Retry-After") != "2" {
			t.Fatal(tc.op, w.Code)
		}
		got := f.store.commands[len(f.store.commands)-1]
		if got.Operation != rooms.Operation(tc.op) || got.Profile.ID != teacher || got.AdmissionToken != "receipt" {
			t.Errorf("command %s mismatch", tc.op)
		}
		if tc.op != "list" && got.RoomID != roomID {
			t.Error("room UUID not canonical")
		}
		switch tc.op {
		case "list":
			if got.Limit == nil || *got.Limit != 20 || got.Cursor != "x+y" {
				t.Fatal("pagination")
			}
		case "admit":
			if got.TargetID != other || got.Token != "invite" {
				t.Fatal("admission command")
			}
		case "prepare", "create":
			if got.Title != "Optics" {
				t.Fatal("title")
			}
		case "rotate":
			if got.ExpectedVersion != 4 {
				t.Fatal("rotation")
			}
		case "remove", "personal":
			if got.TargetID != other {
				t.Fatal("target")
			}
		}
	}
	for _, raw := range []string{`{"title":"Optics","extra":true}`, `{"title":"Optics"}{}`, "null", "[]", "{"} {
		assertCode(t, f.call("PUT", path, raw, h), 400, "invalid_input")
	}
	assertCode(t, f.call("GET", base+"/bad", "", h), 400, "invalid_input")
}

func TestChatBarrierRequiresNoContentAndNeverFollowsRedirect(t *testing.T) {
	for _, status := range []int{204, 200, 503, 302} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			calls := 0
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				calls++
				var b struct {
					Revision int64
					Closed   bool
				}
				if r.Method != "PUT" || r.URL.Path != "/internal/chat-rooms/"+roomID+"/barrier" || r.Header.Get("X-Chat-Service-Key") != key || json.NewDecoder(r.Body).Decode(&b) != nil || b.Revision != 17 || !b.Closed {
					t.Error("incorrect barrier request")
				}
				if status == 302 {
					w.Header().Set("Location", "/other")
				}
				w.WriteHeader(status)
			}))
			defer server.Close()
			err := web.NewBarrier(web.Config{Chat: server.URL, ServiceKey: key}).Apply(t.Context(), roomID, 17, true)
			if calls != 1 || (status == 204) != (err == nil) || (err != nil && err.Error() != "chat_unavailable") {
				t.Fatalf("barrier result %v, calls=%d", err, calls)
			}
		})
	}
}

func TestConfigKeepsComposeSettingsAndRejectsInvalidOrigins(t *testing.T) {
	env := map[string]string{"LIVE_DB_CONNECTION": "Host=live-db;Database=lectures;Username=live;Password=sample", "LIVE_SSO_ORIGIN": "http://sso:8080", "LIVE_PORTAL_ORIGIN": "https://PORTAL.Example:443/", "CHAT_SERVICE_ORIGIN": "http://chat:8080", "CHAT_SERVICE_KEY": key, "LIVE_SIGNING_KEY": base64.StdEncoding.EncodeToString(make([]byte, 32)), "Media__TurnSecret": "synthetic-turn-secret"}
	get := func(k string) string { return env[k] }
	cfg, err := web.LoadConfig(get)
	if err != nil || cfg.Portal != "https://portal.example" || cfg.ListenAddr != ":8080" || cfg.Connection != env["LIVE_DB_CONNECTION"] || cfg.Media.Janus != "http://janus:8088/janus" {
		t.Fatalf("defaults: %v", err)
	}
	for _, item := range []struct{ name, value string }{{"LIVE_PORTAL_ORIGIN", "http://public.example"}, {"LIVE_SSO_ORIGIN", "http://invalid.example/path"}, {"CHAT_SERVICE_ORIGIN", "https://secret@invalid.example"}, {"LIVE_SIGNING_KEY", "bad"}, {"Media__Janus", "file:///tmp/no"}, {"Media__TurnHost", "example.org:3478"}, {"Media__TurnSecret", "short"}} {
		original := env[item.name]
		env[item.name] = item.value
		if _, err = web.LoadConfig(get); err == nil || !strings.Contains(err.Error(), item.name) || strings.Contains(err.Error(), item.value) {
			t.Fatalf("validation did not name setting %s", item.name)
		}
		env[item.name] = original
	}
}

func TestIdentityFailureAndRedirectFailClosed(t *testing.T) {
	for _, tc := range []struct {
		name     string
		status   int
		body     string
		expected int
		code     string
	}{
		{"disabled", 200, `{"id":"` + teacher + `","role":"teacher","displayName":"Lecturer","disabled":true}`, 401, "unauthorized"},
		{"unknown role", 200, `{"id":"` + teacher + `","role":"owner","displayName":"Lecturer"}`, 503, "identity_unavailable"},
		{"malformed", 200, `{"id":`, 503, "identity_unavailable"},
		{"unavailable", 500, "", 503, "identity_unavailable"},
		{"redirect", 302, "", 503, "identity_unavailable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			f := fixtureFor(t, func(w http.ResponseWriter, r *http.Request) {
				calls++
				if tc.status == 302 {
					w.Header().Set("Location", "/other")
				}
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			})
			assertCode(t, f.call("GET", base, "", map[string]string{"Authorization": "Bearer test"}), tc.expected, tc.code)
			if calls != 1 || len(f.store.commands) != 0 {
				t.Fatal("request was forwarded")
			}
		})
	}
}

func TestLargeChunkedBodiesAndUnknownRoutesHaveLocalizedErrors(t *testing.T) {
	f := fixtureFor(t, func(w http.ResponseWriter, r *http.Request) { profile(w, teacher) })
	r := httptest.NewRequest("PUT", base+"/"+roomID, strings.NewReader(strings.Repeat("x", 128*1024+1)))
	r.ContentLength = -1
	r.Header.Set("Authorization", "Bearer test")
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	f.handler.ServeHTTP(w, r)
	assertCode(t, w, 413, "payload_too_large")
	if w.Header().Get("Content-Language") != "ru" {
		t.Error("wrong default language")
	}
	h := map[string]string{"Authorization": "Bearer test"}
	assertCode(t, f.call("GET", base+"/"+roomID+"/missing", "", h), 404, "not_found")
	assertCode(t, f.call("GET", base+"/"+roomID+"/connections/not-a-uuid", "", h), 400, "invalid_input")
	if len(f.store.commands) != 0 {
		t.Fatal("invalid request reached the room service")
	}
}

func TestLessonInvitationResolvesPlannerRoomForCurrentStudent(t *testing.T) {
	sso := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]string{"id": other, "displayName": "Student", "role": "student"})
	}))
	defer sso.Close()
	schedule := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/internal/v1/conferences/lessons/class-1" || r.Header.Get("Authorization") != "Bearer student" || r.Header.Get("Cookie") != "" {
			t.Error("unexpected scheduling request")
		}
		_ = json.NewEncoder(w).Encode(map[string]string{"id": "class-1", "teacherAccountId": teacher})
	}))
	defer schedule.Close()
	store := &fakeRooms{ready: true}
	f := &fixture{handler: web.NewHandler(web.Config{SSO: sso.URL, Scheduling: schedule.URL}, store, nil, time.Now)}
	w := f.call("GET", base+"/lesson-invitation?lessonId=class-1", "", map[string]string{"Authorization": "Bearer student", "Cookie": "other=omit"})
	if w.Code != 201 || len(store.commands) != 1 {
		t.Fatal(w.Code)
	}
	cmd := store.commands[0]
	if cmd.RoomID != "e880e5c7-7d05-839c-8fee-bbac23d631aa" || cmd.LessonHost != teacher || cmd.Profile.ID != other || cmd.Operation != rooms.GetLessonInvitation {
		t.Fatal("wrong teacher, room or listener")
	}
}
