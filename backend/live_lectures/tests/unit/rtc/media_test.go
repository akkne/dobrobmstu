package rtc_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"burmalstu/calling-service/src/contracts"
	"burmalstu/calling-service/src/rtc"
)

const offer = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=sendonly\r\n"

func TestDescription(t *testing.T) {
	for _, tc := range []struct {
		name, kind, sdp string
		host            bool
		status          int
	}{
		{"publisher", "offer", offer, true, 0}, {"listener", "answer", strings.Replace(offer, "sendonly", "recvonly", 1), false, 0},
		{"wrong-type", "answer", offer, true, 400}, {"missing-version", "offer", strings.TrimPrefix(offer, "v=0\r\n"), true, 400},
		{"data", "offer", offer + "m=application 9 UDP/DTLS/SCTP webrtc-datachannel", true, 400},
		{"video", "offer", offer + "m=video 9 UDP/TLS/RTP/SAVPF 111", true, 400},
		{"two-directions", "offer", offer + "a=recvonly", true, 400},
		{"two-sources", "offer", offer + "a=ssrc:10 cname:a\r\na=ssrc:11 cname:b", true, 400},
		{"two-msid", "offer", offer + "a=msid:a a\r\na=msid:b b", true, 400},
		{"simulcast", "offer", offer + "a=simulcast:send a", true, 400},
		{"rid", "offer", offer + "a=rid:second send", true, 400},
		{"inactive", "offer", strings.Replace(offer, "m=audio 9", "m=audio 0", 1), true, 400},
		{"wrong-payload", "offer", strings.Replace(offer, "rtpmap:111", "rtpmap:98", 1), true, 400},
		{"wrong-codec", "offer", strings.Replace(offer, "opus/48000/2", "PCMU/8000", 1), true, 400},
		{"no-encryption", "offer", strings.Replace(offer, "UDP/TLS/RTP/SAVPF", "RTP/AVP", 1), true, 400},
		{"oversize", "offer", offer + strings.Repeat("я", 33000), true, 413},
	} {
		t.Run(tc.name, func(t *testing.T) {
			err := (rtc.Description{Type: tc.kind, SDP: tc.sdp}).Validate(tc.host, rtc.Audio)
			if tc.status == 0 && err == nil {
				return
			}
			var e *contracts.Error
			if !errors.As(err, &e) || e.Status != tc.status {
				t.Fatalf("expected %d, got %v", tc.status, err)
			}
		})
	}
}

func TestVideoDescriptionAllowsOneTrackWithRTX(t *testing.T) {
	const vp8 = "v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96 97\r\na=rtpmap:96 VP8/90000\r\na=rtpmap:97 rtx/90000\r\na=fmtp:97 apt=96\r\na=sendonly\r\na=ssrc-group:FID 42 43\r\na=ssrc:42 cname:video\r\na=ssrc:43 cname:video\r\n"
	for _, source := range [...]rtc.Source{rtc.Camera, rtc.Screen} {
		if err := (rtc.Description{Type: "offer", SDP: vp8}).Validate(true, source); err != nil {
			t.Errorf("%s VP8 with RTX: %v", source, err)
		}
		h264 := strings.Replace(vp8, "VP8/90000", "H264/90000", 1)
		if err := (rtc.Description{Type: "offer", SDP: h264}).Validate(true, source); err != nil {
			t.Errorf("%s H264 with RTX: %v", source, err)
		}
		for _, invalid := range []string{
			offer,
			vp8 + "a=ssrc:44 cname:second\r\n",
			vp8 + "a=ssrc-group:SIM 42 43\r\n",
			vp8 + "m=video 9 UDP/TLS/RTP/SAVPF 96\r\n",
			strings.Replace(vp8, "VP8/90000", "AV1/90000", 1),
		} {
			if err := (rtc.Description{Type: "offer", SDP: invalid}).Validate(true, source); err == nil {
				t.Errorf("%s accepted unsupported SDP: %q", source, invalid)
			}
		}
	}
}

