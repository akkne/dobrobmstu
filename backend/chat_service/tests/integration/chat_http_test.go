package integration_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"burmalstu/chat-service/src/chatapi"
	"burmalstu/chat-service/src/chatstore"
)

const (
	testRoom   = "42dd40c4-48f8-44b5-b85f-d623a46e998c"
	author     = "4e9275cf-2f74-4230-9462-cf602db8b2c5"
	messageID  = "fde72c84-c2ab-4534-b78f-0466331425ab"
	serviceKey = "test-api-barrier-secret-of-at-least-32-characters"
	messages   = "/api/v1/live-rooms/" + testRoom + "/chat/messages"
	barrier    = "/internal/chat-rooms/" + testRoom + "/barrier"
)

type access struct {
	calls  int
	revoke bool
}

func (a *access) Require(_ context.Context, r *http.Request, room string) (chatstore.Access, error) {
	a.calls++
	if r.Header.Get("X-Live-Admission") != "admitted" {
		return chatstore.Access{}, &chatapi.Error{Status: 404, Code: "not_found"}
	}
	if a.revoke && a.calls > 1 {
		return chatstore.Access{}, &chatapi.Error{Status: 403, Code: "participant_removed"}
	}
	return chatstore.Access{RoomID: room, UserID: author, DisplayName: "Lecturer", Revision: 7, AdmissionID: messageID, ExpiresAt: time.Now().Add(time.Minute)}, nil
}

type store struct {
	writes, reads, barriers int
	rev                     int64
	closed, loseCommit      bool
	saved                   *chatstore.Message
}

func (s *store) Ready(context.Context) (bool, error) { return true, nil }
func (s *store) Apply(_ context.Context, room string, revision int64, closed bool) error {
	if room != testRoom {
		return errors.New("wrong room")
	}
	s.barriers++
	s.rev = revision
	s.closed = closed
	return nil
}
func (s *store) Send(_ context.Context, a chatstore.Access, key, text string) (chatstore.Message, bool, error) {
	s.writes++
	if s.saved != nil {
		return *s.saved, false, nil
	}
	s.saved = &chatstore.Message{ID: messageID, RoomID: a.RoomID, Author: chatstore.Author{UserID: a.UserID, DisplayName: a.DisplayName}, ClientMessageID: key, Text: text, Seq: 1, SentAt: time.Now().UTC()}
	if s.loseCommit {
		return chatstore.Message{}, false, chatstore.ErrUnavailable
	}
	return *s.saved, true, nil
}
func (s *store) Page(_ context.Context, _ string, _, _ *int64, _ int) (chatstore.Page, error) {
	s.reads++
	return chatstore.Page{Items: []chatstore.Message{{Text: "Private history"}}}, nil
}

