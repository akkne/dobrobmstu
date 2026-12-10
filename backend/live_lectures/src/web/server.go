package web

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"burmalstu/calling-service/src/contracts"
	"burmalstu/calling-service/src/rooms"
)

const prefix = "/api/v1/live-rooms"
const internal = "/internal/chat-access"
const maxBody = 128 * 1024

type RoomService interface {
	Ready() bool
	Do(context.Context, rooms.Command) (rooms.Result, error)
	Require(context.Context, contracts.Profile, string, string) (contracts.Access, error)
}

type MediaRoutes interface {
	Mount(*http.ServeMux, func(*http.Request, string) (contracts.Access, error), func(http.ResponseWriter, *http.Request, error))
}

type profileKey struct{}
type handler struct {
	mux        *http.ServeMux
	store      RoomService
	identity   identity
	key        [32]byte
	scheduling string
	limits     limiter
}

func NewHandler(c Config, store RoomService, media MediaRoutes, now func() time.Time) http.Handler {
	h := &handler{
		mux: http.NewServeMux(), store: store,
		scheduling: c.Scheduling,
		identity:   identity{origin: c.SSO, portal: c.Portal, client: isolatedClient(5 * time.Second)},
		key:        sha256.Sum256([]byte(c.ServiceKey)),
		limits:     limiter{users: make(map[string]bucket), now: now},
	}
	h.mux.HandleFunc("GET /health/ready", func(w http.ResponseWriter, r *http.Request) {
		if store.Ready() {
			w.WriteHeader(200)
		} else {
			w.WriteHeader(503)
		}
	})
	const roomPath = prefix + "/{roomId}"
	for pattern, op := range map[string]rooms.Operation{
		"GET " + prefix:                                       rooms.ListRooms,
		"GET " + prefix + "/lesson-invitation":                rooms.GetLessonInvitation,
		"GET " + prefix + "/overview":                         rooms.Overview,
		"GET " + roomPath:                                     rooms.GetRoom,
		"PUT " + roomPath:                                     rooms.StartRoom,
		"PUT " + roomPath + "/prepare":                        rooms.PrepareRoom,
		"PUT " + roomPath + "/end":                            rooms.EndRoom,
		"GET " + roomPath + "/invitation":                     rooms.GetInvitation,
		"POST " + roomPath + "/invitation/rotate":             rooms.RotateInvitation,
		"PUT " + roomPath + "/admissions/{targetId}":          rooms.AdmitParticipant,
		"PUT " + roomPath + "/presence":                       rooms.RenewPresence,
		"DELETE " + roomPath + "/presence":                    rooms.LeaveRoom,
		"GET " + roomPath + "/participants":                   rooms.ListParticipants,
		"DELETE " + roomPath + "/participants/{targetId}":     rooms.RemoveParticipant,
		"GET " + roomPath + "/removals":                       rooms.ListRemovals,
		"PUT " + roomPath + "/removals/{targetId}/invitation": rooms.CreatePersonalInvitation,
	} {
		h.mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) { h.command(w, r, op) })
	}
	for _, method := range []string{"GET", "POST"} {
		h.mux.HandleFunc(method+" "+internal+"/{roomId}", func(w http.ResponseWriter, r *http.Request) {
			roomID, ok := uuid(r.PathValue("roomId"))
			if !ok {
				failure(w, r, &contracts.Error{Status: 404, Code: "not_found"})
				return
			}
			access, err := h.require(r, roomID)
			if err != nil {
				failure(w, r, err)
				return
			}
			reply(w, 200, access)
		})
	}
	if media != nil {
		media.Mount(h.mux, h.require, failure)
	}
	return h
}

func (h *handler) require(r *http.Request, roomID string) (contracts.Access, error) {
	p := r.Context().Value(profileKey{}).(contracts.Profile)
	return h.store.Require(r.Context(), p, strings.ToLower(roomID), strings.Join(r.Header.Values(admissionHeader), ","))
}

