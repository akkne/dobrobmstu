package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgconn"

	"burmalstu/calling-service/src/rooms"
	"burmalstu/calling-service/src/rtc"
	"burmalstu/calling-service/src/web"
)

// Log only stage names and technical categories. Errors from the database and
// listener may include addresses, SQL, query values or connection credentials.
func stopped(stage string, err error) error {
	var staged interface{ Stage() string }
	if errors.As(err, &staged) {
		switch name := staged.Stage(); name {
		case "migrations", "leader", "reconcile":
			stage += "/" + name
		}
	}
	category := "unexpected_exit"
	var pg *pgconn.PgError
	var network net.Error
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		category = "deadline_exceeded"
	case errors.Is(err, context.Canceled):
		category = "cancelled"
	case errors.As(err, &pg):
		category = "postgres"
		// Only PostgreSQL's fixed-length public SQLSTATE is safe to include.
		if len(pg.Code) == 5 {
			valid := true
			for _, c := range pg.Code {
				if !(c >= '0' && c <= '9' || c >= 'A' && c <= 'Z') {
					valid = false
					break
				}
			}
			if valid {
				category += "/" + pg.Code
			}
		}
	case errors.As(err, &network):
		category = "network"
	case err != nil:
		category = fmt.Sprintf("%T", err)
	}
	return fmt.Errorf("lecture controller failure: stage=%s class=%s", stage, category)
}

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
		BaseContext: func(net.Listener) context.Context { return ctx },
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
	case err = <-lifecycle:
		if ctx.Err() == nil {
			failure = stopped("lifecycle", err)
		}
	case err = <-serving:
		if !errors.Is(err, http.ErrServerClosed) {
			failure = stopped("http/listen", err)
		}
	}
	stop()
	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err = server.Shutdown(shutdown); err != nil {
		_ = server.Close()
		failure = errors.Join(failure, stopped("http/shutdown", err))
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
