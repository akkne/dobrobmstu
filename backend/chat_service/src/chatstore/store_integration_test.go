package chatstore

import (
	"context"
	"errors"
	"fmt"
	"os"
	"slices"
	"sync"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/event"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

func testStore(t *testing.T) (*Store, context.Context) {
	t.Helper()
	return testStoreWithMonitor(t, nil)
}

func testStoreWithMonitor(t *testing.T, monitor *event.CommandMonitor) (*Store, context.Context) {
	t.Helper()
	uri := os.Getenv("CHAT_STORE_TEST_URI")
	if uri == "" {
		t.Skip("set CHAT_STORE_TEST_URI to run against a disposable MongoDB replica set")
	}
	client, err := mongo.Connect(options.Client().ApplyURI(uri).SetMonitor(monitor).SetServerSelectionTimeout(4 * time.Second))
	if err != nil {
		t.Fatal(err)
	}
	id, err := newUUID()
	if err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC)
	s := newStore(client, func() time.Time { return now }, fmt.Sprintf("chat_go_test_%x", id.Data))
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	t.Cleanup(func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		if err := s.db.Drop(cleanup); err != nil {
			t.Errorf("drop isolated database: %v", err)
		}
		if err := client.Disconnect(cleanup); err != nil {
			t.Errorf("disconnect: %v", err)
		}
		cancel()
	})
	if ready, err := s.Ready(ctx); err != nil || !ready {
		t.Fatalf("MongoDB replica set readiness = %t, %v", ready, err)
	}
	return s, ctx
}

func TestStoreReadsExistingBSONAndEnforcesFenceAfterRestart(t *testing.T) {
	s, ctx := testStore(t)
	const room = "11111111-2222-4333-8444-555555555555"
	const user = "ee112233-4455-4677-8899-aabbccddeeff"
	const legacyKey = "11111111-2222-4333-8444-000000000001"
	// The existing .NET store uses UUID subtype 4, lower camel case and UTC BSON dates.
	r, _ := uuidBinary(room)
	a, _ := uuidBinary(user)
	key, _ := uuidBinary(legacyKey)
	id, _ := newUUID()
	_, err := s.rooms.InsertOne(ctx, bson.M{"_id": r, "lastSeq": int64(1), "accessRevision": int64(0), "closed": false})
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.messages.InsertOne(ctx, bson.M{"_id": id, "roomId": r, "authorId": a, "clientMessageId": key, "authorDisplayName": "Former name", "seq": int64(1), "sentAt": s.now(), "text": "Earlier"})
	if err != nil {
		t.Fatal(err)
	}
	access := Access{RoomID: room, UserID: user, DisplayName: "Current name", ExpiresAt: s.now().Add(time.Hour)}
	legacy, created, err := s.Send(ctx, access, legacyKey, "Earlier")
	if err != nil || created || legacy.Seq != 1 || legacy.Author.DisplayName != "Former name" {
		t.Fatalf("existing message: %+v created=%v error=%v", legacy, created, err)
	}
	if _, _, err = s.Send(ctx, access, legacyKey, "Conflict"); !errors.Is(err, ErrMessageConflict) {
		t.Fatalf("conflicting retry: %v", err)
	}
	freshKey := "11111111-2222-4333-8444-000000000002"
	fresh, created, err := s.Send(ctx, access, freshKey, "Later")
	if err != nil || !created || fresh.Seq != 2 || fresh.Author.DisplayName != "Current name" {
		t.Fatalf("new message: %+v created=%v error=%v", fresh, created, err)
	}
	restored := newStore(s.client, s.now, s.db.Name())
	retry, created, err := restored.Send(ctx, access, freshKey, "Later")
	if err != nil || created || retry != fresh {
		t.Fatalf("retry after reopening store: %+v created=%v error=%v", retry, created, err)
	}
	if err = restored.Apply(ctx, room, 2, false); err != nil {
		t.Fatal(err)
	}
	if err = restored.Apply(ctx, room, 1, false); err != nil {
		t.Fatal(err)
	}
	third := "11111111-2222-4333-8444-000000000003"
	if _, _, err = restored.Send(ctx, access, third, "Revoked"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("old revision: %v", err)
	}
	access.Revision = 2
	expired := access
	expired.ExpiresAt = s.now()
	if _, _, err = restored.Send(ctx, expired, third, "Expired"); !errors.Is(err, ErrAdmissionExpired) {
		t.Fatalf("expired admission: %v", err)
	}
	last, created, err := restored.Send(ctx, access, third, "Current")
	if err != nil || !created || last.Seq != 3 {
		t.Fatalf("unexpected sequence gap: seq=%d, error=%v", last.Seq, err)
	}
	before := int64(3)
	history, err := restored.Page(ctx, room, &before, nil, 2)
	if err != nil || len(history.Items) != 2 || history.HasMore || history.Items[0] != legacy || history.Items[1] != fresh {
		t.Fatalf("backward page: %+v error=%v", history, err)
	}
	after := int64(1)
	history, err = restored.Page(ctx, room, nil, &after, 1)
	if err != nil || len(history.Items) != 1 || !history.HasMore || history.Items[0] != fresh {
		t.Fatalf("forward page: %+v error=%v", history, err)
	}
	for _, barrier := range []struct {
		revision int64
		closed   bool
	}{{3, true}, {3, true}, {2, false}, {4, false}} {
		if err = restored.Apply(ctx, room, barrier.revision, barrier.closed); err != nil {
			t.Fatal(err)
		}
	}
	access.Revision = 4
	if _, _, err = restored.Send(ctx, access, "11111111-2222-4333-8444-000000000004", "Closed"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("closed room reopened: %v", err)
	}
}

