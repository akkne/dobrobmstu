package chatstore

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"go.mongodb.org/mongo-driver/v2/mongo/readconcern"
	"go.mongodb.org/mongo-driver/v2/mongo/readpref"
	"go.mongodb.org/mongo-driver/v2/mongo/writeconcern"
)

type receipt struct {
	doc     messageDocument
	created bool
}

func (s *Store) existing(ctx context.Context, filter bson.M, text string) (receipt, error) {
	var doc messageDocument
	if err := s.messages.FindOne(ctx, filter).Decode(&doc); err != nil {
		return receipt{}, err
	}
	if doc.Text != text {
		return receipt{}, ErrMessageConflict
	}
	return receipt{doc: doc}, nil
}

func (s *Store) Send(ctx context.Context, access Access, key, text string) (Message, bool, error) {
	room, err := uuidBinary(access.RoomID)
	if err != nil {
		return Message{}, false, err
	}
	author, err := uuidBinary(access.UserID)
	if err != nil {
		return Message{}, false, err
	}
	clientKey, err := uuidBinary(key)
	if err != nil {
		return Message{}, false, err
	}
	if err = s.ensureIndexes(ctx); err != nil {
		return Message{}, false, err
	}
	if err = s.ensureRoom(ctx, room); err != nil {
		return Message{}, false, err
	}
	session, err := s.client.StartSession()
	if err != nil {
		return Message{}, false, err
	}
	defer session.EndSession(ctx)
	keyFilter := bson.M{"roomId": room, "authorId": author, "clientMessageId": clientKey}
	transaction := options.Transaction().SetReadConcern(readconcern.Snapshot()).SetWriteConcern(writeconcern.Majority()).SetReadPreference(readpref.Primary())
	// Reserve part of the HTTP deadline for the majority read after an ambiguous commit.
	transactionContext, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	var committed receipt
	_, err = session.WithTransaction(transactionContext, func(tx context.Context) (any, error) {
		previous, findErr := s.existing(tx, keyFilter, text)
		if findErr == nil {
			committed = previous
			return nil, nil
		}
		if !errors.Is(findErr, mongo.ErrNoDocuments) {
			return nil, findErr
		}
		if !s.now().Before(access.ExpiresAt) {
			return nil, ErrAdmissionExpired
		}
		var sequence struct {
			Last int64 `bson:"lastSeq"`
		}
		filter := bson.M{"_id": room, "accessRevision": access.Revision, "closed": false}
		update := bson.M{"$inc": bson.M{"lastSeq": int64(1)}}
		findErr = s.rooms.FindOneAndUpdate(tx, filter, update, options.FindOneAndUpdate().SetReturnDocument(options.After)).Decode(&sequence)
		if errors.Is(findErr, mongo.ErrNoDocuments) {
			return nil, ErrUnavailable
		}
		if findErr != nil {
			return nil, findErr
		}
		id, idErr := newUUID()
		if idErr != nil {
			return nil, idErr
		}
		doc := messageDocument{ID: id, RoomID: room, Seq: sequence.Last, AuthorID: author, AuthorDisplayName: access.DisplayName, ClientMessageID: clientKey, Text: text, SentAt: s.now().UTC().Truncate(time.Millisecond)}
		if _, insertErr := s.messages.InsertOne(tx, doc); insertErr != nil {
			return nil, insertErr
		}
		committed = receipt{doc: doc, created: true}
		return nil, nil
	}, transaction)
	if err != nil {
		var serverError mongo.ServerError
		uncertain := errors.Is(err, context.DeadlineExceeded) || errors.As(err, &serverError) && serverError.HasErrorLabel("UnknownTransactionCommitResult")
		if !(mongo.IsDuplicateKeyError(err) || uncertain) || ctx.Err() != nil {
			return Message{}, false, err
		}
		readContext, stop := context.WithTimeout(ctx, 2*time.Second)
		defer stop()
		committed, err = s.existing(readContext, keyFilter, text)
		if errors.Is(err, mongo.ErrNoDocuments) {
			return Message{}, false, ErrUnavailable
		}
		if err != nil {
			return Message{}, false, err
		}
	}
	m, err := committed.doc.message()
	return m, committed.created, err
}
