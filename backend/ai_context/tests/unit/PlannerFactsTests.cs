using System.Text.Json;
using AiContext.Events;
using AiContext.Query;
using Xunit;

namespace AiContext.Tests;

public sealed class PlannerFactsTests
{
    [Theory]
    [InlineData("date", "date", "2030-12-11")]
    [InlineData("dateTime", "at", "2030-12-11T09:00:00+04:00")]
    public void Read_DeadlineAndTarget_AreMinimizedForHistoryAndCurrent(string kind, string key, string when)
    {
        var data = new
        {
            due = new Dictionary<string, string> { ["kind"] = kind, [key] = when, ["timeZone"] = "Europe/Samara", ["draft"] = "private" },
            target = new { kind = "personalTask", id = Guid.NewGuid(), draft = "private" },
            note = "private"
        };
        var body = JsonSerializer.SerializeToUtf8Bytes(new
        {
            eventId = Guid.NewGuid(),
            type = "AssignmentDeadlineChanged",
            schemaVersion = 1,
            source = "planner",
            entityType = "groupAssignment",
            entityId = "abc",
            entityVersion = 1,
            occurredAt = DateTimeOffset.UtcNow,
            data
        });
        Assert.Null(EventReader.Read(new("planner.events.v1", 0, 0, "groupAssignment/abc"u8.ToArray(), body), out var item));
        using var facts = JsonDocument.Parse(item!.Facts);
        foreach (var fact in new[] { facts.RootElement, SafeFacts.Current("planner", JsonSerializer.SerializeToElement(data)) })
        {
            Assert.Equal(when, fact.GetProperty("due").GetProperty(key).GetString());
            Assert.Equal("Europe/Samara", fact.GetProperty("due").GetProperty("timeZone").GetString());
            Assert.True(fact.GetProperty("target").GetProperty("id").TryGetGuid(out _));
            Assert.DoesNotContain("private", fact.GetRawText());
        }
    }
}
