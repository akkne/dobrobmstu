// Package chatstore stores ordered lecture messages and access barriers in MongoDB.
package chatstore

import (
	"context"
	"errors"
	"slices"
	"sync"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"go.mongodb.org/mongo-driver/v2/mongo/readconcern"
	"go.mongodb.org/mongo-driver/v2/mongo/readpref"
	"go.mongodb.org/mongo-driver/v2/mongo/writeconcern"
)

var (
	ErrMessageConflict  = errors.New("message_conflict")
	ErrAdmissionExpired = errors.New("admission_expired")
	ErrUnavailable      = errors.New("chat_unavailable")
)

type Store struct {
	client   *mongo.Client
	db       *mongo.Database
	messages *mongo.Collection
	rooms    *mongo.Collection
	now      func() time.Time
	indexMu  sync.Mutex
	indexed  bool
}

func New(client *mongo.Client, now func() time.Time) *Store {
	return newStore(client, now, "live_lecture_chat")
}

func newStore(client *mongo.Client, now func() time.Time, name string) *Store {
	db := client.Database(name, options.Database().SetReadConcern(readconcern.Majority()).SetWriteConcern(writeconcern.Majority()).SetReadPreference(readpref.Primary()))
	return &Store{client: client, db: db, messages: db.Collection("messages"), rooms: db.Collection("chatRooms"), now: now}
}

func (s *Store) ensureIndexes(ctx context.Context) error {
	s.indexMu.Lock()
	defer s.indexMu.Unlock()
	if s.indexed {
		return nil
	}
	idx := func(name string, keys bson.D) mongo.IndexModel {
		return mongo.IndexModel{Keys: keys, Options: options.Index().SetName(name).SetUnique(true)}
	}
	_, err := s.messages.Indexes().CreateMany(ctx, []mongo.IndexModel{
		idx("room_sequence", bson.D{{Key: "roomId", Value: 1}, {Key: "seq", Value: 1}}),
		idx("author_idempotency", bson.D{{Key: "roomId", Value: 1}, {Key: "authorId", Value: 1}, {Key: "clientMessageId", Value: 1}}),
	})
	if err == nil {
		s.indexed = true
	}
	return err
}

func (s *Store) Ready(ctx context.Context) (bool, error) {
	if err := s.ensureIndexes(ctx); err != nil {
		return false, err
	}
	var reply struct {
		Primary    bool   `bson:"isWritablePrimary"`
		ReplicaSet string `bson:"setName"`
	}
	if err := s.db.RunCommand(ctx, bson.D{{Key: "hello", Value: 1}}).Decode(&reply); err != nil {
		return false, err
	}
	return reply.Primary && reply.ReplicaSet != "", nil
}

func (s *Store) ensureRoom(ctx context.Context, id bson.Binary) error {
	update := bson.M{"$setOnInsert": bson.M{"lastSeq": int64(0), "accessRevision": int64(0), "closed": false}}
	_, err := s.rooms.UpdateOne(ctx, bson.M{"_id": id}, update, options.UpdateOne().SetUpsert(true))
	if mongo.IsDuplicateKeyError(err) {
		return nil
	}
	return err
}

func (s *Store) Apply(ctx context.Context, roomID string, revision int64, closed bool) error {
	id, err := uuidBinary(roomID)
	if err != nil {
		return err
	}
	if err = s.ensureRoom(ctx, id); err != nil {
		return err
	}
	update := bson.M{"$max": bson.M{"accessRevision": revision}}
	if closed {
		update["$set"] = bson.M{"closed": true}
	}
	_, err = s.rooms.UpdateOne(ctx, bson.M{"_id": id}, update)
	return err
}

func (s *Store) Page(ctx context.Context, roomID string, before, after *int64, limit int) (Page, error) {
	id, err := uuidBinary(roomID)
	if err != nil {
		return Page{}, err
	}
	if before != nil && after != nil || limit < 1 || limit > 100 {
		return Page{}, errors.New("invalid page")
	}
	if err = s.ensureIndexes(ctx); err != nil {
		return Page{}, err
	}
	filter := bson.M{"roomId": id}
	direction := -1
	if before != nil {
		filter["seq"] = bson.M{"$lt": *before}
	}
	if after != nil {
		filter["seq"] = bson.M{"$gt": *after}
		direction = 1
	}
	rows, err := s.messages.Find(ctx, filter, options.Find().SetSort(bson.D{{Key: "seq", Value: direction}}).SetLimit(int64(limit+1)))
	if err != nil {
		return Page{}, err
	}
	defer rows.Close(ctx)
	result := Page{Items: make([]Message, 0, limit)}
	for rows.Next(ctx) {
		if len(result.Items) == limit {
			result.HasMore = true
			break
		}
		var doc messageDocument
		if err = rows.Decode(&doc); err != nil {
			return Page{}, err
		}
		m, err := doc.message()
		if err != nil {
			return Page{}, err
		}
		result.Items = append(result.Items, m)
	}
	if err = rows.Err(); err != nil {
		return Page{}, err
	}
	if direction < 0 {
		slices.Reverse(result.Items)
	}
	return result, nil
}
