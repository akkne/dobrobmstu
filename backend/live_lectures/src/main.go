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

	"burmalstu/calling-service/src/camera"
	"burmalstu/calling-service/src/contracts"
	"burmalstu/calling-service/src/rooms"
	"burmalstu/calling-service/src/rtc"
	"burmalstu/calling-service/src/web"
)

type lectureMedia struct {
	contracts.MediaControl
	camera *camera.Service
}

func (m lectureMedia) Close(ctx context.Context, roomID string, admission *string) error {
	m.camera.Revoke(roomID, admission)
	return m.MediaControl.Close(ctx, roomID, admission)
}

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
	var control contracts.MediaControl = media
	routes := []web.MediaRoutes{media}
	var video *camera.Service
	if cfg.CameraPort != "" {
		video, err = camera.New(cfg.Portal, cfg.CameraPort)
		if err != nil {
			return stopped("camera/configure", err)
		}
		control = lectureMedia{MediaControl: media, camera: video}
		routes = append(routes, video)
	}
	service, err := rooms.Open(ctx, cfg.Connection, cfg.Portal, cfg.SigningKey, control, web.NewBarrier(cfg))
	if err != nil {
		return errors.New("invalid LIVE_DB_CONNECTION")
	}
	defer service.Close()
	server := &http.Server{
		Addr: cfg.ListenAddr, Handler: web.NewHandler(cfg, service, time.Now, routes...),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 60 * time.Second,
		IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32768,
		BaseContext: func(net.Listener) context.Context { return ctx },
	}
	lifecycle := make(chan error, 1)
	serving := make(chan error, 1)
	maintained := make(chan struct{})
	var cameraServing chan error
	if video != nil {
		cameraServing = make(chan error, 1)
		go func() { cameraServing <- video.Serve(); close(cameraServing) }()
	}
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
	case err = <-cameraServing:
		failure = stopped("camera/listen", err)
	}
	stop()
	if video != nil {
		_ = video.Close()
		<-cameraServing
	}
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