func perform(h http.Handler, method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		r.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func wantError(t *testing.T, w *httptest.ResponseRecorder, status int, code string) {
	t.Helper()
	var response struct{ Code, RequestID string }
	if err := json.Unmarshal(w.Body.Bytes(), &response); err != nil || response.Code != code || response.RequestID == "" || w.Code != status || !strings.Contains(w.Header().Get("Cache-Control"), "no-store") {
		t.Fatalf("unexpected error %d %q", w.Code, w.Body.String())
	}
}

func TestBarrierRequiresInternalKeyAndValidRevision(t *testing.T) {
	for _, tc := range []struct {
		key, body string
		status    int
		code      string
	}{
		{"", `{"revision":7,"closed":true}`, 404, "not_found"},
		{"wrong", `{"revision":7,"closed":true}`, 404, "not_found"},
		{serviceKey, `{"revision":-1,"closed":false}`, 400, "invalid_input"},
		{serviceKey, `{"revision":8}`, 400, "invalid_input"},
		{serviceKey, `{"closed":true}`, 400, "invalid_input"},
		{serviceKey, `{"revision":8,"closed":true}`, 204, ""},
	} {
		s := new(store)
		a := new(access)
		w := perform(chatapi.NewHandler(a, s, serviceKey), "PUT", barrier, tc.body, map[string]string{"X-Chat-Service-Key": tc.key})
		if tc.status != 204 {
			wantError(t, w, tc.status, tc.code)
			if s.barriers != 0 {
				t.Fatal("invalid barrier was applied")
			}
		} else if w.Code != 204 || s.barriers != 1 || !s.closed || s.rev != 8 {
			t.Fatal("valid barrier was not applied")
		}
		if a.calls != 0 {
			t.Fatal("service route used account authorization")
		}
	}
}

func TestRevocationPreventsHistoryOrMessageFromBeingReturned(t *testing.T) {
	for _, method := range []string{"GET", "PUT"} {
		for _, during := range []bool{false, true} {
			a := &access{revoke: during}
			s := new(store)
			path := messages
			if method == "PUT" {
				path += "/" + messageID
			}
			headers := map[string]string{}
			if during {
				headers["X-Live-Admission"] = "admitted"
			}
			w := perform(chatapi.NewHandler(a, s, serviceKey), method, path, `{"text":"Private outgoing"}`, headers)
			if during {
				wantError(t, w, 403, "participant_removed")
				if a.calls != 2 || s.reads+s.writes != 1 {
					t.Fatal("no post-operation check")
				}
			} else {
				wantError(t, w, 404, "not_found")
				if s.reads+s.writes != 0 {
					t.Fatal("unauthorized store access")
				}
			}
			if strings.Contains(w.Body.String(), "Private") {
				t.Fatal("chat contents in error response")
			}
		}
	}
}

func TestRetryAfterLostAcknowledgementReturnsOriginalRecord(t *testing.T) {
	s := &store{loseCommit: true}
	h := chatapi.NewHandler(new(access), s, serviceKey)
	headers := map[string]string{"X-Live-Admission": "admitted", "Accept-Language": "en"}
	first := perform(h, "PUT", messages+"/"+messageID, `{"text":"  Question  "}`, headers)
	wantError(t, first, 503, "chat_unavailable")
	if first.Header().Get("Content-Language") != "en" {
		t.Fatal("expected English error")
	}
	second := perform(h, "PUT", messages+"/"+messageID, `{"text":"  Question  "}`, headers)
	var m chatstore.Message
	if err := json.Unmarshal(second.Body.Bytes(), &m); err != nil || second.Code != 200 || m.Text != "Question" || m.RoomID != testRoom || m.Author.UserID != author || m.ClientMessageID != messageID {
		t.Fatalf("unexpected retry %d", second.Code)
	}
}

func TestUnicodeLimitCountsCodePointsAndInvalidInputSkipsStore(t *testing.T) {
	headers := map[string]string{"X-Live-Admission": "admitted"}
	for _, n := range []int{2000, 2001} {
		s := new(store)
		b, _ := json.Marshal(map[string]string{"text": strings.Repeat("🎓", n)})
		w := perform(chatapi.NewHandler(new(access), s, serviceKey), "PUT", messages+"/"+messageID, string(b), headers)
		if n == 2000 {
			if w.Code != 201 || s.writes != 1 {
				t.Fatalf("2000 code points returned %d", w.Code)
			}
		} else {
			wantError(t, w, 400, "invalid_input")
			if s.writes != 0 {
				t.Fatal("oversized message stored")
			}
		}
	}
	for _, b := range []string{`{"text":" "}`, `{"text":[]}`, `{"text":"Hi","authorId":123}`} {
		s := new(store)
		w := perform(chatapi.NewHandler(new(access), s, serviceKey), "PUT", messages+"/"+messageID, b, headers)
		wantError(t, w, 400, "invalid_input")
		if s.writes != 0 {
			t.Fatal("invalid body stored")
		}
	}
	for _, q := range []string{"?beforeSeq=1&afterSeq=1", "?limit=101", "?beforeSeq=0"} {
		s := new(store)
		w := perform(chatapi.NewHandler(new(access), s, serviceKey), "GET", messages+q, "", headers)
		wantError(t, w, 400, "invalid_input")
		if s.reads != 0 {
			t.Fatal("invalid cursor read")
		}
	}
}
