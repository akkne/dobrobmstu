package chatapi

import (
	"errors"
	"net"
	"net/url"
	"strings"
)

// Config contains the process settings. Credentials are never written to logs.
type Config struct {
	AccessOrigin  string
	ServiceKey    string
	MongoURI      string
	MongoPassword string
	ListenAddr    string
}

func LoadConfig(getenv func(string) string) (Config, error) {
	cfg := Config{
		AccessOrigin:  getenv("LIVE_ACCESS_ORIGIN"),
		ServiceKey:    getenv("CHAT_SERVICE_KEY"),
		MongoURI:      getenv("LIVE_CHAT_MONGO_URI"),
		MongoPassword: getenv("LIVE_CHAT_PASSWORD"),
		ListenAddr:    getenv("CHAT_LISTEN_ADDR"),
	}
	origin, err := url.Parse(cfg.AccessOrigin)
	if err != nil || (origin.Scheme != "http" && origin.Scheme != "https") || origin.Hostname() == "" ||
		origin.User != nil || (origin.Path != "" && origin.Path != "/") || origin.RawQuery != "" ||
		origin.ForceQuery || origin.Fragment != "" {
		return Config{}, errors.New("invalid LIVE_ACCESS_ORIGIN")
	}
	cfg.AccessOrigin = strings.TrimSuffix(origin.String(), "/")
	if len(cfg.ServiceKey) < 32 {
		return Config{}, errors.New("CHAT_SERVICE_KEY requires at least 32 characters")
	}
	if cfg.MongoURI == "" {
		return Config{}, errors.New("missing LIVE_CHAT_MONGO_URI")
	}
	if cfg.ListenAddr == "" {
		cfg.ListenAddr = ":8080"
	}
	if _, _, err := net.SplitHostPort(cfg.ListenAddr); err != nil {
		return Config{}, errors.New("invalid CHAT_LISTEN_ADDR")
	}
	return cfg, nil
}
