package unit_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"burmalstu/chat-service/src/chatapi"
)

const (
	room      = "91aa9d0c-3a77-4ceb-bc48-739edca08923"
	user      = "ea5b0d1a-23bf-45a1-82bb-de8be09f9451"
	admission = "e44413e2-81cc-4cd7-97cb-ad108c4e282b"
	key       = "test-service-key-at-least-thirty-two-characters"
)

var now = time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)

func receipt() map[string]any {
	return map[string]any{"roomId": room, "userId": user, "admissionId": admission, "displayName": "Student", "isHost": false, "revision": 7, "expiresAt": now.Add(time.Minute)}
}

func TestAccessUsesInternalCredentialAndForwardsOnlyCallerAuthentication(t *testing.T) {
	for _, tc := range []struct {
		incoming, internal string
		bearer             bool
	}{{"GET", "GET", false}, {"PUT", "POST", true}} {
		t.Run(tc.incoming, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != tc.internal || r.URL.Path != "/internal/chat-access/"+room {
					t.Errorf("unexpected upstream request %s %s", r.Method, r.URL.Path)
				}
				if r.Header.Get("X-Chat-Service-Key") != key || r.Header.Get("X-Live-Admission") != "room-ticket" || r.Header.Get("Origin") != "https://portal.test" {
					t.Error("wrong service or admission headers")
				}
				if tc.bearer && (r.Header.Get("Authorization") != "Bearer test" || r.Header.Get("Cookie") != "") {
					t.Error("bearer forwarding failed")
				}
				if !tc.bearer && r.Header.Get("Cookie") != "__Host-sso=test-cookie" {
					t.Error("unexpected cookies forwarded")
				}
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(receipt())
			}))
			defer upstream.Close()
			r := httptest.NewRequest(tc.incoming, "/chat", nil)
			r.Header.Set("X-Chat-Service-Key", "external")
			r.Header.Set("X-Live-Admission", "room-ticket")
			r.Header.Set("Origin", "https://portal.test")
			r.Header.Set("Cookie", "other=discard; __Host-sso=test-cookie")
			if tc.bearer {
				r.Header.Set("Authorization", "Bearer test")
			}
			c := chatapi.NewAccessClient(upstream.URL, key, upstream.Client(), func() time.Time { return now })
			a, err := c.Require(context.Background(), r, room)
			if err != nil || a.UserID != user || a.AdmissionID != admission || a.Revision != 7 {
				t.Fatalf("invalid access receipt: %v", err)
			}
		})
	}
}

func TestAccessRejectsInvalidReceiptOrUpstreamDenial(t *testing.T) {
	for _, tc := range []struct {
		name       string
		status     int
		value      any
		wantStatus int
		code       string
	}{
		{"expired", 200, map[string]any{"expiresAt": now}, 410, "admission_expired"},
		{"wrong room", 200, map[string]any{"roomId": user}, 503, "identity_unavailable"},
		{"missing user", 200, map[string]any{"userId": "00000000-0000-0000-0000-000000000000"}, 503, "identity_unavailable"},
		{"malformed", 200, "{", 503, "identity_unavailable"},
		{"removed", 403, map[string]any{"code": "participant_removed"}, 403, "participant_removed"},
		{"unknown", 401, map[string]any{"code": "unexpected"}, 503, "identity_unavailable"},
		{"unavailable", 500, map[string]any{"code": "internal_error"}, 503, "identity_unavailable"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(tc.status)
				if broken, ok := tc.value.(string); ok {
					_, _ = w.Write([]byte(broken))
					return
				}
				m := receipt()
				for k, v := range tc.value.(map[string]any) {
					m[k] = v
				}
				_ = json.NewEncoder(w).Encode(m)
			}))
			defer upstream.Close()
			c := chatapi.NewAccessClient(upstream.URL, key, upstream.Client(), func() time.Time { return now })
			_, err := c.Require(context.Background(), httptest.NewRequest("GET", "/", nil), room)
			var got *chatapi.Error
			if !errors.As(err, &got) || got.Status != tc.wantStatus || got.Code != tc.code {
				t.Fatalf("got %v, want (%d,%s)", err, tc.wantStatus, tc.code)
			}
		})
	}
}

func TestSettingsRejectInvalidServiceOriginOrShortKey(t *testing.T) {
	good := map[string]string{"LIVE_ACCESS_ORIGIN": "http://live-lectures:8080", "CHAT_SERVICE_KEY": key, "LIVE_CHAT_MONGO_URI": "mongodb://mongo:27017/?replicaSet=livechat", "LIVE_CHAT_PASSWORD": "test"}
	get := func(k string) string { return good[k] }
	if _, err := chatapi.LoadConfig(get); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ k, value string }{
		{"LIVE_ACCESS_ORIGIN", ""}, {"LIVE_ACCESS_ORIGIN", "file:///tmp/chat"}, {"LIVE_ACCESS_ORIGIN", "https://u:p@lectures/"}, {"LIVE_ACCESS_ORIGIN", "https://lectures/internal"}, {"LIVE_ACCESS_ORIGIN", "https://lectures/?q=1"}, {"LIVE_ACCESS_ORIGIN", "https://lectures/#part"}, {"CHAT_SERVICE_KEY", "short"}, {"LIVE_CHAT_MONGO_URI", ""},
	} {
		t.Run(tc.k+"/"+tc.value, func(t *testing.T) {
			_, err := chatapi.LoadConfig(func(k string) string {
				if k == tc.k {
					return tc.value
				}
				return good[k]
			})
			if err == nil {
				t.Error("invalid configuration accepted")
			}
		})
	}
}
