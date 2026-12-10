package rooms

import "time"

func (o operation) overview() (Result, error) {
	if o.c.Profile.Role != "admin" {
		return Result{}, fail(403, "forbidden")
	}
	days := o.c.Days
	if days == 0 {
		days = 1
	}
	if days != 1 && days != 7 && days != 30 {
		return Result{}, fail(400, "invalid_input")
	}
	from := o.now.Add(-time.Duration(days) * 24 * time.Hour)
	previous := from.Add(-time.Duration(days) * 24 * time.Hour)
	var active, started, previousStarted int
	err := o.tx.QueryRow(o.ctx, `SELECT
		count(*) FILTER (WHERE "State"='live' AND "HostDeadlineAt">$1),
		count(*) FILTER (WHERE "StartedAt">=$2 AND "StartedAt"<$1),
		count(*) FILTER (WHERE "StartedAt">=$3 AND "StartedAt"<$2)
		FROM "LiveRooms"`, o.now, from, previous).Scan(&active, &started, &previousStarted)
	if err != nil {
		return Result{}, err
	}
	return ok(object{"updatedAt": o.now, "active": active, "started": started, "previousStarted": previousStarted}), nil
}