func TestStoreConcurrentDuplicateGetsSingleSequence(t *testing.T) {
	s, ctx := testStore(t)
	access := Access{RoomID: "11111111-2222-4333-8444-000000000000", UserID: "00112233-4455-4677-8899-aabbccddeeff", DisplayName: "Student", ExpiresAt: s.now().Add(time.Hour)}
	const key = "11111111-2222-4333-8444-000000000001"
	type result struct {
		m       Message
		created bool
		err     error
	}
	var group sync.WaitGroup
	results := make(chan result, 8)
	start := make(chan struct{})
	for i := 0; i < 8; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			<-start
			m, created, err := s.Send(ctx, access, key, "Same intention")
			results <- result{m, created, err}
		}()
	}
	close(start)
	group.Wait()
	close(results)
	createdCount := 0
	var ids []string
	for res := range results {
		if res.err != nil || res.m.Seq != 1 {
			t.Fatalf("concurrent send: %+v", res)
		}
		if res.created {
			createdCount++
		}
		ids = append(ids, res.m.ID)
	}
	slices.Sort(ids)
	if createdCount != 1 || len(slices.Compact(ids)) != 1 {
		t.Fatalf("%d creations, IDs %v", createdCount, ids)
	}
	p, err := s.Page(ctx, access.RoomID, nil, nil, 50)
	if err != nil || len(p.Items) != 1 || p.HasMore {
		t.Fatalf("history after race: %+v, %v", p, err)
	}
}

func TestStoreBarrierDuringSendRejectsStaleTransaction(t *testing.T) {
	started := make(chan struct{})
	release := make(chan struct{})
	var first sync.Once
	monitor := &event.CommandMonitor{Started: func(ctx context.Context, command *event.CommandStartedEvent) {
		if command.CommandName == "findAndModify" {
			first.Do(func() {
				close(started)
				select {
				case <-release:
				case <-ctx.Done():
				}
			})
		}
	}}
	s, ctx := testStoreWithMonitor(t, monitor)
	access := Access{RoomID: "6c36dc34-2590-4777-9491-e08b517388b7", UserID: "8ce54fc8-5de0-471f-97d9-84df81e23be9", DisplayName: "Student", ExpiresAt: s.now().Add(time.Hour)}
	const key = "3148c0cd-3b2b-47ea-bea4-e0f086385633"
	result := make(chan error, 1)
	go func() { _, _, err := s.Send(ctx, access, key, "Before removal"); result <- err }()
	select {
	case <-started:
	case err := <-result:
		t.Fatalf("send stopped before sequence update: %v", err)
	case <-ctx.Done():
		t.Fatal(ctx.Err())
	}
	err := s.Apply(ctx, access.RoomID, 1, false)
	close(release)
	if err != nil {
		t.Fatal(err)
	}
	if err = <-result; !errors.Is(err, ErrUnavailable) {
		t.Fatalf("stale send completed after barrier: %v", err)
	}
	history, err := s.Page(ctx, access.RoomID, nil, nil, 2)
	if err != nil || len(history.Items) != 0 {
		t.Fatalf("uncommitted write visible: %+v, %v", history, err)
	}
	access.Revision = 1
	m, created, err := s.Send(ctx, access, key, "After readmission")
	if err != nil || !created || m.Seq != 1 {
		t.Fatalf("fresh send: %+v created=%v error=%v", m, created, err)
	}
}
