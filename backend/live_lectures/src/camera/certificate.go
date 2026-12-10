package camera

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"math/big"
	"net"
	"sync"
	"time"
)

// The authenticated HTTPS ticket supplies a pin for this short-lived certificate.
// Rotate before expiration so new sessions can establish throughout a long uptime.
type certificates struct {
	mu   sync.Mutex
	host string
	cert *tls.Certificate
	pin  string
}

func (c *certificates) current() (*tls.Certificate, string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := time.Now()
	if c.cert != nil && c.cert.Leaf.NotAfter.After(now.Add(time.Hour)) {
		return c.cert, c.pin, nil
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, "", err
	}
	leaf := &x509.Certificate{
		SerialNumber: big.NewInt(now.UnixNano()),
		NotBefore:    now.Add(-time.Hour),
		NotAfter:     now.Add(7 * 24 * time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
	}
	if ip := net.ParseIP(c.host); ip != nil {
		leaf.IPAddresses = []net.IP{ip}
	} else {
		leaf.DNSNames = []string{c.host}
	}
	der, err := x509.CreateCertificate(rand.Reader, leaf, leaf, &key.PublicKey, key)
	if err != nil {
		return nil, "", err
	}
	digest := sha256.Sum256(der)
	c.cert = &tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key, Leaf: leaf}
	c.pin = base64.StdEncoding.EncodeToString(digest[:])
	return c.cert, c.pin, nil
}
