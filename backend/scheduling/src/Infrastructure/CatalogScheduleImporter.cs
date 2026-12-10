using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scheduling.Domain;

namespace Scheduling.Infrastructure;

public sealed class CatalogScheduleImporter(SchedulingDb db, IConfiguration configuration, ILogger<CatalogScheduleImporter> logger)
{
    public async Task ImportIfConfiguredAsync(CancellationToken ct = default)
    {
        var groupsPath = configuration["ScheduleCatalog:GroupsFile"];
        var teachersPath = configuration["ScheduleCatalog:TeachersFile"];
        if (!File.Exists(groupsPath))
        {
            if (!string.IsNullOrWhiteSpace(groupsPath))
                logger.LogWarning("Schedule group source is missing. Keeping the last imported catalog.");
            return;
        }
        var groupsJson = await File.ReadAllTextAsync(groupsPath, ct);
        var teachersJson = File.Exists(teachersPath) ? await File.ReadAllTextAsync(teachersPath, ct) : null;
        var groups = JsonSerializer.Deserialize<GroupsFile>(groupsJson, JsonOptions) ?? throw new InvalidDataException("Invalid groups schedule JSON.");
        if (groups.Groups is null) throw new InvalidDataException("Schedule JSON must contain a groups array.");
        if (teachersJson is not null && JsonSerializer.Deserialize<TeachersFile>(teachersJson, JsonOptions)?.Teachers is null)
            throw new InvalidDataException("Teacher schedule JSON must contain a teachers array.");

        var imported = new List<CatalogScheduleEntry>();
        foreach (var group in groups.Groups)
            foreach (var item in group.Events ?? [])
            {
                if (string.IsNullOrWhiteSpace(group.Name) || string.IsNullOrWhiteSpace(item.Id) || string.IsNullOrWhiteSpace(item.Title) ||
                    !DateTimeOffset.TryParse(item.Start, out var starts) || !DateTimeOffset.TryParse(item.End, out var ends) || ends <= starts)
                    throw new InvalidDataException($"Invalid schedule event in group '{group.Name}'.");
                var groupUrlId = Guid.TryParse(group.Url?.Split('/').LastOrDefault(), out var parsed) ? parsed.ToString() : null;
                imported.Add(new CatalogScheduleEntry
                {
                    Id = Hash($"{group.Name}\n{item.Id}"),
                    SourceId = item.Id,
                    GroupName = group.Name,
                    GroupUrlId = groupUrlId,
                    Title = item.Title,
                    StartsAt = starts.ToUniversalTime(),
                    EndsAt = ends.ToUniversalTime(),
                    TimeZoneId = groups.TimeZone ?? "Europe/Moscow",
                    Recurrence = item.Recurrence,
                    Location = item.Location,
                    Description = item.Description,
                    Teachers = (item.Teachers ?? []).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.Ordinal).ToArray()
                });
                imported[^1].TeacherIds = imported[^1].Teachers.Select(TeacherId).ToArray();
            }
        if (imported.Count == 0) throw new InvalidDataException("The groups schedule contains no events.");

        var snapshots = new List<CatalogScheduleSnapshot>
        {
            new() { Id = "groups", Payload = groupsJson, ImportedAt = DateTimeOffset.UtcNow }
        };
        if (teachersJson is not null)
            snapshots.Add(new() { Id = "teachers", Payload = teachersJson, ImportedAt = DateTimeOffset.UtcNow });
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.CatalogScheduleEntries.ExecuteDeleteAsync(ct);
        await db.CatalogScheduleSnapshots.ExecuteDeleteAsync(ct);
        for (var index = 0; index < imported.Count; index += 1000)
        {
            db.CatalogScheduleEntries.AddRange(imported.Skip(index).Take(1000));
            await db.SaveChangesAsync(ct);
        }
        db.CatalogScheduleSnapshots.AddRange(snapshots);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        logger.LogInformation("Imported {EntryCount} schedule entries from local JSON files.", imported.Count);
    }

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant();
    private static string TeacherId(string name) => Hash(name.Trim().ToLowerInvariant());
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    private sealed class GroupsFile { public string? TimeZone { get; set; } public List<Group>? Groups { get; set; } }
    private sealed class Group { public string? Name { get; set; } public string? Url { get; set; } public List<Event>? Events { get; set; } }
    private sealed class Event
    {
        public string? Id { get; set; }
        public string? Title { get; set; }
        public string? Start { get; set; }
        public string? End { get; set; }
        public string? Recurrence { get; set; }
        public string? Location { get; set; }
        public string? Description { get; set; }
        public List<string>? Teachers { get; set; }
    }
    private sealed class TeachersFile { public List<Teacher>? Teachers { get; set; } }
    private sealed class Teacher { public string? Name { get; set; } public List<JsonElement>? Events { get; set; } }
}
