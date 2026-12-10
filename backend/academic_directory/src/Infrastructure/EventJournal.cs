using System.Text.Json;

namespace AcademicDirectory.Infrastructure;

public sealed class EventJournal(DirectoryDb db, TimeProvider time)
{
    internal const string GradeNotification = "grade-notification";

    public void GradeNotice(string gradeId, long version, Guid recipient)
    {
        var eventId = Guid.NewGuid();
        var now = time.GetUtcNow();
        var envelope = JsonSerializer.Serialize(new
        {
            eventId,
            recipientId = recipient,
            type = "grades",
            text = "В ведомости изменилась оценка. Подробности доступны в личном кабинете.",
            sourceRef = "directory:grade",
            expiresAt = now.AddDays(1)
        }, JsonSerializerOptions.Web);
        db.Outbox.Add(new(eventId, GradeNotification, gradeId, version, envelope, now, null));
    }

    public async Task<long> VersionAsync(string entityType, string entityId, CancellationToken ct) =>
        await db.Outbox.Where(x => x.EntityType == entityType && x.EntityId == entityId)
            .Select(x => (long?)x.EntityVersion).MaxAsync(ct) ?? 0;

    public async Task AppendAsync(string type, string entityType, string entityId, object data, CancellationToken ct)
    {
        var entityVersion = 1 + await VersionAsync(entityType, entityId, ct);
        var eventId = Guid.NewGuid();
        var occurredAt = time.GetUtcNow();
        var envelope = JsonSerializer.Serialize(new
        {
            eventId,
            type,
            schemaVersion = 1,
            source = "academic_directory",
            entityType,
            entityId,
            entityVersion,
            occurredAt,
            data
        }, JsonSerializerOptions.Web);
        db.Outbox.Add(new(eventId, entityType, entityId, entityVersion, envelope, occurredAt, null));
    }
}
