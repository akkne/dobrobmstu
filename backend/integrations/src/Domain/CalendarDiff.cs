using System.Security.Cryptography;
using System.Text.Json;

namespace Integrations.Domain;

internal static class CalendarDiff
{
    internal static string? Hash(UnifiedCalendarEvent? calendarEvent)
    {
        if (calendarEvent is null)
        {
            return null;
        }

        var normalized = calendarEvent with
        {
            Time = Normalize(calendarEvent.Time),
            OriginalOccurrence = calendarEvent.OriginalOccurrence is null ? null : Normalize(calendarEvent.OriginalOccurrence),
            Recurrence = calendarEvent.Recurrence is { Count: > 0 } recurrence
                ? recurrence.Order(StringComparer.Ordinal).ToArray() : null
        };
        return Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(normalized)));
    }

    private static EventTimeSpec Normalize(EventTimeSpec value) => value with
    {
        StartDateTime = value.StartDateTime?.ToUniversalTime(),
        EndDateTime = value.EndDateTime?.ToUniversalTime()
    };

    internal static SyncDecision Decide(UnifiedCalendarEvent? common, UnifiedCalendarEvent? local,
        UnifiedCalendarEvent? external, SyncDirection direction, ConflictPolicy policy)
    {
        var baseHash = Hash(common);
        var localHash = Hash(local);
        var externalHash = Hash(external);
        if (localHash == externalHash)
        {
            return new(SyncAction.None);
        }

        var localChanged = localHash != baseHash;
        var externalChanged = externalHash != baseHash;
        if (localChanged && externalChanged && (local is null || external is null))
        {
            return new(SyncAction.Conflict, ConflictingFields: ["deletion"]);
        }

        return direction switch
        {
            SyncDirection.ImportOnly => new(SyncAction.Import),
            SyncDirection.ExportOnly when externalChanged => new(SyncAction.Conflict, ConflictingFields: ["external"]),
            SyncDirection.ExportOnly => new(SyncAction.Export),
            _ when !localChanged => new(SyncAction.Import),
            _ when !externalChanged => new(SyncAction.Export),
            _ when local is not null && external is not null => ResolveConcurrent(common, local, external, policy),
            _ => new(SyncAction.Conflict)
        };
    }

    private static SyncDecision ResolveConcurrent(UnifiedCalendarEvent? common, UnifiedCalendarEvent local,
        UnifiedCalendarEvent external, ConflictPolicy policy)
    {
        if (policy == ConflictPolicy.Manual)
        {
            return new(SyncAction.Conflict);
        }

        if (policy == ConflictPolicy.InternalWins)
        {
            return new(SyncAction.ExportWithBackup);
        }

        if (policy == ConflictPolicy.ExternalWinsWithBackup || common is null)
        {
            return new(SyncAction.ImportWithBackup);
        }

        if (policy == ConflictPolicy.ExternalWins)
        {
            return new(SyncAction.Import);
        }

        var conflicts = new List<string>();
        var title = Choose(common.Title, local.Title, external.Title, "title", conflicts);
        var description = Choose(common.Description, local.Description, external.Description, "description", conflicts);
        var location = Choose(common.Location, local.Location, external.Location, "location", conflicts);
        var status = Choose(common.Status, local.Status, external.Status, "status", conflicts);

        // The schedule, recurrence and occurrence identity are a single field for merge purposes.
        var commonTiming = TimingHash(common);
        var localTiming = TimingHash(local);
        var externalTiming = TimingHash(external);
        var timing = Choose(commonTiming, localTiming, externalTiming, "time", conflicts) == localTiming ? local : external;
        return conflicts.Count > 0
            ? new(SyncAction.ImportWithBackup, ConflictingFields: conflicts.ToArray())
            : new(SyncAction.Merge, timing with { Title = title, Description = description, Location = location, Status = status });
    }

    private static string? TimingHash(UnifiedCalendarEvent value) =>
        Hash(value with { Title = "", Description = null, Location = null, Status = EventStatus.Confirmed });

    private static T Choose<T>(T common, T local, T external, string field, List<string> conflicts)
    {
        var comparer = EqualityComparer<T>.Default;
        if (comparer.Equals(local, external) || comparer.Equals(external, common))
        {
            return local;
        }

        if (!comparer.Equals(local, common))
        {
            conflicts.Add(field);
        }

        return external;
    }
}
