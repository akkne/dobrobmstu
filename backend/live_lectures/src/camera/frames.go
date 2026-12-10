package camera

import (
	"bytes"
	"context"
	"encoding/binary"
	"image/jpeg"
	"io"
	"time"

	"github.com/quic-go/webtransport-go"
)

const maxFrameBytes = 64 * 1024
const minFrameInterval = 75 * time.Millisecond

func (s *Service) publish(ctx context.Context, session *webtransport.Session, publisher *connection) {
	stream, err := session.AcceptUniStream(ctx)
	if err != nil {
		return
	}
	defer stream.CancelRead(0)
	stop := context.AfterFunc(ctx, func() { stream.CancelRead(0) })
	defer stop()

	var header [4]byte
	var last time.Time
	var discarded [maxFrameBytes]byte
	for publisher.active(ctx) {
		_ = stream.SetReadDeadline(time.Now().Add(6 * time.Second))
		if _, err := io.ReadFull(stream, header[:]); err != nil {
			return
		}
		size := binary.BigEndian.Uint32(header[:])
		if size == 0 || size > maxFrameBytes {
			return
		}
		if time.Since(last) < minFrameInterval {
			if _, err := io.ReadFull(stream, discarded[:size]); err != nil {
				return
			}
			continue
		}
		frame := make([]byte, size)
		if _, err := io.ReadFull(stream, frame); err != nil {
			return
		}
		config, err := jpeg.DecodeConfig(bytes.NewReader(frame))
		if err != nil || config.Width < 1 || config.Height < 1 || config.Width > 640 || config.Height > 360 {
			return
		}
		last = time.Now()
		s.mu.Lock()
		if room := s.rooms[publisher.access.RoomID]; room != nil && room.publisher == publisher && publisher.active(ctx) {
			room.broadcast(frame)
		}
		s.mu.Unlock()
	}
}

func (room *feed) broadcast(frame []byte) {
	for _, viewer := range room.viewers {
		// Keep only the newest frame for each listener. Slow viewers can skip
		// independently decodable frames without slowing down the publisher.
		select {
		case <-viewer.frames:
		default:
		}
		viewer.frames <- frame
	}
}

func subscribe(ctx context.Context, session *webtransport.Session, viewer *connection) {
	stream, err := session.OpenUniStreamSync(ctx)
	if err != nil {
		return
	}
	defer stream.CancelWrite(0)
	stop := context.AfterFunc(ctx, func() { stream.CancelWrite(0) })
	defer stop()
	var header [4]byte
	for {
		select {
		case <-ctx.Done():
			return
		case frame := <-viewer.frames:
			if !viewer.active(ctx) {
				return
			}
			_ = stream.SetWriteDeadline(time.Now().Add(2 * time.Second))
			binary.BigEndian.PutUint32(header[:], uint32(len(frame)))
			if _, err := stream.Write(header[:]); err != nil {
				return
			}
			if _, err := stream.Write(frame); err != nil {
				return
			}
		}
	}
}
