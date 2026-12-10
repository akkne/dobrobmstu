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

	"burmalstu/chat-service/src/chatapi"
	"burmalstu/chat-service/src/chatstore"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

func run() error {
	cfg, err := chatapi.LoadConfig(os.Getenv)
	if err != nil {
		return err
	}
	mongoOptions := options.Client().ApplyURI(cfg.MongoURI).SetConnectTimeout(4 * time.Second).SetServerSelectionTimeout(4 * time.Second).SetTimeout(3 * time.Second)
	if cfg.MongoPassword != "" {
		mongoOptions.SetAuth(options.Credential{AuthSource: "live_lecture_chat", Username: "live_chat", Password: cfg.MongoPassword})
	}
	client, err := mongo.Connect(mongoOptions)
	if err != nil {
		return errors.New("invalid MongoDB connection settings")
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = client.Disconnect(ctx)
	}()
	access := chatapi.NewAccessClient(cfg.AccessOrigin, cfg.ServiceKey, &http.Client{Timeout: 4 * time.Second}, time.Now)
	server := &http.Server{
		Addr: cfg.ListenAddr, Handler: chatapi.NewHandler(access, chatstore.New(client, time.Now), cfg.ServiceKey),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 25 * time.Second,
		IdleTimeout: 60 * time.Second, MaxHeaderBytes: 32 * 1024,
	}
	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- server.ListenAndServe() }()
	select {
	case err := <-done:
		return err
	case <-stop.Done():
		ctx, finish := context.WithTimeout(context.Background(), 10*time.Second)
		defer finish()
		return server.Shutdown(ctx)
	}
}

func main() {
	if err := run(); err != nil {
		log.Print(err)
		os.Exit(1)
	}
}