// The plugin acknowledges publish immediately; the SDP arrives via the long poll.
func TestJanusNegotiationLeaseAndRevocation(t *testing.T) {
	type obj = map[string]any
	var destroyed atomic.Int32
	events := make(chan obj, 8)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		write := func(v obj) { _ = json.NewEncoder(w).Encode(v) }
		plugin := func(d obj) obj { return obj{"janus": "success", "plugindata": obj{"data": d}} }
		if r.Method == "GET" {
			select {
			case event := <-events:
				write(event)
			case <-r.Context().Done():
			}
			return
		}
		var req struct {
			Janus, Transaction string
			Body               struct{ Request string }
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			t.Error(err)
			return
		}
		switch req.Janus {
		case "create", "attach":
			write(obj{"janus": "success", "data": obj{"id": 123}})
		case "destroy":
			destroyed.Add(1)
			write(obj{"janus": "success"})
		case "message":
			switch req.Body.Request {
			case "create":
				write(plugin(obj{"room": 987}))
			case "join":
				write(plugin(obj{"id": 777}))
			case "destroy":
				write(plugin(obj{}))
			case "publish":
				result := plugin(obj{})
				result["transaction"] = req.Transaction
				result["jsep"] = obj{"type": "answer", "sdp": "answer from SFU"}
				events <- result
				events <- obj{"janus": "webrtcup"}
				write(obj{"janus": "ack"})
			default:
				t.Errorf("unexpected plugin event %s", req.Body.Request)
			}
		default:
			t.Errorf("unexpected Janus request %s", req.Janus)
		}
	}))
	t.Cleanup(server.Close)
	now := time.Now().UTC()
	service := rtc.New(rtc.Config{Janus: server.URL, TurnHost: "127.0.0.1", TurnSecret: "test-secret-123456", TurnTLSHost: "localhost"}, server.Client(), func() time.Time { return now })
	mux := http.NewServeMux()
	const room = "room"
	actor := contracts.Access{RoomID: room, UserID: "user", AdmissionID: "admission", IsHost: true, ExpiresAt: now.Add(time.Hour)}
	revokeOnRecheck := false
	require := func(r *http.Request, id string) (contracts.Access, error) {
		if revokeOnRecheck {
			if r.Header.Get("X-Test-Access-Read") != "" {
				return contracts.Access{}, &contracts.Error{Status: 403, Code: "participant_removed"}
			}
			r.Header.Set("X-Test-Access-Read", "1")
		}
		return actor, nil
	}
	fail := func(w http.ResponseWriter, r *http.Request, err error) {
		var e *contracts.Error
		if !errors.As(err, &e) {
			t.Fatal(err)
		}
		w.WriteHeader(e.Status)
	}
	service.Mount(mux, require, fail)
	request := func(method, path, data string, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, "/api/v1/live-rooms/room/connections/"+path, strings.NewReader(data))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s got %d want %d", method, path, w.Code, want)
		}
		return w
	}
	t.Cleanup(func() { _ = service.Close(context.Background(), room, nil) })
	initial := request("PUT", "id", "", 201)
	if !strings.Contains(initial.Body.String(), "turns:localhost:5349?transport=tcp") || initial.Header().Get("Location") == "" {
		t.Fatal("missing reservation metadata")
	}
	request("PUT", "ID", "", 200)
	request("PUT", "other", "", 409)
	actor.AdmissionID = "stranger"
	request("DELETE", "id", "", 404)
	actor.AdmissionID = "admission"
	body, _ := json.Marshal(rtc.Description{Type: "offer", SDP: offer})
	answer := request("PUT", "id/description", string(body), 200)
	if !strings.Contains(answer.Body.String(), "answer from SFU") {
		t.Fatal("missing remote description")
	}
	request("PUT", "id/description", string(body), 200)
	request("PUT", "id/description", strings.Replace(string(body), "a=sendonly", "a=msid:a b\\r\\na=sendonly", 1), 409)
	request("PUT", "id/lease", "", 200)
	now = now.Add(46 * time.Second)
	request("PUT", "id/lease", "", 410)
	request("DELETE", "id", "", 204)
	if destroyed.Load() != 1 {
		t.Fatalf("%d destroyed Janus sessions", destroyed.Load())
	}
	actor.IsHost = false
	if w := request("PUT", "listener", "", 409); w.Header().Get("Retry-After") != "2" {
		t.Fatal("missing retry hint")
	}
	actor.IsHost = true
	revokeOnRecheck = true
	request("PUT", "revoked", "", 403)
	request("PUT", "revoked/lease", "", 410)
	if destroyed.Load() != 2 {
		t.Fatal("partially authorized reservation leaked a session")
	}

}
