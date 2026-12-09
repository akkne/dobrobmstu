package chatapi

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"

	"burmalstu/chat-service/src/chatstore"
)

const serviceHeader = "X-Chat-Service-Key"

type Access interface {
	Require(context.Context, *http.Request, string) (chatstore.Access, error)
}

type AccessClient struct {
	origin string
	key    string
	client *http.Client
	now    func() time.Time
}

func NewAccessClient(origin, key string, client *http.Client, now func() time.Time) *AccessClient {
	isolated := *client
	isolated.Jar = nil
	isolated.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	return &AccessClient{strings.TrimRight(origin, "/"), key, &isolated, now}
}

// UUIDs are canonicalized at the HTTP boundary so BSON keys and room comparisons agree.
func uuid(raw string) (string, bool) {
	if len(raw) != 36 || raw[8] != '-' || raw[13] != '-' || raw[18] != '-' || raw[23] != '-' {
		return "", false
	}
	digits := strings.ReplaceAll(raw, "-", "")
	if len(digits) != 32 || digits == "00000000000000000000000000000000" {
		return "", false
	}
	if _, err := hex.DecodeString(digits); err != nil {
		return "", false
	}
	return strings.ToLower(raw), true
}

func (a *AccessClient) Require(ctx context.Context, original *http.Request, roomID string) (chatstore.Access, error) {
	var zero chatstore.Access
	identityFailure := &Error{503, "identity_unavailable"}
	method := http.MethodPost
	if original.Method == http.MethodGet || original.Method == http.MethodHead {
		method = http.MethodGet
	}
	remote, err := http.NewRequestWithContext(ctx, method, a.origin+"/internal/chat-access/"+roomID, nil)
	if err != nil {
		return zero, identityFailure
	}
	remote.Header.Set(serviceHeader, a.key)
	for _, name := range []string{"Authorization", "Origin", "X-Live-Admission", "Accept-Language"} {
		for _, value := range original.Header.Values(name) {
			remote.Header.Add(name, value)
		}
	}
	if len(original.Header.Values("Authorization")) == 0 {
		if cookie, err := original.Cookie("__Host-sso"); err == nil {
			remote.AddCookie(&http.Cookie{Name: "__Host-sso", Value: cookie.Value})
		}
	}
	response, err := a.client.Do(remote)
	if err != nil {
		return zero, identityFailure
	}
	defer response.Body.Close()
	// The receipt has a fixed small schema and the error body contains only a machine code.
	const maxReceipt = 16 * 1024
	raw, err := io.ReadAll(io.LimitReader(response.Body, maxReceipt+1))
	if err != nil || len(raw) > maxReceipt {
		return zero, identityFailure
	}
	if response.StatusCode != http.StatusOK {
		var rejected struct{ Code string }
		if json.Unmarshal(raw, &rejected) == nil {
			expected := map[string]int{"unauthorized": 401, "forbidden": 403, "participant_removed": 403, "not_found": 404, "room_closed": 409, "admission_expired": 410}
			if status, ok := expected[rejected.Code]; ok && status == response.StatusCode {
				return zero, &Error{status, rejected.Code}
			}
		}
		return zero, identityFailure
	}
	var receipt struct {
		RoomID      string    `json:"roomId"`
		UserID      string    `json:"userId"`
		DisplayName string    `json:"displayName"`
		AdmissionID string    `json:"admissionId"`
		Revision    *int64    `json:"revision"`
		ExpiresAt   time.Time `json:"expiresAt"`
	}
	if err := json.Unmarshal(raw, &receipt); err != nil {
		return zero, identityFailure
	}
	room, validRoom := uuid(receipt.RoomID)
	user, validUser := uuid(receipt.UserID)
	admission, validAdmission := uuid(receipt.AdmissionID)
	if !validRoom || room != roomID || !validUser || !validAdmission || strings.TrimSpace(receipt.DisplayName) == "" ||
		receipt.Revision == nil || *receipt.Revision < 0 || receipt.ExpiresAt.IsZero() {
		return zero, identityFailure
	}
	if !a.now().Before(receipt.ExpiresAt) {
		return zero, &Error{410, "admission_expired"}
	}
	return chatstore.Access{RoomID: room, UserID: user, DisplayName: receipt.DisplayName, AdmissionID: admission,
		Revision: *receipt.Revision, ExpiresAt: receipt.ExpiresAt}, nil
}
