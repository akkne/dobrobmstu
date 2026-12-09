using System.Text.Json;

namespace Scheduling.Application;

public sealed record CommandResult(int Status, string Json, bool IsError = false)
{
    public static JsonSerializerOptions Options { get; } = new(JsonSerializerDefaults.Web);
    public static CommandResult Ok(object value, int status = 200) => new(status, JsonSerializer.Serialize(value, Options));
}
