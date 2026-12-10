package camera

import (
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"net"
	"net/http"
	"net/url"
	"sync"
	"sync/atomic"
	"time"

	"burmalstu/calling-service/src/contracts"
	"github.com/quic-go/quic-go"
	"github.com/quic-go/quic-go/http3"
	"github.com/quic-go/webtransport-go"
)

const ticketLifetime = 20 * time.Second
const leaseLifetime = 30 * time.Second
const transportPath = "/camera"

type Ticket struct {
	URL             string `json:"url"`
	CertificateHash string `json:"certificateHash"`
	ConnectionID    string `json:"connectionId"`
}

type Validate func(context.Context) (contracts.Access, error)

type permit struct {
	id       string
	access   contracts.Access
	validate Validate
	expires  time.Time
}

type feed struct {
	publisher *connection
	viewers   map[string]*connection
}

type connection struct {
	id     string
	access contracts.Access
	expiry atomic.Int64
	cancel context.CancelFunc
	frames chan []byte
}

type Service struct {
	server  *webtransport.Server
	certs   certificates
	public  url.URL
	origin  string
	mu      sync.Mutex
	tickets map[string]permit
	rooms   map[string]*feed
}

func New(origin string, port string) (*Service, error) {
	portal, err := url.Parse(origin)
	if err != nil {
		return nil, err
	}
	service := &Service{
		certs:   certificates{host: portal.Hostname()},
		public:  url.URL{Scheme: "https", Host: net.JoinHostPort(portal.Hostname(), port), Path: transportPath},
		origin:  origin,
		tickets: make(map[string]permit),
		rooms:   make(map[string]*feed),
	}
	if _, _, err := service.certs.current(); err != nil {
		return nil, err
	}
	h3 := &http3.Server{
		Addr: ":8444",
		TLSConfig: http3.ConfigureTLSConfig(&tls.Config{
			MinVersion: tls.VersionTLS13,
			GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) {
				cert, _, err := service.certs.current()
				return cert, err
			},
		}),
		QUICConfig: &quic.Config{
			EnableDatagrams: true, EnableStreamResetPartialDelivery: true,
			MaxIncomingStreams: 4, MaxIncomingUniStreams: 8,
			MaxIdleTimeout: 20 * time.Second, KeepAlivePeriod: 8 * time.Second,
		},
		MaxHeaderBytes: 8192,
		IdleTimeout:    20 * time.Second,
		Handler:        http.HandlerFunc(service.connect),
	}
	webtransport.ConfigureHTTP3Server(h3)
	service.server = &webtransport.Server{H3: h3, CheckOrigin: service.checkOrigin}
	return service, nil
}

func (s *Service) Serve() error { return s.server.ListenAndServe() }
func (s *Service) Close() error { return s.server.Close() }

func (s *Service) checkOrigin(r *http.Request) bool {
	return len(r.Header.Values("Origin")) == 1 && r.Header.Get("Origin") == s.origin
}

func (s *Service) Issue(access contracts.Access, validate Validate) (Ticket, error) {
	var secret [32]byte
	if _, err := rand.Read(secret[:]); err != nil {
		return Ticket{}, err
	}
	_, pin, err := s.certs.current()
	if err != nil {
		return Ticket{}, err
	}
	id := base64.RawURLEncoding.EncodeToString(secret[:])
	now := time.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	for token, entry := range s.tickets {
		if !entry.expires.After(now) ||
			(entry.access.RoomID == access.RoomID && entry.access.AdmissionID == access.AdmissionID) {
			delete(s.tickets, token)
		}
	}
	if len(s.tickets) >= 1024 {
		return Ticket{}, &contracts.Error{Status: 429, Code: "rate_limited"}
	}
	connectionID := rand.Text()
	s.tickets[id] = permit{id: connectionID, access: access, validate: validate, expires: now.Add(ticketLifetime)}
	target := s.public
	target.RawQuery = url.Values{"ticket": {id}}.Encode()
	return Ticket{URL: target.String(), CertificateHash: pin, ConnectionID: connectionID}, nil
}