func scoped(path, scope string) bool { return path == scope || strings.HasPrefix(path, scope+"/") }
func validIDs(path string) bool {
	if path == prefix+"/overview" || path == prefix+"/lesson-invitation" {
		return true
	}
	parts := strings.Split(strings.Trim(strings.TrimPrefix(path, prefix), "/"), "/")
	if len(parts) == 1 && parts[0] == "" {
		return true
	}
	if _, ok := uuid(parts[0]); !ok {
		return false
	}
	if len(parts) > 2 {
		switch parts[1] {
		case "video":
			if len(parts) > 4 && parts[3] == "connections" {
				_, ok := uuid(parts[4])
				return ok
			}
		case "admissions", "connections", "participants", "removals":
			_, ok := uuid(parts[2])
			return ok
		case "chat":
			if len(parts) > 3 && parts[2] == "messages" {
				_, ok := uuid(parts[3])
				return ok
			}
		}
	}
	return true
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	isInternal := scoped(r.URL.Path, internal)
	if !isInternal && !scoped(r.URL.Path, prefix) {
		if r.URL.Path == "/health/ready" {
			h.mux.ServeHTTP(w, r)
		} else {
			http.NotFound(w, r)
		}
		return
	}
	// ASP.NET accepts a trailing slash on the room and chat-access routes.
	if strings.HasSuffix(r.URL.EscapedPath(), "/") {
		r = r.Clone(r.Context())
		r.URL.Path = strings.TrimSuffix(r.URL.Path, "/")
		r.URL.RawPath = strings.TrimSuffix(r.URL.RawPath, "/")
	}
	w.Header().Set("Cache-Control", "no-store")
	if isInternal {
		keys := r.Header.Values(keyHeader)
		candidate := sha256.Sum256([]byte(r.Header.Get(keyHeader)))
		if len(keys) != 1 || subtle.ConstantTimeCompare(h.key[:], candidate[:]) != 1 {
			failure(w, r, &contracts.Error{Status: 403, Code: "forbidden"})
			return
		}
	}
	if !h.store.Ready() {
		failure(w, r, &contracts.Error{Status: 503, Code: "database_unavailable"})
		return
	}
	p, err := h.identity.read(r)
	if err != nil {
		failure(w, r, err)
		return
	}
	if !isInternal {
		if !h.limits.allow(p.ID) {
			failure(w, r, &contracts.Error{Status: 429, Code: "rate_limited"})
			return
		}
		if !validIDs(r.URL.Path) {
			failure(w, r, &contracts.Error{Status: 400, Code: "invalid_input"})
			return
		}
	}
	if r.ContentLength > maxBody {
		failure(w, r, &contracts.Error{Status: 413, Code: "payload_too_large"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBody)
	if _, pattern := h.mux.Handler(r); pattern == "" {
		// Preserve 405 for a registered path with a different HTTP method.
		for _, method := range []string{"GET", "PUT", "POST", "DELETE"} {
			probe := r.Clone(r.Context())
			probe.Method = method
			if _, pattern = h.mux.Handler(probe); pattern != "" {
				h.mux.ServeHTTP(w, r)
				return
			}
		}
		failure(w, r, &contracts.Error{Status: 404, Code: "not_found"})
		return
	}
	h.mux.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), profileKey{}, p)))
}

func decode(r *http.Request, body any) error {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || (media != "application/json" && !(strings.HasPrefix(media, "application/") && strings.HasSuffix(media, "+json"))) {
		return &contracts.Error{Status: 415, Code: "invalid_input"}
	}
	raw, err := io.ReadAll(r.Body)
	var large *http.MaxBytesError
	if errors.As(err, &large) {
		return &contracts.Error{Status: 413, Code: "payload_too_large"}
	}
	if err != nil {
		return &contracts.Error{Status: 400, Code: "invalid_input"}
	}
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || raw[0] != '{' || !utf8.Valid(raw) {
		return &contracts.Error{Status: 400, Code: "invalid_input"}
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if decoder.Decode(body) != nil || decoder.Decode(new(any)) != io.EOF {
		return &contracts.Error{Status: 400, Code: "invalid_input"}
	}
	return nil
}

func (h *handler) command(w http.ResponseWriter, r *http.Request, op rooms.Operation) {
	cmd := rooms.Command{Operation: op, RoomID: strings.ToLower(r.PathValue("roomId")), TargetID: strings.ToLower(r.PathValue("targetId")), Profile: r.Context().Value(profileKey{}).(contracts.Profile), AdmissionToken: strings.Join(r.Header.Values(admissionHeader), ",")}
	var err error
	switch op {
	case rooms.GetLessonInvitation:
		if cmd.Profile.Role != "student" {
			err = &contracts.Error{Status: 403, Code: "forbidden"}
		} else {
			cmd.RoomID, cmd.LessonHost, err = h.lessonRoom(r)
		}
	case rooms.StartRoom, rooms.PrepareRoom:
		var body struct {
			Title string `json:"title"`
		}
		err = decode(r, &body)
		cmd.Title = body.Title
	case rooms.RotateInvitation:
		var body struct {
			ExpectedVersion int64 `json:"expectedVersion"`
		}
		err = decode(r, &body)
		cmd.ExpectedVersion = body.ExpectedVersion
	case rooms.AdmitParticipant:
		var body struct {
			Token string `json:"token"`
		}
		err = decode(r, &body)
		cmd.Token = body.Token
	case rooms.Overview:
		if values, ok := r.URL.Query()["days"]; ok {
			cmd.Days, err = strconv.Atoi(strings.Join(values, ","))
			if err != nil || cmd.Days != 1 && cmd.Days != 7 && cmd.Days != 30 {
				err = &contracts.Error{Status: 400, Code: "invalid_input"}
			}
		}
	case rooms.ListRooms:
		query := r.URL.Query()
		if values, ok := query["limit"]; ok {
			var n int
			n, err = strconv.Atoi(strings.Join(values, ","))
			if err != nil {
				err = &contracts.Error{Status: 400, Code: "invalid_input"}
			} else {
				cmd.Limit = &n
			}
		}
		if values, ok := query["cursor"]; ok {
			if len(values) != 1 || values[0] == "" {
				err = &contracts.Error{Status: 400, Code: "invalid_input"}
			} else {
				cmd.Cursor = values[0]
			}
		}
	}
	if err != nil {
		failure(w, r, err)
		return
	}
	result, err := h.store.Do(r.Context(), cmd)
	if err != nil {
		failure(w, r, err)
		return
	}
	if result.Location != "" {
		w.Header().Set("Location", result.Location)
	}
	if result.RetryAfter > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(result.RetryAfter))
	}
	reply(w, result.Status, result.Body)
}
