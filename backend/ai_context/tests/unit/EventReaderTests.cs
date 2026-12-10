using System.Text;
using System.Text.Json;
using AiContext.Events;
using Xunit;

namespace AiContext.Tests;

public sealed class EventReaderTests
{
    [Theory]
    [InlineData("planner.events.v1", "task/a", "planner", 1, null)]
    [InlineData("planner.events.v1", "task/a", "scheduling", 1, "source")]
    [InlineData("planner.events.v1", "task/b", "planner", 1, "key")]
    [InlineData("planner.events.v1", "task/a", "planner", 2, "schema")]
    [InlineData("probe", "task/a", "planner", 1, "topic")]
    public void Read_ValidatesTransportAndMinimizesPrivateFields(string topic, string key, string source, int schema, string? error)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(new
        {
            eventId = Guid.NewGuid(),
            source,
            entityType = "task",
            entityId = "a",
            entityVersion = 2,
            type = "TaskUpdated",
            occurredAt = "2026-12-10T12:00:00Z",
            schemaVersion = schema,
            data = new { title = "personal", note = "secret", groupId = "group-a" }
        });
        Assert.Equal(error, EventReader.Read(new(topic, 0, 0, Encoding.UTF8.GetBytes(key), bytes), out var item));
        if (error == null) Assert.Equal("""{"groupId":"group-a"}""", item!.Facts);
    }
}
