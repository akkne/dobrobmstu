package integration_test

import (
	"bytes"
	"context"
	"io"
	"net"
	"sync/atomic"
	"time"
)

// This test client uses uncompressed MongoDB messages. Mark commit requests
// and suppress the reply only after the server has actually responded.
type lostCommitDialer struct {
	net.Dialer
	lost atomic.Int32
}

func (d *lostCommitDialer) DialContext(ctx context.Context, network, address string) (net.Conn, error) {
	conn, err := d.Dialer.DialContext(ctx, network, address)
	if err != nil {
		return nil, err
	}
	return &lostCommitConn{Conn: conn, dialer: d}, nil
}

type lostCommitConn struct {
	net.Conn
	dialer *lostCommitDialer
	commit atomic.Bool
}

func (c *lostCommitConn) Write(data []byte) (int, error) {
	if bytes.Contains(data, []byte("commitTransaction\x00")) {
		c.commit.Store(true)
	}
	return c.Conn.Write(data)
}

func (c *lostCommitConn) Read(data []byte) (int, error) {
	n, err := c.Conn.Read(data)
	if n > 0 && c.commit.Swap(false) {
		c.dialer.lost.Add(1)
		time.Sleep(100 * time.Millisecond)
		_ = c.Conn.Close()
		return 0, io.ErrUnexpectedEOF
	}
	return n, err
}
