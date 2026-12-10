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
        if (string.IsNullOrWhiteSpace(groupsPath) && string.IsNullOrWhiteSpace(teachersPath)) return;
        if (string.IsNullOrWhiteSpace(groupsPath) || string.IsNullOrWhiteSpace(teachersPath))
            throw new InvalidOperationException("Configure both ScheduleCatalog__GroupsFile and ScheduleCatalog__TeachersFile.");
        var groupsJson = await File.ReadAllTextAsync(groupsPath, ct);
        var teachersJson = await File.ReadAllTextAsync(teachersPath, ct);
        var groups = JsonSerializer.Deserialize<GroupsFile>(groupsJson, JsonOptions) ?? throw new InvalidDataException("Invalid groups schedule JSON.");
        var teachers = JsonSerializer.Deserialize<TeachersFile>(teachersJson, JsonOptions) ?? throw new InvalidDataException("Invalid teachers schedule JSON.");
        if (groups.Groups is null || teachers.Teachers is null) throw new InvalidDataException("Schedule JSON must contain groups and teachers arrays.");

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
                Id = Hash($"{group.Name}\n{item.Id}"), SourceId = item.Id, GroupName = group.Name,
                GroupUrlId = groupUrlId, Title = item.Title, StartsAt = starts.ToUniversalTime(), EndsAt = ends.ToUniversalTime(),
                TimeZoneId = groups.TimeZone ?? "Europe/Moscow",
                Recurrence = item.Recurrence, Location = item.Location, Description = item.Description,
                Teachers = (item.Teachers ?? []).Where(x => !string.IsNullOrWhiteSpace(x)).Distinct(StringComparer.Ordinal).ToArray()
            });
            imported[^1].TeacherIds = imported[^1].Teachers.Select(TeacherId).ToArray();
        }
        if (imported.Count == 0) throw new InvalidDataException("The groups schedule contains no events.");

        var snapshots = new[]
        {
            new CatalogScheduleSnapshot { Id = "groups", Payload = groupsJson, ImportedAt = DateTimeOffset.UtcNow },
            new CatalogScheduleSnapshot { Id = "teachers", Payload = teachersJson, ImportedAt = DateTimeOffset.UtcNow }
        };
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
        logger.LogInformation("Imported {EntryCount} schedule entries and {TeacherCount} teacher records from local JSON files.", imported.Count, teachers.Teachers.Count);
    }

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value))).ToLowerInvariant();
    private static string TeacherId(string name) => Hash(name.Trim().ToLowerInvariant());
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    private sealed class GroupsFile { public string? TimeZone { get; set; } public List<Group>? Groups { get; set; } }
    private sealed class Group { public string? Name { get; set; } public string? Url { get; set; } public List<Event>? Events { get; set; } }
    private sealed class Event
    {
        public string? Id { get; set; } public string? Title { get; set; } public string? Start { get; set; }
        public string? End { get; set; } public string? Recurrence { get; set; } public string? Location { get; set; }
        public string? Description { get; set; } public List<string>? Teachers { get; set; }
    }
    private sealed class TeachersFile { public List<Teacher>? Teachers { get; set; } }
    private sealed class Teacher { public string? Name { get; set; } public List<JsonElement>? Events { get; set; } }
}
