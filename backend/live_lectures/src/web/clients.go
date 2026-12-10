package web

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	"burmalstu/calling-service/src/contracts"
)

const keyHeader = "X-Chat-Service-Key"
const admissionHeader = "X-Live-Admission"
const sessionCookie = "__Host-sso"

func isolatedClient(timeout time.Duration) *http.Client {
	return &http.Client{Timeout: timeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func uuid(s string) (string, bool) {
	if len(s) != 36 || s[8] != '-' || s[13] != '-' || s[18] != '-' || s[23] != '-' {
		return "", false
	}
	digits := strings.ReplaceAll(s, "-", "")
	if len(digits) != 32 || digits == "00000000000000000000000000000000" {
		return "", false
	}
	_, err := hex.DecodeString(digits)
	return strings.ToLower(s), err == nil
}

type identity struct {
	origin, portal string
	client         *http.Client
}

func (s identity) read(r *http.Request) (p contracts.Profile, err error) {
	unavailable := &contracts.Error{Status: 503, Code: "identity_unavailable"}
	unauthorized := &contracts.Error{Status: 401, Code: "unauthorized"}
	out, err := http.NewRequestWithContext(r.Context(), "GET", s.origin+"/api/v1/users/me", nil)
	if err != nil {
		return p, unavailable
	}
	if values := r.Header.Values("Authorization"); len(values) > 0 {
		parts := strings.Fields(values[0])
		if len(values) != 1 || len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") || strings.Contains(parts[1], ",") {
			return p, unauthorized
		}
		out.Header.Set("Authorization", "Bearer "+parts[1])
	} else {
		c, err := r.Cookie(sessionCookie)
		if err != nil || c.Value == "" {
			return p, unauthorized
		}
		if r.Method != "GET" && (len(r.Header.Values("Origin")) != 1 || r.Header.Get("Origin") != s.portal) {
			return p, &contracts.Error{Status: 403, Code: "forbidden"}
		}
		out.AddCookie(&http.Cookie{Name: sessionCookie, Value: c.Value})
	}
	res, err := s.client.Do(out)
	if err != nil {
		return p, unavailable
	}
	defer res.Body.Close()
	if res.StatusCode == 401 || res.StatusCode == 403 {
		return p, unauthorized
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return p, unavailable
	}
	const maxProfile = 65536
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxProfile+1))
	var user struct {
		contracts.Profile
		Disabled bool
	}
	if err != nil || len(raw) > maxProfile || json.Unmarshal(raw, &user) != nil {
		return p, unavailable
	}
	id, ok := uuid(user.ID)
	if !ok || strings.TrimSpace(user.DisplayName) == "" || (user.Role != "teacher" && user.Role != "student" && user.Role != "lead" && user.Role != "admin") {
		return p, unavailable
	}
	if user.Disabled {
		return p, unauthorized
	}
	user.ID = id
	return user.Profile, nil
}

type Barrier struct {
	origin, key string
	client      *http.Client
}

func NewBarrier(c Config) *Barrier {
	return &Barrier{c.Chat, c.ServiceKey, isolatedClient(4 * time.Second)}
}
func (b *Barrier) Apply(ctx context.Context, roomID string, revision int64, closed bool) error {
	body, _ := json.Marshal(struct {
		Revision int64 `json:"revision"`
		Closed   bool  `json:"closed"`
	}{revision, closed})
	unavailable := &contracts.Error{Status: 503, Code: "chat_unavailable"}
	req, err := http.NewRequestWithContext(ctx, "PUT", b.origin+"/internal/chat-rooms/"+roomID+"/barrier", bytes.NewReader(body))
	if err != nil {
		return unavailable
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(keyHeader, b.key)
	res, err := b.client.Do(req)
	if err != nil {
		return unavailable
	}
	defer res.Body.Close()
	if res.StatusCode != 204 {
		return unavailable
	}
	return nil
}
