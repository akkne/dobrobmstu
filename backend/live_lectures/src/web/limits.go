package web

import (
	"sync"
	"time"
)

type bucket struct {
	tokens int
	epoch  time.Time
}
type limiter struct {
	mu          sync.Mutex
	users       map[string]bucket
	now         func() time.Time
	nextCleanup time.Time
}

func (l *limiter) allow(id string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := l.now()
	if !now.Before(l.nextCleanup) {
		for key, entry := range l.users {
			if now.Sub(entry.epoch) >= time.Minute {
				delete(l.users, key)
			}
		}
		l.nextCleanup = now.Add(time.Minute)
	}
	b, ok := l.users[id]
	if !ok {
		b = bucket{60, now}
	}
	periods := int(now.Sub(b.epoch) / time.Second)
	if periods > 0 {
		b.tokens = min(60, b.tokens+3*periods)
		b.epoch = b.epoch.Add(time.Duration(periods) * time.Second)
	}
	allowed := b.tokens > 0
	if allowed {
		b.tokens--
	}
	l.users[id] = b
	return allowed
}
