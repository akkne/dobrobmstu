package rooms

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"strings"
	"time"
)

func (s *Service) sign(value string) string {
	hash := hmac.New(sha256.New, s.key)
	hash.Write([]byte(value))
	return base64.RawURLEncoding.EncodeToString(hash.Sum(nil))
}
func (s *Service) admission(room, user, id string) string {
	return s.sign("admission/" + room + "/" + user + "/" + id)
}
func (s *Service) invite(room, user string, version int64, until time.Time) string {
	return s.sign(fmt.Sprintf("invitation/%s/%s/%d/%d", room, user, version, until.Unix()))
}
func matches(a, b string) bool { return hmac.Equal([]byte(a), []byte(b)) }
func digest(token string) string {
	d := sha256.Sum256([]byte(token))
	return strings.ToUpper(hex.EncodeToString(d[:]))
}
