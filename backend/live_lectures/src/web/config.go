package web

import (
	"encoding/base64"
	"errors"
	"net"
	"net/url"
	"strconv"
	"strings"

	"burmalstu/calling-service/src/rtc"
)

type Config struct {
	Connection, SSO, Portal, Chat, ServiceKey, ListenAddr string
	Media                                                 rtc.Config
	SigningKey                                            []byte
	CameraPort                                            string
}

func LoadConfig(get func(string) string) (Config, error) {
	var c Config
	for _, spec := range []struct {
		name string
		dest *string
	}{
		{"LIVE_SSO_ORIGIN", &c.SSO}, {"LIVE_PORTAL_ORIGIN", &c.Portal}, {"CHAT_SERVICE_ORIGIN", &c.Chat},
	} {
		raw := get(spec.name)
		u, err := url.Parse(raw)
		if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || (u.EscapedPath() != "" && u.EscapedPath() != "/") || u.ForceQuery || u.RawQuery != "" || strings.Contains(raw, "#") {
			return Config{}, errors.New("invalid " + spec.name)
		}
		if spec.name == "LIVE_PORTAL_ORIGIN" && u.Scheme == "http" && !strings.EqualFold(u.Hostname(), "localhost") && !net.ParseIP(u.Hostname()).IsLoopback() {
			return Config{}, errors.New("invalid LIVE_PORTAL_ORIGIN")
		}
		host := strings.ToLower(u.Hostname())
		port := u.Port()
		if port != "" && !(port == "443" && u.Scheme == "https") && !(port == "80" && u.Scheme == "http") {
			host = net.JoinHostPort(host, port)
		} else if strings.Contains(host, ":") {
			host = "[" + host + "]"
		}
		*spec.dest = u.Scheme + "://" + host
	}
	c.Connection = get("LIVE_DB_CONNECTION")
	c.ServiceKey = get("CHAT_SERVICE_KEY")
	if c.Connection == "" {
		return Config{}, errors.New("missing LIVE_DB_CONNECTION")
	}
	if c.ServiceKey == "" || strings.ContainsAny(c.ServiceKey, "\r\n") {
		return Config{}, errors.New("invalid CHAT_SERVICE_KEY")
	}
	var err error
	c.SigningKey, err = base64.StdEncoding.DecodeString(get("LIVE_SIGNING_KEY"))
	if err != nil || len(c.SigningKey) < 32 || len(c.SigningKey) > 256 {
		return Config{}, errors.New("invalid LIVE_SIGNING_KEY")
	}
	c.ListenAddr = get("LIVE_LISTEN_ADDR")
	if c.ListenAddr == "" {
		c.ListenAddr = ":8080"
	}
	if _, _, err = net.SplitHostPort(c.ListenAddr); err != nil {
		return Config{}, errors.New("invalid LIVE_LISTEN_ADDR")
	}
	c.Media.Janus = get("Media__Janus")
	if c.Media.Janus == "" {
		c.Media.Janus = "http://janus:8088/janus"
	}
	c.Media.JanusAdmin = get("Media__JanusAdmin")
	if c.Media.JanusAdmin == "" {
		c.Media.JanusAdmin = "http://janus:7088/admin"
	}
	for _, entry := range []struct{ name, value string }{{"Media__Janus", c.Media.Janus}, {"Media__JanusAdmin", c.Media.JanusAdmin}} {
		u, err := url.Parse(entry.value)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
			return Config{}, errors.New("invalid " + entry.name)
		}
	}
	c.Media.TurnHost = get("Media__TurnHost")
	if c.Media.TurnHost == "" {
		c.Media.TurnHost = "127.0.0.1"
	}
	c.Media.TurnTLSHost = get("Media__TurnTlsHost")
	if c.Media.TurnTLSHost == "" {
		c.Media.TurnTLSHost = c.Media.TurnHost
	}
	if !validHost(c.Media.TurnHost) {
		return Config{}, errors.New("invalid Media__TurnHost")
	}
	if !validHost(c.Media.TurnTLSHost) {
		return Config{}, errors.New("invalid Media__TurnTlsHost")
	}
	c.Media.TurnSecret = get("Media__TurnSecret")
	if len(c.Media.TurnSecret) < 16 {
		return Config{}, errors.New("invalid Media__TurnSecret")
	}
	c.CameraPort = get("LIVE_CAMERA_PORT")
	if c.CameraPort != "" {
		port, err := strconv.ParseUint(c.CameraPort, 10, 16)
		if err != nil || port == 0 || !strings.HasPrefix(c.Portal, "https://") {
			return Config{}, errors.New("invalid LIVE_CAMERA_PORT")
		}
		c.CameraPort = strconv.FormatUint(port, 10)
	}
	return c, nil
}

func validHost(host string) bool {
	if net.ParseIP(host) != nil {
		return true
	}
	host = strings.TrimSuffix(host, ".")
	if len(host) > 253 || host == "" {
		return false
	}
	for _, label := range strings.Split(host, ".") {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' {
			return false
		}
		for _, c := range label {
			if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-') {
				return false
			}
		}
	}
	return true
}
