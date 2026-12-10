using System.Data;
using AiContext.Application;
using Npgsql;

namespace AiContext.Infrastructure;

internal sealed class ProjectionReader(NpgsqlDataSource data, TimeProvider time, TimeZoneInfo zone, TimeSpan freshness)
{
    internal async Task AuthorizeAsync(Guid user, string group, CancellationToken ct)
    {
        await using var connection = await data.OpenConnectionAsync(ct);
        await using var transaction = await BeginAsync(connection, ct);
        await RequireAccessAsync(transaction, user, group, time.GetUtcNow(), ct);
    }

    internal async Task<Result> ReadAsync(Guid user, string group, Intent intent, DateOnly? day, CancellationToken ct)
    {
        await using var connection = await data.OpenConnectionAsync(ct);
        await using var transaction = await BeginAsync(connection, ct);
        var now = time.GetUtcNow();
        await RequireAccessAsync(transaction, user, group, now, ct);
        var coverage = await StateAsync(transaction, "lessons", group, now, ct);
        if (coverage.Start is not { } coverageStart || coverage.End is not { } coverageEnd)
            throw new ContextError("data_not_synchronized");

        var start = now;
        var end = coverageEnd;
        if (day is { } date)
        {
            if (date == DateOnly.MaxValue || date == DateOnly.MinValue)
                throw new ContextError("data_outside_coverage");
            start = LocalStart(date);
            end = LocalStart(date.AddDays(1));
        }
        if (start < coverageStart || start >= coverageEnd || end > coverageEnd)
            throw new ContextError("data_outside_coverage");

        var lessons = new List<Lesson>();
        const string sql = """
            SELECT id, group_id, title, starts_at, ends_at, room, teacher_id
            FROM lessons
            WHERE group_id = $1 AND status = 'scheduled' AND starts_at >= $2 AND starts_at < $3
            ORDER BY starts_at, id
            LIMIT $4
            """;
        await using (var command = Command(transaction, sql, group, start, end, intent == Intent.ScheduleOnDate ? 101 : 1))
        await using (var reader = await command.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
                lessons.Add(new(reader.GetString(0), reader.GetString(1), reader.GetString(2),
                    reader.GetFieldValue<DateTimeOffset>(3), reader.GetFieldValue<DateTimeOffset>(4),
                    reader.IsDBNull(5) ? null : reader.GetString(5), reader.IsDBNull(6) ? null : reader.GetString(6)));
        }
        if (lessons.Count > 100)
            throw new ContextError("too_many_results");

        var teachers = new List<Teacher>();
        if (intent == Intent.NextLessonTeacher && lessons.FirstOrDefault()?.TeacherId is { Length: > 0 } teacherId)
        {
            await StateAsync(transaction, "teachers", group, now, ct);
            await using var command = Command(transaction, "SELECT id, display_name FROM teachers WHERE id = $1", teacherId);
            await using var reader = await command.ExecuteReaderAsync(ct);
            if (!await reader.ReadAsync(ct))
                throw new ContextError("data_not_synchronized");
            teachers.Add(new(reader.GetString(0), reader.GetString(1)));
        }

        var sources = lessons.Select(x => new Source("lesson", x.Id))
            .Concat(teachers.Select(x => new Source("teacher", x.Id))).ToArray();
        return new(new(lessons, teachers), sources, new(end));
    }

    internal async Task ReadyAsync(CancellationToken ct)
    {
        await using var connection = await data.OpenConnectionAsync(ct);
        await using var transaction = await BeginAsync(connection, ct);
        foreach (var sql in new[] {
            "SELECT synced_at, coverage_start, coverage_end FROM projection_states LIMIT 0",
            "SELECT user_id, group_id FROM group_grants LIMIT 0",
            "SELECT id, group_id, title, starts_at, ends_at, room, teacher_id, status FROM lessons LIMIT 0",
            "SELECT id, display_name FROM teachers LIMIT 0" })
        {
            await using var command = Command(transaction, sql);
            await command.ExecuteNonQueryAsync(ct);
        }
    }

    private DateTimeOffset LocalStart(DateOnly date)
    {
        var local = date.ToDateTime(TimeOnly.MinValue);
        return new DateTimeOffset(local, zone.GetUtcOffset(local)).ToUniversalTime();
    }

    private async Task RequireAccessAsync(NpgsqlTransaction transaction, Guid user, string group, DateTimeOffset now, CancellationToken ct)
    {
        await StateAsync(transaction, "access", user.ToString("D"), now, ct);
        await using var command = Command(transaction,
            "SELECT 1 FROM group_grants WHERE user_id = $1 AND group_id = $2", user, group);
        if (await command.ExecuteScalarAsync(ct) is null)
            throw new ContextError("not_found", 404);
    }

    private async Task<(DateTimeOffset? Start, DateTimeOffset? End)> StateAsync(
        NpgsqlTransaction transaction, string source, string scope, DateTimeOffset now, CancellationToken ct)
    {
        await using var command = Command(transaction,
            "SELECT synced_at, coverage_start, coverage_end FROM projection_states WHERE source = $1 AND scope = $2", source, scope);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
            throw new ContextError("data_not_synchronized");
        var synced = reader.GetFieldValue<DateTimeOffset>(0);
        if (synced > now || now - synced > freshness)
            throw new ContextError("data_stale");
        return (reader.IsDBNull(1) ? null : reader.GetFieldValue<DateTimeOffset>(1),
            reader.IsDBNull(2) ? null : reader.GetFieldValue<DateTimeOffset>(2));
    }

    private static async Task<NpgsqlTransaction> BeginAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        var transaction = await connection.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);
        try
        {
            await using var command = Command(transaction, "SET TRANSACTION READ ONLY");
            await command.ExecuteNonQueryAsync(ct);
            return transaction;
        }
        catch
        {
            await transaction.DisposeAsync();
            throw;
        }
    }

    private static NpgsqlCommand Command(NpgsqlTransaction transaction, string sql, params object[] parameters)
    {
        var command = new NpgsqlCommand(sql, transaction.Connection, transaction);
        foreach (var parameter in parameters)
            command.Parameters.Add(new() { Value = parameter });
        return command;
    }
}
