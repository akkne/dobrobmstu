package rtc

import (
	"context"
	"crypto/hmac"
	"crypto/sha1"
	"encoding/base64"
	"errors"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"burmalstu/calling-service/src/contracts"
)

type Config struct{ Janus, JanusAdmin, TurnHost, TurnTLSHost, TurnSecret string }
type Service struct {
	config Config
	http   *http.Client
	now    func() time.Time
	mu     sync.Mutex
	rooms  map[roomKey]*room
}
type Source string

const (
	Audio  Source = "audio"
	Camera Source = "camera"
	Screen Source = "screen"
)

type roomKey struct {
	id     string
	source Source
}

type room struct {
	gate         chan struct{}
	refs         int // guarded by Service.mu
	number, feed int64
	connections  map[string]*connection
	closed       map[string]time.Time
}
type connection struct {
	owner                  contracts.Access
	session                *session
	expires, lastKeepAlive time.Time
	reservation            object
	submitted              *Description
	negotiation            object
}

func New(config Config, client *http.Client, now func() time.Time) *Service {
	if now == nil {
		now = time.Now
	}
	if client == nil {
		client = &http.Client{Timeout: 50 * time.Second}
	}
	config.Janus = strings.TrimRight(config.Janus, "/")
	config.JanusAdmin = strings.TrimRight(config.JanusAdmin, "/")
	if config.TurnTLSHost == "" {
		config.TurnTLSHost = config.TurnHost
	}
	return &Service{config: config, http: client, now: now, rooms: make(map[roomKey]*room)}
}

// Retain the room while waiting for its gate so a concurrent sweep cannot replace it.
func (s *Service) acquire(ctx context.Context, id roomKey, create bool) (*room, func(), error) {
	s.mu.Lock()
	r := s.rooms[id]
	if r == nil && create {
		r = &room{gate: make(chan struct{}, 1), connections: make(map[string]*connection), closed: make(map[string]time.Time)}
		s.rooms[id] = r
	}
	if r != nil {
		r.refs++
	}
	s.mu.Unlock()
	if r == nil {
		return nil, nil, nil
	}
	select {
	case r.gate <- struct{}{}:
		return r, func() {
			empty := len(r.connections) == 0 && len(r.closed) == 0
			s.mu.Lock()
			r.refs--
			if r.refs == 0 && empty {
				delete(s.rooms, id)
			}
			<-r.gate
			s.mu.Unlock()
		}, nil
	case <-ctx.Done():
		s.mu.Lock()
		r.refs--
		s.mu.Unlock()
		return nil, nil, ctx.Err()
	}
}

func (s *Service) newSession() *session { return &session{client: s.http, root: s.config.Janus} }
func (s *Service) deadline(a contracts.Access) time.Time {
	d := s.now().Add(45 * time.Second)
	if a.ExpiresAt.Before(d) {
		return a.ExpiresAt
	}
	return d
}
func (s *Service) reservation(id string, c *connection, remote *Description) object {
	expiry := s.now().UTC().Add(time.Hour)
	username := strconv.FormatInt(expiry.Unix(), 10) + ":" + strings.ReplaceAll(c.owner.UserID, "-", "")
	mac := hmac.New(sha1.New, []byte(s.config.TurnSecret))
	mac.Write([]byte(username))
	host := net.JoinHostPort(s.config.TurnHost, "3478")
	tls := net.JoinHostPort(s.config.TurnTLSHost, "5349")
	mode := "listen"
	if c.owner.IsHost {
		mode = "publish"
	}
	return object{"id": id, "roomId": c.owner.RoomID, "mode": mode, "expiresAt": c.expires.UTC(), "turnExpiresAt": expiry, "remoteDescription": remote, "iceServers": []object{
		{"urls": []string{"stun:" + host}},
		{"urls": []string{"turn:" + host + "?transport=udp", "turn:" + host + "?transport=tcp", "turns:" + tls + "?transport=tcp"}, "username": username, "credential": base64.StdEncoding.EncodeToString(mac.Sum(nil))},
	}}
}

