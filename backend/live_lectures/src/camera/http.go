package camera

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"burmalstu/calling-service/src/contracts"
)

func (s *Service) Mount(mux *http.ServeMux, require func(*http.Request, string) (contracts.Access, error), fail func(http.ResponseWriter, *http.Request, error)) {
	const route = "/api/v1/live-rooms/{roomId}/camera"
	mux.HandleFunc("PUT "+route+"/{cameraId}/lease", func(w http.ResponseWriter, r *http.Request) {
		roomID := strings.ToLower(r.PathValue("roomId"))
		access, err := require(r, roomID)
		if err == nil {
			err = s.Renew(r.PathValue("cameraId"), access)
		}
		if err != nil {
			fail(w, r, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	})
	mux.HandleFunc("POST "+route+"/ticket", func(w http.ResponseWriter, r *http.Request) {
		roomID := strings.ToLower(r.PathValue("roomId"))
		access, err := require(r, roomID)
		if err != nil {
			fail(w, r, err)
			return
		}

		// Keep only the request method and credentials for revalidation, without
		// retaining the issuing HTTP request, body or its already checked profile.
		probe := &http.Request{Method: r.Method, Header: make(http.Header)}
		for _, name := range []string{"Authorization", "Cookie", "Origin", "X-Live-Admission"} {
			for _, value := range r.Header.Values(name) {
				probe.Header.Add(name, value)
			}
		}
		ticket, err := s.Issue(access, func(ctx context.Context) (contracts.Access, error) {
			return require(probe.WithContext(ctx), roomID)
		})
		if err != nil {
			var public *contracts.Error
			if !errors.As(err, &public) {
				err = &contracts.Error{Status: 503, Code: "media_unavailable"}
			}
			fail(w, r, err)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(ticket)
	})
}
