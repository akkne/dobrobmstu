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
	result, err := session.WithTransaction(transactionContext, func(tx context.Context) (any, error) {
		return s.sendInTransaction(tx, access, keyFilter, messageDocument{
			RoomID: room, AuthorID: author, AuthorDisplayName: access.DisplayName,
			ClientMessageID: clientKey, Text: text,
		})
	}, transaction)
	cancel()
	var committed receipt
	if err != nil {
		committed, err = s.recoverReceipt(ctx, keyFilter, text, err)
		if err != nil {
			return Message{}, false, err
		}
	} else {
		committed = result.(receipt)
	}
	message, err := committed.doc.message()
	return message, committed.created, err
}

func (s *Store) sendInTransaction(ctx context.Context, access Access, keyFilter bson.M, doc messageDocument) (receipt, error) {
	previous, err := s.existing(ctx, keyFilter, doc.Text)
	if !errors.Is(err, mongo.ErrNoDocuments) {
		return previous, err
	}
	if !s.now().Before(access.ExpiresAt) {
		return receipt{}, ErrAdmissionExpired
	}

	var sequence struct {
		Last int64 `bson:"lastSeq"`
	}
	filter := bson.M{"_id": doc.RoomID, "accessRevision": access.Revision, "closed": false}
	update := bson.M{"$inc": bson.M{"lastSeq": int64(1)}}
	err = s.rooms.FindOneAndUpdate(ctx, filter, update, options.FindOneAndUpdate().SetReturnDocument(options.After)).Decode(&sequence)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return receipt{}, ErrUnavailable
	}
	if err != nil {
		return receipt{}, err
	}

	doc.ID, err = newUUID()
	if err != nil {
		return receipt{}, err
	}
	doc.Seq = sequence.Last
	doc.SentAt = s.now().UTC().Truncate(time.Millisecond)
	if _, err := s.messages.InsertOne(ctx, doc); err != nil {
		return receipt{}, err
	}
	return receipt{doc: doc, created: true}, nil
}

func (s *Store) recoverReceipt(ctx context.Context, keyFilter bson.M, text string, transactionErr error) (receipt, error) {
	var serverError mongo.ServerError
	uncertain := mongo.IsTimeout(transactionErr) ||
		errors.As(transactionErr, &serverError) && serverError.HasErrorLabel("UnknownTransactionCommitResult")
	if ctx.Err() != nil || !(mongo.IsDuplicateKeyError(transactionErr) || uncertain) {
		return receipt{}, transactionErr
	}
	readContext, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	committed, err := s.existing(readContext, keyFilter, text)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return receipt{}, ErrUnavailable
	}
	return committed, err
}
