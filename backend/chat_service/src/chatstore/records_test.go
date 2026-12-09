package chatstore

import (
	"encoding/hex"
	"testing"

	"go.mongodb.org/mongo-driver/v2/bson"
)

func TestUUIDUsesStandardBSONBytes(t *testing.T) {
	const canonical = "00112233-4455-6677-8899-aabbccddeeff"
	value, err := uuidBinary(canonical)
	if err != nil {
		t.Fatal(err)
	}
	if value.Subtype != 4 || hex.EncodeToString(value.Data) != "00112233445566778899aabbccddeeff" {
		t.Errorf("UUID encoded as %v", value)
	}
	decoded, err := uuidText(value)
	if err != nil || decoded != canonical {
		t.Fatalf("roundtrip = %q, %v", decoded, err)
	}
	for _, bad := range []bson.Binary{{Subtype: 3, Data: value.Data}, {Subtype: 4, Data: []byte{1, 2}}} {
		if _, err := uuidText(bad); err == nil {
			t.Error("accepted a nonstandard BSON UUID")
		}
	}
}
