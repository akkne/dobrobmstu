package web

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"

	"burmalstu/calling-service/src/contracts"
)

var lessonID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
var occurrenceID = regexp.MustCompile(`^[a-f0-9]{64}:[0-9]{8}$`)

// Scheduling resolves the occurrence and verifies group and subgroup visibility for this session.
func (h *handler) lessonRoom(r *http.Request) (string, string, error) {
	id := r.URL.Query().Get("lessonId")
	if !lessonID.MatchString(id) && !occurrenceID.MatchString(id) {
		return "", "", &contracts.Error{Status: 400, Code: "invalid_input"}
	}
	out, err := http.NewRequestWithContext(r.Context(), http.MethodGet, h.scheduling+"/internal/v1/conferences/lessons/"+url.PathEscape(id), nil)
	unavailable := &contracts.Error{Status: 503, Code: "schedule_unavailable"}
	if err != nil {
		return "", "", unavailable
	}
	if bearer := r.Header.Get("Authorization"); bearer != "" {
		out.Header.Set("Authorization", bearer)
	} else if c, err := r.Cookie(sessionCookie); err == nil {
		out.AddCookie(c)
	}
	res, err := h.identity.client.Do(out)
	if err != nil {
		return "", "", unavailable
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case 401:
		return "", "", &contracts.Error{Status: 401, Code: "unauthorized"}
	case 403, 404:
		return "", "", &contracts.Error{Status: 404, Code: "lesson_unavailable"}
	case 200:
	default:
		return "", "", unavailable
	}
	var row struct{ ID, TeacherAccountID string }
	if err := json.NewDecoder(io.LimitReader(res.Body, 4096)).Decode(&row); err != nil || !lessonID.MatchString(row.ID) {
		return "", "", unavailable
	}
	host, ok := uuid(row.TeacherAccountID)
	if !ok {
		return "", "", unavailable
	}
	// The Planner teaching calendar uses the same SHA-256 UUIDv8 (network byte order).
	hash := sha256.Sum256([]byte("teaching-room/" + host + "/" + row.ID))
	hash[6] = hash[6]&15 | 128
	hash[8] = hash[8]&63 | 128
	roomID := fmt.Sprintf("%x-%x-%x-%x-%x", hash[:4], hash[4:6], hash[6:8], hash[8:10], hash[10:16])
	return roomID, host, nil
}