func (s *Service) connect(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodConnect || r.URL.Path != transportPath {
		http.NotFound(w, r)
		return
	}
	if !s.checkOrigin(r) {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	client, p, status := s.attach(r.URL.Query().Get("ticket"), cancel)
	if client == nil {
		w.WriteHeader(status)
		return
	}
	defer s.detach(client)
	if !p.authorized(ctx) {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	session, err := s.server.Upgrade(w, r)
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	defer session.CloseWithError(0, "")
	stop := context.AfterFunc(session.Context(), cancel)
	defer stop()
	go client.watchLease(ctx)
	if client.access.IsHost {
		s.publish(ctx, session, client)
	} else {
		subscribe(ctx, session, client)
	}
}

func (p permit) authorized(parent context.Context) bool {
	ctx, cancel := context.WithTimeout(parent, 5*time.Second)
	defer cancel()
	current, err := p.validate(ctx)
	return err == nil && parent.Err() == nil && sameAdmission(current, p.access)
}

func sameAdmission(a, b contracts.Access) bool {
	return a.RoomID == b.RoomID && a.AdmissionID == b.AdmissionID && a.UserID == b.UserID && a.IsHost == b.IsHost
}

func (c *connection) watchLease(ctx context.Context) {
	timer := time.NewTimer(time.Until(time.Unix(0, c.expiry.Load())))
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
			remaining := time.Until(time.Unix(0, c.expiry.Load()))
			if remaining <= 0 {
				c.cancel()
				return
			}
			timer.Reset(remaining)
		}
	}
}

func (c *connection) active(ctx context.Context) bool {
	return ctx.Err() == nil && time.Now().UnixNano() < c.expiry.Load()
}

func (s *Service) Renew(id string, access contracts.Access) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	missing := &contracts.Error{Status: 404, Code: "not_found"}
	room := s.rooms[access.RoomID]
	if room == nil {
		return missing
	}
	client := room.viewers[access.AdmissionID]
	if access.IsHost {
		client = room.publisher
	}
	if client == nil || client.id != id || !sameAdmission(client.access, access) {
		return missing
	}
	now := time.Now()
	if now.UnixNano() >= client.expiry.Load() {
		return &contracts.Error{Status: 410, Code: "connection_expired"}
	}
	client.expiry.Store(now.Add(leaseLifetime).UnixNano())
	return nil
}

func (s *Service) attach(id string, cancel context.CancelFunc) (*connection, permit, int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	p, exists := s.tickets[id]
	delete(s.tickets, id)
	if !exists || !p.expires.After(time.Now()) {
		return nil, permit{}, http.StatusUnauthorized
	}
	room := s.rooms[p.access.RoomID]
	if room == nil {
		room = &feed{viewers: make(map[string]*connection)}
		s.rooms[p.access.RoomID] = room
	}
	client := &connection{id: p.id, access: p.access, cancel: cancel}
	client.expiry.Store(time.Now().Add(leaseLifetime).UnixNano())
	if p.access.IsHost {
		if room.publisher != nil {
			return nil, permit{}, http.StatusConflict
		}
		room.publisher = client
	} else {
		if old := room.viewers[p.access.AdmissionID]; old != nil {
			old.cancel()
		}
		client.frames = make(chan []byte, 1)
		room.viewers[p.access.AdmissionID] = client
	}
	return client, p, http.StatusOK
}

func (s *Service) detach(client *connection) {
	s.mu.Lock()
	defer s.mu.Unlock()
	room := s.rooms[client.access.RoomID]
	if room == nil {
		return
	}
	if room.publisher == client {
		room.publisher = nil
		room.broadcast(nil)
	}
	if room.viewers[client.access.AdmissionID] == client {
		delete(room.viewers, client.access.AdmissionID)
	}
	if room.publisher == nil && len(room.viewers) == 0 {
		delete(s.rooms, client.access.RoomID)
	}
}

// Revoke synchronizes camera teardown with the room's existing media barrier.
func (s *Service) Revoke(roomID string, admission *string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	matches := func(a contracts.Access) bool {
		return a.RoomID == roomID && (admission == nil || a.AdmissionID == *admission)
	}
	for id, entry := range s.tickets {
		if matches(entry.access) {
			delete(s.tickets, id)
		}
	}
	if room := s.rooms[roomID]; room != nil {
		if room.publisher != nil && matches(room.publisher.access) {
			room.publisher.cancel()
			room.publisher = nil
			room.broadcast(nil)
		}
		for id, viewer := range room.viewers {
			if matches(viewer.access) {
				viewer.cancel()
				delete(room.viewers, id)
			}
		}
		if room.publisher == nil && len(room.viewers) == 0 {
			delete(s.rooms, roomID)
		}
	}
}