func (s *Service) run(ctx context.Context, op, id string, source Source, owner contracts.Access, d *Description, recheck func() error) (int, object, error) {
	r, release, err := s.acquire(ctx, roomKey{owner.RoomID, source}, op == "reserve")
	if err != nil {
		return 0, nil, err
	}
	if r == nil {
		if op == "delete" {
			return 204, nil, nil
		}
		return 0, nil, failure(404, "not_found")
	}
	defer release()
	if err = s.sweep(ctx, r); err != nil {
		return 0, nil, err
	}
	if c := r.connections[id]; c != nil {
		if c.owner.UserID != owner.UserID || c.owner.AdmissionID != owner.AdmissionID {
			return 0, nil, failure(404, "not_found")
		}
		switch op {
		case "delete":
			return 204, nil, s.drop(ctx, r, id)
		case "reserve":
			return 200, c.reservation, nil
		case "lease":
			c.expires = s.deadline(owner)
			return 200, object{"expiresAt": c.expires.UTC()}, nil
		case "description":
			return s.negotiate(ctx, r, id, c, source, d, recheck)
		}
	}
	if op == "delete" {
		return 204, nil, nil
	}
	if _, ok := r.closed[id]; ok {
		return 0, nil, failure(410, "connection_expired")
	}
	if op != "reserve" {
		return 0, nil, failure(404, "not_found")
	}
	return s.reserve(ctx, r, id, source, owner, recheck)
}

func remoteDescription(e event, kind string) (*Description, error) {
	if e.JSEP == nil || e.JSEP.Type != kind || strings.TrimSpace(e.JSEP.SDP) == "" {
		return nil, errJanus
	}
	return e.JSEP, nil
}
func (s *Service) reserve(ctx context.Context, r *room, id string, source Source, owner contracts.Access, recheck func() error) (int, object, error) {
	if len(r.closed) >= 2048 {
		return 0, nil, failure(429, "rate_limited")
	}
	published := false
	for _, c := range r.connections {
		if c.owner.AdmissionID == owner.AdmissionID || (owner.IsHost && c.owner.IsHost) {
			return 0, nil, failure(409, "connection_exists")
		}
		if c.owner.IsHost && c.submitted != nil && c.session.online.Load() {
			published = true
		}
	}
	if !owner.IsHost && !published {
		return 0, nil, failure(409, "publisher_unavailable")
	}
	c := &connection{owner: owner, session: s.newSession(), expires: s.deadline(owner)}
	r.connections[id] = c
	defer func() {
		if c.reservation == nil {
			s.abort(r, id)
		}
	}()
	if err := c.session.attach(ctx); err != nil {
		return 0, nil, err
	}
	var remote *Description
	if owner.IsHost {
		create := object{
			"request": "create", "description": "lecture-" + strings.ReplaceAll(owner.RoomID, "-", "") + "-" + string(source),
			"publishers": 1, "audiocodec": "opus", "is_private": false, "permanent": false,
		}
		if source != Audio {
			create["videocodec"] = "h264,vp8"
			create["h264_profile"] = "42e01f"
		}
		e, err := c.session.message(ctx, create, nil, 0)
		if err != nil {
			return 0, nil, err
		}
		if e.Plugin.Data.Room <= 0 {
			return 0, nil, errJanus
		}
		r.number = e.Plugin.Data.Room
		joined, err := c.session.message(ctx, object{"request": "join", "room": r.number, "ptype": "publisher"}, nil, 0)
		if err != nil {
			return 0, nil, err
		}
		if joined.Plugin.Data.ID <= 0 {
			return 0, nil, errJanus
		}
		r.feed = joined.Plugin.Data.ID
	} else {
		joined, err := c.session.message(ctx, object{"request": "join", "room": r.number, "ptype": "subscriber", "streams": []object{{"feed": r.feed}}}, nil, 0)
		if err != nil {
			return 0, nil, err
		}
		remote, err = remoteDescription(joined, "offer")
		if err != nil {
			return 0, nil, err
		}
	}
	if err := recheck(); err != nil {
		return 0, nil, err
	}
	c.reservation = s.reservation(id, c, remote)
	return 201, c.reservation, nil
}

