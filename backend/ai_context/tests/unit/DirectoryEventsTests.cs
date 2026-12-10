using System.Text.Json;
using AiContext.Events;
using AiContext.Query;
using AiContext.Search;
using Xunit;

namespace AiContext.Tests;

public sealed class DirectoryEventsTests
{
    [Fact]
    public void Room_DottedIdentifierAndOwnerFields_MatchIndexAndCurrentFacts()
    {
        var data = new { roomId = "room.204", building = "Main", number = "204", title = "invalid\0field", privateMemo = "sensitive" };
        var body = JsonSerializer.SerializeToUtf8Bytes(new
        {
            eventId = Guid.NewGuid(),
            type = "RoomUpdated",
            schemaVersion = 1,
            source = "academic_directory",
            entityType = "room",
            entityId = "room.204",
            entityVersion = 1,
            occurredAt = DateTimeOffset.UtcNow,
            data
        });
        Assert.Null(EventReader.Read(new("academic-directory.events.v1", 0, 0, "room/room.204"u8.ToArray(), body), out var item));
        using var facts = JsonDocument.Parse(item!.Facts);
        Assert.False(facts.RootElement.TryGetProperty("title", out _));
        Assert.False(facts.RootElement.TryGetProperty("privateMemo", out _));
        Assert.Contains("Main", SearchText.Terms("room", "room.204", facts.RootElement));
        var current = new CurrentFact("academic_directory", "room", "room.204", 1, SafeFacts.Current("academic_directory", JsonSerializer.SerializeToElement(data)));
        Assert.True(SafeFacts.Matches(current, "Main"));
        Assert.Equal("204", current.Data.GetProperty("number").GetString());
        Assert.False(Streams.Identifier(".."));
    }
}
