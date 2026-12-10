package contracts

import (
	"context"
	"time"
)

type Profile struct {
	ID          string `json:"id"`
	DisplayName string `json:"displayName"`
	Role        string `json:"role"`
}

type Access struct {
	RoomID      string    `json:"roomId"`
	UserID      string    `json:"userId"`
	DisplayName string    `json:"displayName"`
	AdmissionID string    `json:"admissionId"`
	IsHost      bool      `json:"isHost"`
	Revision    int64     `json:"revision"`
	ExpiresAt   time.Time `json:"expiresAt"`
}

type Error struct {
	Status int
	Code   string
}

func (e *Error) Error() string { return e.Code }

type MediaControl interface {
	Close(context.Context, string, *string) error
	Recover(context.Context) error
	ConnectedAdmissions(context.Context, string) (map[string]bool, error)
}

type ChatBarrier interface {
	Apply(context.Context, string, int64, bool) error
}
