package rtc

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"
)

// Recover runs only after the process has obtained the database leadership lock.
// This dedicated Janus instance can still contain the former leader's silent subscriptions.
func (s *Service) Recover(parent context.Context) error {
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	digest := sha256.Sum256([]byte("live-janus-admin:" + s.config.TurnSecret))
	key := hex.EncodeToString(digest[:])
	admin := func(address, op string) (event, error) {
		res, err := exchange(ctx, s.http, address, object{"janus": op, "admin_secret": key})
		if err == nil && res.Kind != "success" && (res.Error == nil || res.Error.Code != 458) {
			err = errJanus
		}
		return res, err
	}
	root := s.config.JanusAdmin
	list, err := admin(root, "list_sessions")
	if err != nil {
		return err
	}
	if list.Sessions == nil {
		return errJanus
	}
	for _, id := range *list.Sessions {
		if _, err = admin(fmt.Sprintf("%s/%d", root, id), "destroy_session"); err != nil {
			return err
		}
	}
	control := s.newSession()
	defer func() {
		cleanup, stop := context.WithTimeout(context.Background(), 2*time.Second)
		defer stop()
		_ = control.destroy(cleanup)
	}()
	if err = control.attach(ctx); err != nil {
		return err
	}
	res, err := control.message(ctx, object{"request": "list"}, nil, 0)
	if err != nil {
		return err
	}
	if res.Plugin.Data.List == nil {
		return errJanus
	}
	for _, room := range *res.Plugin.Data.List {
		if strings.HasPrefix(room.Description, "lecture-") {
			if _, err = control.message(ctx, object{"request": "destroy", "room": room.Room}, nil, 426); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *Service) Maintain(ctx context.Context) {
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.mu.Lock()
			ids := make([]roomKey, 0, len(s.rooms))
			for id := range s.rooms {
				ids = append(ids, id)
			}
			s.mu.Unlock()
			var wg sync.WaitGroup
			for _, id := range ids {
				wg.Add(1)
				go func() {
					defer wg.Done()
					if err := s.maintainRoom(ctx, id); err != nil && ctx.Err() == nil {
						slog.Warn("media maintenance pending", "room", id.id, "source", id.source)
					}
				}()
			}
			wg.Wait()
		}
	}
}

func (s *Service) maintainRoom(parent context.Context, id roomKey) error {
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	r, release, err := s.acquire(ctx, id, false)
	if err != nil || r == nil {
		return err
	}
	defer release()
	if err = s.sweep(ctx, r); err != nil {
		return err
	}
	now := s.now()
	keep, stop := context.WithTimeout(ctx, 2*time.Second)
	defer stop()
	var wg sync.WaitGroup
	errs := make(chan error, len(r.connections))
	for _, c := range r.connections {
		if now.Sub(c.lastKeepAlive) < 4*time.Second {
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := c.session.keepalive(keep); err != nil {
				errs <- err
				return
			}
			c.lastKeepAlive = now
		}()
	}
	wg.Wait()
	close(errs)
	return <-errs
}
