package chatstore

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
)

type Access struct {
	RoomID      string    `json:"roomId"`
	UserID      string    `json:"userId"`
	DisplayName string    `json:"displayName"`
	AdmissionID string    `json:"admissionId"`
	Revision    int64     `json:"revision"`
	ExpiresAt   time.Time `json:"expiresAt"`
}

type Author struct {
	UserID      string `json:"userId"`
	DisplayName string `json:"displayName"`
}

type Message struct {
	ID              string    `json:"id"`
	RoomID          string    `json:"roomId"`
	Seq             int64     `json:"seq"`
	Author          Author    `json:"author"`
	ClientMessageID string    `json:"clientMessageId"`
	Text            string    `json:"text"`
	SentAt          time.Time `json:"sentAt"`
}

type Page struct {
	Items   []Message `json:"items"`
	HasMore bool      `json:"hasMore"`
}

// These names and UUID subtype are shared with previously committed chat documents.
type messageDocument struct {
	ID                bson.Binary `bson:"_id"`
	RoomID            bson.Binary `bson:"roomId"`
	Seq               int64       `bson:"seq"`
	AuthorID          bson.Binary `bson:"authorId"`
	AuthorDisplayName string      `bson:"authorDisplayName"`
	ClientMessageID   bson.Binary `bson:"clientMessageId"`
	Text              string      `bson:"text"`
	SentAt            time.Time   `bson:"sentAt"`
}

func uuidBinary(value string) (bson.Binary, error) {
	if len(value) != 36 || value[8] != '-' || value[13] != '-' || value[18] != '-' || value[23] != '-' {
		return bson.Binary{}, errors.New("invalid UUID")
	}
	data, err := hex.DecodeString(strings.ReplaceAll(value, "-", ""))
	if err != nil || len(data) != 16 {
		return bson.Binary{}, errors.New("invalid UUID")
	}
	return bson.Binary{Subtype: 4, Data: data}, nil
}

func uuidText(value bson.Binary) (string, error) {
	data := value.Data
	if value.Subtype != 4 || len(data) != 16 {
		return "", errors.New("invalid BSON UUID")
	}
	return fmt.Sprintf("%x-%x-%x-%x-%x", data[0:4], data[4:6], data[6:8], data[8:10], data[10:]), nil
}

func newUUID() (bson.Binary, error) {
	data := make([]byte, 16)
	if _, err := rand.Read(data); err != nil {
		return bson.Binary{}, err
	}
	data[6] = (data[6] & 0x0f) | 0x40
	data[8] = (data[8] & 0x3f) | 0x80
	return bson.Binary{Subtype: 4, Data: data}, nil
}

func (d messageDocument) message() (Message, error) {
	id, err := uuidText(d.ID)
	if err != nil {
		return Message{}, err
	}
	room, err := uuidText(d.RoomID)
	if err != nil {
		return Message{}, err
	}
	author, err := uuidText(d.AuthorID)
	if err != nil {
		return Message{}, err
	}
	key, err := uuidText(d.ClientMessageID)
	if err != nil {
		return Message{}, err
	}
	return Message{ID: id, RoomID: room, Seq: d.Seq, ClientMessageID: key, Author: Author{UserID: author, DisplayName: d.AuthorDisplayName}, Text: d.Text, SentAt: d.SentAt.UTC()}, nil
}
