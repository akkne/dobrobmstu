package rtc

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"burmalstu/calling-service/src/contracts"
)

func readDescription(w http.ResponseWriter, r *http.Request) (*Description, error) {
	const size = 128 * 1024
	if r.ContentLength > size {
		return nil, failure(413, "payload_too_large")
	}
	typ, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || (typ != "application/json" && !(strings.HasPrefix(typ, "application/") && strings.HasSuffix(typ, "+json"))) {
		return nil, failure(415, "invalid_input")
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, size))
	if err != nil {
		var limit *http.MaxBytesError
		if errors.As(err, &limit) {
			return nil, failure(413, "payload_too_large")
		}
		return nil, failure(400, "invalid_input")
	}
	if !utf8.Valid(b) {
		return nil, failure(400, "invalid_input")
	}
	var d *Description
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if dec.Decode(&d) != nil || d == nil || dec.Decode(new(any)) != io.EOF {
		return nil, failure(400, "invalid_input")
	}
	return d, nil
}

func (s *Service) Mount(mux *http.ServeMux, require func(*http.Request, string) (contracts.Access, error), fail func(http.ResponseWriter, *http.Request, error)) {
	const roomRoute = "/api/v1/live-rooms/{roomId}"
	handle := func(op string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
			defer cancel()
			r = r.WithContext(ctx)
			roomID, id := strings.ToLower(r.PathValue("roomId")), strings.ToLower(r.PathValue("connectionId"))
			source := Source(r.PathValue("source"))
			switch source {
			case "":
				source = Audio
			case Camera, Screen:
			default:
				fail(w, r, failure(404, "not_found"))
				return
			}
			owner, err := require(r, roomID)
			if err != nil {
				fail(w, r, err)
				return
			}
			var d *Description
			if op == "description" {
				d, err = readDescription(w, r)
				if err != nil {
					fail(w, r, err)
					return
				}
			}
			status, body, err := s.run(ctx, op, id, source, owner, d, func() error {
				current, err := require(r, roomID)
				if err != nil {
					return err
				}
				if current.RoomID != owner.RoomID || current.UserID != owner.UserID || current.AdmissionID != owner.AdmissionID || current.IsHost != owner.IsHost {
					return failure(403, "forbidden")
				}
				return nil
			})
			if err != nil {
				var public *contracts.Error
				if !errors.As(err, &public) {
					err = failure(503, "media_unavailable")
				} else if public.Code == "publisher_unavailable" || public.Status == 429 {
					w.Header().Set("Retry-After", "2")
				}
				fail(w, r, err)
				return
			}
			if status == http.StatusCreated {
				path := "/api/v1/live-rooms/" + roomID
				if source != Audio {
					path += "/video/" + string(source)
				}
				w.Header().Set("Location", path+"/connections/"+id)
			}
			if body != nil {
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
			}
			w.WriteHeader(status)
			if body != nil {
				_ = json.NewEncoder(w).Encode(body)
			}
		}
	}
	for _, path := range [...]string{roomRoute, roomRoute + "/video/{source}"} {
		route := path + "/connections/{connectionId}"
		mux.HandleFunc("PUT "+route, handle("reserve"))
		mux.HandleFunc("PUT "+route+"/description", handle("description"))
		mux.HandleFunc("PUT "+route+"/lease", handle("lease"))
		mux.HandleFunc("DELETE "+route, handle("delete"))
	}
	mux.HandleFunc("GET "+roomRoute+"/video", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		roomID := strings.ToLower(r.PathValue("roomId"))
		if _, err := require(r.WithContext(ctx), roomID); err != nil {
			fail(w, r, err)
			return
		}
		sources := make(map[Source]bool, 2)
		for _, source := range [...]Source{Camera, Screen} {
			published, err := s.published(ctx, roomKey{roomID, source})
			if err != nil {
				fail(w, r, failure(503, "media_unavailable"))
				return
			}
			sources[source] = published
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(sources)
	})
}
