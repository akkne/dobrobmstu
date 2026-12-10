package rooms

import (
	"context"
	"errors"
	"strings"
	"sync/atomic"
	"time"

	"burmalstu/calling-service/src/contracts"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Service struct {
	db     *pgxpool.Pool
	key    []byte
	portal string
	media  contracts.MediaControl
	chat   contracts.ChatBarrier
	ready  atomic.Bool
	writer chan struct{}
	now    func() time.Time
}

func Open(ctx context.Context, connection, portalOrigin string, signingKey []byte, media contracts.MediaControl, chat contracts.ChatBarrier, opts ...Option) (*Service, error) {
	cfg, err := parseConnection(connection)
	if err != nil {
		return nil, errors.New("invalid LIVE_DB_CONNECTION")
	}
	cfg.AfterConnect = func(_ context.Context, conn *pgx.Conn) error {
		conn.TypeMap().RegisterType(&pgtype.Type{Name: "timestamptz", OID: pgtype.TimestamptzOID, Codec: &pgtype.TimestamptzCodec{ScanLocation: time.UTC}})
		return nil
	}
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, errors.New("invalid LIVE_DB_CONNECTION")
	}
	service := &Service{db: db, key: signingKey, portal: strings.TrimRight(portalOrigin, "/"), media: media, chat: chat, writer: make(chan struct{}, 1), now: time.Now}
	for _, configure := range opts {
		configure(service)
	}
	return service, nil
}

type Option func(*Service)

func WithClock(now func() time.Time) Option { return func(s *Service) { s.now = now } }

func (s *Service) Ready() bool { return s.ready.Load() }
func (s *Service) Close()      { s.db.Close() }

func dbError(err error) error {
	var domain *contracts.Error
	if err == nil || errors.As(err, &domain) || errors.Is(err, context.Canceled) {
		return err
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return hidden()
	}
	return fail(503, "database_unavailable")
}
func (s *Service) write(ctx context.Context, c Command, fn func(operation) (Result, error)) (Result, error) {
	select {
	case s.writer <- struct{}{}:
		defer func() { <-s.writer }()
	case <-ctx.Done():
		return Result{}, ctx.Err()
	}
	for attempt := 0; ; attempt++ {
		var result Result
		err := pgx.BeginTxFunc(ctx, s.db, pgx.TxOptions{IsoLevel: pgx.Serializable}, func(tx pgx.Tx) error {
			var e error
			result, e = fn(operation{s, ctx, tx, c, s.now().UTC().Truncate(time.Microsecond)})
			return e
		})
		var pg *pgconn.PgError
		if attempt < 2 && errors.As(err, &pg) && pg.Code == "40001" {
			continue
		}
		return result, err
	}
}
func (s *Service) read(ctx context.Context, c Command, fn func(operation) (Result, error)) (Result, error) {
	var result Result
	err := pgx.BeginTxFunc(ctx, s.db, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var e error
		result, e = fn(operation{s, ctx, tx, c, s.now().UTC()})
		return e
	})
	return result, err
}
func (s *Service) Do(ctx context.Context, c Command) (Result, error) {
	var r Result
	var err error
	switch c.Operation {
	case Overview:
		r, err = s.read(ctx, c, operation.overview)
	case ListRooms:
		r, err = s.read(ctx, c, operation.list)
	case GetRoom:
		r, err = s.read(ctx, c, operation.get)
	case GetLessonInvitation:
		r, err = s.read(ctx, c, operation.lessonInvitation)
	case GetInvitation:
		r, err = s.read(ctx, c, operation.general)
	case ListRemovals:
		r, err = s.read(ctx, c, operation.removals)
	case ListParticipants:
		r, err = s.roster(ctx, c)
	case StartRoom, PrepareRoom:
		r, err = s.write(ctx, c, operation.save)
	case EndRoom:
		r, err = s.write(ctx, c, operation.end)
	case RotateInvitation:
		r, err = s.write(ctx, c, operation.general)
	case AdmitParticipant:
		r, err = s.write(ctx, c, operation.admit)
	case RenewPresence:
		r, err = s.write(ctx, c, operation.heartbeat)
	case LeaveRoom:
		r, err = s.write(ctx, c, operation.leave)
	case RemoveParticipant, CreatePersonalInvitation:
		r, err = s.write(ctx, c, operation.moderate)
	default:
		return Result{}, hidden()
	}
	return r, dbError(err)
}
