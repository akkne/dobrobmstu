package rooms

import (
	"context"
	"embed"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/*.sql
var migrations embed.FS

func parseConnection(raw string) (*pgxpool.Config, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, errors.New("empty connection")
	}
	if strings.HasPrefix(raw, "postgres://") || strings.HasPrefix(raw, "postgresql://") || !strings.Contains(raw, ";") {
		return pgxpool.ParseConfig(raw)
	}
	names := map[string]string{"host": "host", "server": "host", "port": "port", "database": "dbname", "initial catalog": "dbname", "username": "user", "user id": "user", "password": "password", "ssl mode": "sslmode", "timeout": "connect_timeout", "application name": "application_name", "maximum pool size": "pool_max_conns", "minimum pool size": "pool_min_conns"}
	var dsn []string
	for raw != "" {
		raw = strings.TrimLeft(raw, " ;\t\n")
		if raw == "" {
			break
		}
		key, remaining, ok := strings.Cut(raw, "=")
		if !ok {
			return nil, errors.New("invalid connection")
		}
		key = strings.ToLower(strings.TrimSpace(key))
		remaining = strings.TrimLeft(remaining, " \t")
		var value string
		if remaining != "" && (remaining[0] == '\'' || remaining[0] == '"') {
			quote := remaining[0]
			var out strings.Builder
			closed := false
			for i := 1; i < len(remaining); i++ {
				if remaining[i] != quote {
					out.WriteByte(remaining[i])
					continue
				}
				if i+1 < len(remaining) && remaining[i+1] == quote {
					out.WriteByte(quote)
					i++
					continue
				}
				raw = strings.TrimLeft(remaining[i+1:], " \t")
				closed = true
				break
			}
			if !closed || (raw != "" && raw[0] != ';') {
				return nil, errors.New("invalid quoted connection setting")
			}
			value = out.String()
		} else {
			value, raw, _ = strings.Cut(remaining, ";")
			value = strings.TrimSpace(value)
		}
		if key == "pooling" {
			continue
		} // pgx pools connections for concurrent handlers and the leader.
		name, ok := names[key]
		if !ok {
			return nil, errors.New("unsupported connection setting")
		}
		if name == "sslmode" {
			value = strings.ToLower(value)
		}
		value = strings.NewReplacer(`\`, `\\`, "'", `\'`).Replace(value)
		dsn = append(dsn, name+"='"+value+"'")
	}
	return pgxpool.ParseConfig(strings.Join(dsn, " "))
}

func (s *Service) migrate(ctx context.Context) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		// Serialize even the creation of the history table on a fresh database.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(741290318194031)`); err != nil {
			return err
		}
		history, err := migrations.ReadFile("migrations/history.sql")
		if err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, string(history)); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `LOCK TABLE "__EFMigrationsHistory" IN ACCESS EXCLUSIVE MODE`); err != nil {
			return err
		}
		files, err := migrations.ReadDir("migrations")
		if err != nil {
			return err
		}
		for _, file := range files {
			if file.Name() == "history.sql" {
				continue
			}
			id := strings.TrimSuffix(file.Name(), ".sql")
			var applied bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM "__EFMigrationsHistory" WHERE "MigrationId"=$1)`, id).Scan(&applied); err != nil {
				return err
			}
			if !applied {
				script, err := migrations.ReadFile("migrations/" + file.Name())
				if err != nil {
					return err
				}
				if _, err = tx.Exec(ctx, string(script)); err != nil {
					return err
				}
			}
		}
		return nil
	})
}