func (s *Service) negotiate(ctx context.Context, r *room, id string, c *connection, source Source, d *Description, recheck func() error) (int, object, error) {
	if err := d.Validate(c.owner.IsHost, source); err != nil {
		return 0, nil, err
	}
	if c.submitted != nil {
		if *c.submitted != *d {
			return 0, nil, failure(409, "negotiation_conflict")
		}
		return 200, c.negotiation, nil
	}
	defer func() {
		if c.submitted == nil {
			s.abort(r, id)
		}
	}()
	req := object{"request": "start", "room": r.number}
	if c.owner.IsHost {
		req = object{"request": "publish"}
		if source == Audio {
			req["audiocodec"] = "opus"
		}
	}
	res, err := c.session.message(ctx, req, d, 0)
	if err != nil {
		return 0, nil, err
	}
	var remote *Description
	if c.owner.IsHost {
		remote, err = remoteDescription(res, "answer")
		if err != nil {
			return 0, nil, err
		}
	}
	if err = recheck(); err != nil {
		return 0, nil, err
	}
	c.submitted = d
	c.negotiation = object{"remoteDescription": remote}
	return 200, c.negotiation, nil
}

// After a partial negotiation, an independent deadline allows cleanup even after client disconnect.
func (s *Service) abort(r *room, id string) {
	c := r.connections[id]
	c.expires = s.now()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = s.drop(ctx, r, id) // Expired entries are retried by the next sweep.
}

func (s *Service) drop(ctx context.Context, r *room, id string) error {
	c := r.connections[id]
	if c == nil {
		return nil
	}
	if c.owner.IsHost {
		for other, entry := range r.connections {
			if !entry.owner.IsHost {
				if err := s.drop(ctx, r, other); err != nil {
					return err
				}
			}
		}
		if r.number != 0 {
			control := c.session
			if control.failed.Load() {
				control = s.newSession()
				defer func() {
					cleanup, cancel := context.WithTimeout(context.Background(), 2*time.Second)
					defer cancel()
					_ = control.destroy(cleanup)
				}()
				if err := control.attach(ctx); err != nil {
					return err
				}
			}
			if _, err := control.message(ctx, object{"request": "destroy", "room": r.number}, nil, 426); err != nil {
				return err
			}
			r.number = 0
			r.feed = 0
		}
	}
	if err := c.session.destroy(ctx); err != nil {
		return err
	}
	delete(r.connections, id)
	r.closed[id] = s.now().Add(45 * time.Second)
	return nil
}
func (s *Service) sweep(ctx context.Context, r *room) error {
	now := s.now()
	for id, expiry := range r.closed {
		if !expiry.After(now) {
			delete(r.closed, id)
		}
	}
	for id, c := range r.connections {
		if !c.expires.After(now) || c.session.failed.Load() {
			if err := s.drop(ctx, r, id); err != nil {
				return err
			}
		}
	}
	return nil
}
func (s *Service) Close(ctx context.Context, id string, admission *string) error {
	var result error
	for _, source := range [...]Source{Audio, Camera, Screen} {
		result = errors.Join(result, s.closeSource(ctx, roomKey{id, source}, admission))
	}
	return result
}

func (s *Service) closeSource(ctx context.Context, id roomKey, admission *string) error {
	r, release, err := s.acquire(ctx, id, false)
	if err != nil || r == nil {
		return err
	}
	defer release()
	for id, c := range r.connections {
		if admission == nil || c.owner.AdmissionID == *admission {
			if err = s.drop(ctx, r, id); err != nil {
				return err
			}
		}
	}
	return nil
}
func (s *Service) ConnectedAdmissions(ctx context.Context, id string) (map[string]bool, error) {
	connected := make(map[string]bool)
	r, release, err := s.acquire(ctx, roomKey{id, Audio}, false)
	if err != nil || r == nil {
		return connected, err
	}
	defer release()
	now := s.now()
	for _, c := range r.connections {
		if c.session.online.Load() && c.expires.After(now) {
			connected[c.owner.AdmissionID] = true
		}
	}
	return connected, nil
}

func (s *Service) published(ctx context.Context, id roomKey) (bool, error) {
	r, release, err := s.acquire(ctx, id, false)
	if err != nil || r == nil {
		return false, err
	}
	defer release()
	now := s.now()
	for _, c := range r.connections {
		if c.owner.IsHost && c.submitted != nil && c.session.online.Load() && c.expires.After(now) {
			return true, nil
		}
	}
	return false, nil
}
