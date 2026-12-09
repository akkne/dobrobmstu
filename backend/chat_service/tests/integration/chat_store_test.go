package integration_test

import (
	"burmalstu/chat-service/src/chatstore"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/event"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type storeFixture struct {
	*chatstore.Store
	client          *mongo.Client
	rooms, messages *mongo.Collection
	roomID          string
	now             func() time.Time
}

func fixtureUUID(t *testing.T) (string, bson.Binary) {
	t.Helper()
	data := make([]byte, 16)
	if _, err := rand.Read(data); err != nil {
		t.Fatal(err)
	}
	data[6] = data[6]&0x0f | 0x40
	data[8] = data[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", data[:4], data[4:6], data[6:8], data[8:10], data[10:]), bson.Binary{Subtype: 4, Data: data}
}

func standardBinary(t *testing.T, id string) bson.Binary {
	t.Helper()
	data, err := hex.DecodeString(strings.ReplaceAll(id, "-", ""))
	if err != nil {
		t.Fatal(err)
	}
	return bson.Binary{Subtype: 4, Data: data}
}

func testStore(t *testing.T) (*storeFixture, context.Context) {
	t.Helper()
	return testStoreWithOptions(t, options.Client())
}

func testStoreWithOptions(t *testing.T, opts *options.ClientOptions) (*storeFixture, context.Context) {
	t.Helper()
	uri := os.Getenv("CHAT_STORE_TEST_URI")
	if uri == "" {
		t.Skip("set CHAT_STORE_TEST_URI to run against a disposable MongoDB replica set")
	}
	roomID, roomBinary := fixtureUUID(t)
	client, err := mongo.Connect(opts.ApplyURI(uri).SetAppName("store-test-" + roomID).SetTimeout(3 * time.Second).SetServerSelectionTimeout(4 * time.Second))
	if err != nil {
		t.Fatal(err)
	}
	now := func() time.Time { return time.Date(2026, 12, 9, 12, 0, 0, 0, time.UTC) }
	db := client.Database("live_lecture_chat")
	s := &storeFixture{Store: chatstore.New(client, now), client: client, rooms: db.Collection("chatRooms"), messages: db.Collection("messages"), roomID: roomID, now: now}
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	t.Cleanup(func() {
		cleanup, stop := context.WithTimeout(context.Background(), 5*time.Second)
		defer stop()
		if _, err := s.messages.DeleteMany(cleanup, bson.M{"roomId": roomBinary}); err != nil {
			t.Errorf("remove fixture messages: %v", err)
		}
		if _, err := s.rooms.DeleteOne(cleanup, bson.M{"_id": roomBinary}); err != nil {
			t.Errorf("remove fixture room: %v", err)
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
	room := s.roomID
	const user = "ee112233-4455-4677-8899-aabbccddeeff"
	const legacyKey = "11111111-2222-4333-8444-000000000001"
	// The existing .NET store uses UUID subtype 4, lower camel case and UTC BSON dates.
	r := standardBinary(t, room)
	a := standardBinary(t, user)
	key := standardBinary(t, legacyKey)
	_, id := fixtureUUID(t)
	_, err := s.rooms.InsertOne(ctx, bson.M{"_id": r, "lastSeq": int64(1), "accessRevision": int64(0), "closed": false})
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.messages.InsertOne(ctx, bson.M{"_id": id, "roomId": r, "authorId": a, "clientMessageId": key, "authorDisplayName": "Former name", "seq": int64(1), "sentAt": s.now(), "text": "Earlier"})
	if err != nil {
		t.Fatal(err)
	}
	access := chatstore.Access{RoomID: room, UserID: user, DisplayName: "Current name", ExpiresAt: s.now().Add(time.Hour)}
	legacy, created, err := s.Send(ctx, access, legacyKey, "Earlier")
	if err != nil || created || legacy.Seq != 1 || legacy.Author.DisplayName != "Former name" {
		t.Fatalf("existing message: %+v created=%v error=%v", legacy, created, err)
	}
	if _, _, err = s.Send(ctx, access, legacyKey, "Conflict"); !errors.Is(err, chatstore.ErrMessageConflict) {
		t.Fatalf("conflicting retry: %v", err)
	}
	freshKey := "11111111-2222-4333-8444-000000000002"
	fresh, created, err := s.Send(ctx, access, freshKey, "Later")
	if err != nil || !created || fresh.Seq != 2 || fresh.Author.DisplayName != "Current name" {
		t.Fatalf("new message: %+v created=%v error=%v", fresh, created, err)
	}
	restored := chatstore.New(s.client, s.now)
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
	if _, _, err = restored.Send(ctx, access, third, "Revoked"); !errors.Is(err, chatstore.ErrUnavailable) {
		t.Fatalf("old revision: %v", err)
	}
	access.Revision = 2
	expired := access
	expired.ExpiresAt = s.now()
	if _, _, err = restored.Send(ctx, expired, third, "Expired"); !errors.Is(err, chatstore.ErrAdmissionExpired) {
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
	if _, _, err = restored.Send(ctx, access, "11111111-2222-4333-8444-000000000004", "Closed"); !errors.Is(err, chatstore.ErrUnavailable) {
		t.Fatalf("closed room reopened: %v", err)
	}
}

func TestStoreConcurrentDuplicateGetsSingleSequence(t *testing.T) {
	s, ctx := testStore(t)
	access := chatstore.Access{RoomID: s.roomID, UserID: "00112233-4455-4677-8899-aabbccddeeff", DisplayName: "Student", ExpiresAt: s.now().Add(time.Hour)}
	const key = "11111111-2222-4333-8444-000000000001"
	type result struct {
		m       chatstore.Message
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
	s, ctx := testStoreWithOptions(t, options.Client().SetMonitor(monitor))
	access := chatstore.Access{RoomID: s.roomID, UserID: "8ce54fc8-5de0-471f-97d9-84df81e23be9", DisplayName: "Student", ExpiresAt: s.now().Add(time.Hour)}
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
	if err = <-result; !errors.Is(err, chatstore.ErrUnavailable) {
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

func TestStoreRejectsNonstandardUUIDInHistory(t *testing.T) {
	s, ctx := testStore(t)
	_, id := fixtureUUID(t)
	id.Subtype = 3
	r := standardBinary(t, s.roomID)
	_, err := s.messages.InsertOne(ctx, bson.M{"_id": id, "roomId": r, "seq": int64(1), "authorId": r, "clientMessageId": r, "sentAt": s.now(), "text": "Corrupt legacy UUID", "authorDisplayName": "Lecturer"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.Page(ctx, s.roomID, nil, nil, 10); err == nil {
		t.Fatal("accepted nonstandard UUID subtype")
	}
}

// Lose only replies on this client's own commit connections after MongoDB responds.
func TestStoreReconcilesUnacknowledgedCommitByKey(t *testing.T) {
	dialer := new(lostCommitDialer)
	s, ctx := testStoreWithOptions(t, options.Client().SetDialer(dialer))
	access := chatstore.Access{RoomID: s.roomID, UserID: "00112233-4455-4677-8899-aabbccddeeff", DisplayName: "Student", ExpiresAt: s.now().Add(time.Hour)}
	const key = "03228eac-f067-4146-90e6-d5e17de2ea26"
	start := time.Now()
	msg, created, err := s.Send(ctx, access, key, "One durable message")
	if err != nil || created || dialer.lost.Load() == 0 || msg.Seq != 1 || msg.ClientMessageID != key {
		t.Fatalf("majority lookup after unknown commit: %+v created=%v error=%v", msg, created, err)
	}
	if elapsed := time.Since(start); elapsed > 8*time.Second {
		t.Fatalf("write exceeded the HTTP budget: %s", elapsed)
	}
	page, err := s.Page(ctx, s.roomID, nil, nil, 10)
	if err != nil || len(page.Items) != 1 || page.Items[0] != msg {
		t.Fatalf("confirmed history: %+v %v", page, err)
	}
}
