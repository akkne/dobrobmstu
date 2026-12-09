package rtc

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"time"
)

type object = map[string]any

var errJanus = errors.New("Janus operation failed")

type pluginData struct {
	Room  int64 `json:"room"`
	ID    int64 `json:"id"`
	Error int   `json:"error_code"`
	List  *[]struct {
		Room        int64
		Description string
	} `json:"list"`
}
type event struct {
	Kind        string                     `json:"janus"`
	Transaction string                     `json:"transaction"`
	Data        struct{ ID int64 }         `json:"data"`
	Plugin      struct{ Data *pluginData } `json:"plugindata"`
	JSEP        *Description               `json:"jsep"`
	Error       *struct{ Code int }        `json:"error"`
	Sessions    *[]int64                   `json:"sessions"`
}

func transaction() string { var b [16]byte; rand.Read(b[:]); return hex.EncodeToString(b[:]) }
func exchange(ctx context.Context, httpClient *http.Client, url string, body object) (event, error) {
	var result event
	method := http.MethodGet
	var reader io.Reader
	if body != nil {
		method = http.MethodPost
		if _, ok := body["transaction"]; !ok {
			body["transaction"] = transaction()
		}
		data, err := json.Marshal(body)
		if err != nil {
			return result, err
		}
		reader = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, method, url, reader)
	if err != nil {
		return result, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := httpClient.Do(req)
	if err != nil {
		return result, err
	}
	defer res.Body.Close()
	if res.StatusCode/100 != 2 {
		return result, errJanus
	}
	const max = 2 << 20
	data, err := io.ReadAll(io.LimitReader(res.Body, max+1))
	if err != nil {
		return result, err
	}
	if len(data) > max {
		return result, errJanus
	}
	err = json.Unmarshal(data, &result)
	return result, err
}

type session struct {
	client            *http.Client
	root, url, handle string
	cancel            context.CancelFunc
	done              chan struct{}
	pending           sync.Map
	online            atomic.Bool
	failed            atomic.Bool
}

func (s *session) attach(ctx context.Context) error {
	created, err := exchange(ctx, s.client, s.root, object{"janus": "create"})
	if err != nil {
		return err
	}
	if created.Kind != "success" || created.Data.ID <= 0 {
		return errJanus
	}
	s.url = fmt.Sprintf("%s/%d", s.root, created.Data.ID)
	attached, err := exchange(ctx, s.client, s.url, object{"janus": "attach", "plugin": "janus.plugin.videoroom"})
	if err != nil {
		return err
	}
	if attached.Kind != "success" || attached.Data.ID <= 0 {
		return errJanus
	}
	s.handle = fmt.Sprintf("%s/%d", s.url, attached.Data.ID)
	poll, cancel := context.WithCancel(context.Background())
	s.cancel = cancel
	s.done = make(chan struct{})
	go s.poll(poll)
	return nil
}

func (s *session) poll(ctx context.Context) {
	defer func() { s.online.Store(false); s.failed.Store(true); close(s.done) }()
	for {
		evt, err := exchange(ctx, s.client, s.url+"?rid="+strconv.FormatInt(time.Now().UnixMilli(), 10), nil)
		if err != nil {
			return
		}
		if ch, ok := s.pending.Load(evt.Transaction); ok {
			select {
			case ch.(chan event) <- evt:
			default:
			}
		}
		switch evt.Kind {
		case "webrtcup":
			s.online.Store(true)
		case "hangup", "timeout", "detached", "error":
			return
		}
	}
}

func (s *session) message(ctx context.Context, body object, d *Description, allowed int) (event, error) {
	tx := transaction()
	events := make(chan event, 1)
	s.pending.Store(tx, events)
	defer s.pending.Delete(tx)
	request := object{"janus": "message", "transaction": tx, "body": body}
	if d != nil {
		request["jsep"] = object{"type": d.Type, "sdp": d.SDP, "trickle": false}
	}
	res, err := exchange(ctx, s.client, s.handle, request)
	if err != nil {
		return res, err
	}
	if res.Kind == "ack" {
		select {
		case res = <-events:
		case <-ctx.Done():
			return res, ctx.Err()
		case <-s.done:
			return res, errJanus
		}
	}
	if res.Error != nil || res.Plugin.Data == nil || (res.Plugin.Data.Error != 0 && res.Plugin.Data.Error != allowed) {
		return res, errJanus
	}
	return res, nil
}

func (s *session) destroy(ctx context.Context) error {
	if s.cancel != nil {
		s.cancel()
		<-s.done
	}
	if s.url == "" {
		return nil
	}
	res, err := exchange(ctx, s.client, s.url, object{"janus": "destroy"})
	if err != nil {
		return err
	}
	if res.Kind != "success" && (res.Error == nil || res.Error.Code != 458) {
		return errJanus
	}
	return nil
}
func (s *session) keepalive(ctx context.Context) error {
	res, err := exchange(ctx, s.client, s.url, object{"janus": "keepalive"})
	if err != nil {
		return err
	}
	if res.Kind != "ack" {
		return errJanus
	}
	return nil
}
