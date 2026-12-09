package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"burmalstu/calling-service/src/rooms"
	"burmalstu/calling-service/src/rtc"
	"burmalstu/calling-service/src/web"
)

func run() error {
	cfg, err := web.LoadConfig(os.Getenv)
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	media := rtc.New(cfg.Media, nil, time.Now)
	service, err := rooms.Open(ctx, cfg.Connection, cfg.Portal, cfg.SigningKey, media, web.NewBarrier(cfg))
	if err != nil {
		return errors.New("invalid LIVE_DB_CONNECTION")
	}
	defer service.Close()
	server := &http.Server{
		Addr: cfg.ListenAddr, Handler: web.NewHandler(cfg, service, media, time.Now),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 60 * time.Second,
		IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32768,
	}
	lifecycle := make(chan error, 1)
	serving := make(chan error, 1)
	maintained := make(chan struct{})
	go func() { lifecycle <- service.Run(ctx); close(lifecycle) }()
	go func() { media.Maintain(ctx); close(maintained) }()
	go func() { serving <- server.ListenAndServe(); close(serving) }()
	var failure error
	select {
	case <-ctx.Done():
	case <-lifecycle:
		if ctx.Err() == nil {
			failure = errors.New("lecture controller stopped")
		}
	case err = <-serving:
		if !errors.Is(err, http.ErrServerClosed) {
			failure = errors.New("lecture HTTP server stopped")
		}
	}
	stop()
	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err = server.Shutdown(shutdown); err != nil {
		_ = server.Close()
		failure = errors.New("lecture HTTP shutdown timed out")
	}
	<-lifecycle
	<-maintained
	<-serving
	return failure
}
func main() {
	if err := run(); err != nil {
		log.Print(err)
		os.Exit(1)
	}
}
