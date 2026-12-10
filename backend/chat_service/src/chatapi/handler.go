package chatapi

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
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"burmalstu/chat-service/src/chatstore"
)

type Store interface {
	Ready(context.Context) (bool, error)
	Apply(context.Context, string, int64, bool) error
	Send(context.Context, chatstore.Access, string, string) (chatstore.Message, bool, error)
	Page(context.Context, string, *int64, *int64, int) (chatstore.Page, error)
}

type handler struct {
	access Access
	store  Store
	key    [sha256.Size]byte
}

type endpoint func(http.ResponseWriter, *http.Request) error

func NewHandler(access Access, store Store, serviceKey string) http.Handler {
	h := &handler{access: access, store: store, key: sha256.Sum256([]byte(serviceKey))}
	mux := http.NewServeMux()
	handle := func(pattern string, action endpoint) {
		mux.HandleFunc(pattern, func(w http.ResponseWriter, r *http.Request) {
			if err := action(w, r); err != nil {
				writeError(w, r, err)
			}
		})
	}
	const messages = "/api/v1/live-rooms/{roomId}/chat/messages"
	handle("GET "+messages, h.page)
	handle("PUT "+messages+"/{clientMessageId}", h.send)
	handle("PUT /internal/chat-rooms/{roomId}/barrier", h.barrier)
	handle("GET /health/ready", h.ready)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		mux.ServeHTTP(w, r)
	})
}

func input(w http.ResponseWriter, r *http.Request, dest any) error {
	const bodyLimit = 128 * 1024
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" && !(strings.HasPrefix(mediaType, "application/") && strings.HasSuffix(mediaType, "+json")) {
		return &Error{415, "invalid_input"}
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, bodyLimit))
	if err != nil {
		var oversized *http.MaxBytesError
		if errors.As(err, &oversized) {
			return &Error{413, "payload_too_large"}
		}
		return &Error{400, "invalid_input"}
	}
	if !utf8.Valid(body) {
		return &Error{400, "invalid_input"}
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dest); err != nil {
		return &Error{400, "invalid_input"}
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		return &Error{400, "invalid_input"}
	}
	return nil
}

func (h *handler) ready(w http.ResponseWriter, r *http.Request) error {
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	ok, err := h.store.Ready(ctx)
	if err != nil || !ok {
		return &Error{503, "chat_unavailable"}
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ready"})
	return nil
}

func (h *handler) barrier(w http.ResponseWriter, r *http.Request) error {
	keys := r.Header.Values(serviceHeader)
	if len(keys) != 1 {
		return &Error{404, "not_found"}
	}
	digest := sha256.Sum256([]byte(keys[0]))
	if subtle.ConstantTimeCompare(digest[:], h.key[:]) != 1 {
		return &Error{404, "not_found"}
	}
	room, valid := uuid(r.PathValue("roomId"))
	if !valid {
		return &Error{400, "invalid_input"}
	}
	var body struct {
		Revision *int64 `json:"revision"`
		Closed   *bool  `json:"closed"`
	}
	if err := input(w, r, &body); err != nil {
		return err
	}
	if body.Revision == nil || *body.Revision < 0 || body.Closed == nil {
		return &Error{400, "invalid_input"}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	if err := h.store.Apply(ctx, room, *body.Revision, *body.Closed); err != nil {
		return storeError(err)
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (h *handler) send(w http.ResponseWriter, r *http.Request) error {
	room, valid := uuid(r.PathValue("roomId"))
	key, validKey := uuid(r.PathValue("clientMessageId"))
	if !valid || !validKey {
		return &Error{400, "invalid_input"}
	}
	actor, err := h.access.Require(r.Context(), r, room)
	if err != nil {
		return err
	}
	var body struct {
		Text *string `json:"text"`
	}
	if err := input(w, r, &body); err != nil {
		return err
	}
	if body.Text == nil {
		return &Error{400, "invalid_input"}
	}
	text := strings.TrimSpace(*body.Text)
	if text == "" || utf8.RuneCountInString(text) > 2000 {
		return &Error{400, "invalid_input"}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	message, created, err := h.store.Send(ctx, actor, key, text)
	if err != nil {
		return storeError(err)
	}
	if _, err := h.access.Require(r.Context(), r, room); err != nil {
		return err
	}
	status := http.StatusOK
	if created {
		status = http.StatusCreated
	}
	writeJSON(w, status, message)
	return nil
}

func number(params url.Values, key string) (*int64, error) {
	values, present := params[key]
	if !present {
		return nil, nil
	}
	if len(values) != 1 {
		return nil, &Error{400, "invalid_input"}
	}
	n, err := strconv.ParseInt(values[0], 10, 64)
	if err != nil {
		return nil, &Error{400, "invalid_input"}
	}
	return &n, nil
}

func (h *handler) page(w http.ResponseWriter, r *http.Request) error {
	room, valid := uuid(r.PathValue("roomId"))
	if !valid {
		return &Error{400, "invalid_input"}
	}
	if _, err := h.access.Require(r.Context(), r, room); err != nil {
		return err
	}
	params, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		return &Error{400, "invalid_input"}
	}
	before, beforeErr := number(params, "beforeSeq")
	after, afterErr := number(params, "afterSeq")
	limitValue, limitErr := number(params, "limit")
	if beforeErr != nil || afterErr != nil || limitErr != nil || (before != nil && after != nil) ||
		(before != nil && *before <= 0) || (after != nil && *after < 0) || (limitValue != nil && (*limitValue < 1 || *limitValue > 100)) {
		return &Error{400, "invalid_input"}
	}
	limit := 50
	if limitValue != nil {
		limit = int(*limitValue)
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	page, err := h.store.Page(ctx, room, before, after, limit)
	if err != nil {
		return storeError(err)
	}
	if _, err := h.access.Require(r.Context(), r, room); err != nil {
		return err
	}
	if page.Items == nil {
		page.Items = []chatstore.Message{}
	}
	writeJSON(w, http.StatusOK, page)
	return nil
}
