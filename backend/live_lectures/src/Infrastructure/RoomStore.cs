using System.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace LiveLectures;

public sealed class RoomStore(IDbContextFactory<LectureDb> factory, TimeProvider clock)
{
    private readonly SemaphoreSlim writer = new(1, 1);

    internal async Task<T> WriteAsync<T>(Func<LectureDb, DateTimeOffset, CancellationToken, Task<T>> operation, CancellationToken ct)
    {
        await writer.WaitAsync(ct);
        try
        {
            for (int attempt = 1; ; attempt++)
            {
                await using var db = await factory.CreateDbContextAsync(ct);
                await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct);
                try
                {
                    // Match PostgreSQL timestamptz precision in the first response and every retry.
                    var now = clock.GetUtcNow();
                    var result = await operation(db, now.AddTicks(-(now.Ticks % 10)), ct);
                    await db.SaveChangesAsync(ct);
                    await transaction.CommitAsync(ct);
                    return result;
                }
                catch (Exception ex) when (attempt < 3 && ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure })
                {
                    // A concurrent committed transaction changed a row read by this operation.
                }
            }
        }
        finally { writer.Release(); }
    }

    internal static void Revoke(LectureDb db, LiveRoom room, RoomMember? member, string kind, DateTimeOffset now)
    {
        if (member is null) room.State = "ending";
        else
        {
            member.State = kind == "remove" ? "removing" : "left";
            if (kind == "remove") member.RemovedAt = now;
            member.ExpiresAt = now;
        }
        db.AccessChanges.Add(new AccessChange { RoomId = room.Id, Revision = ++room.AccessRevision, Kind = kind, TargetAdmissionId = member?.AdmissionId });
    }
}
