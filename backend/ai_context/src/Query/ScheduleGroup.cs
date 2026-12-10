namespace AiContext.Query;

public sealed record ScheduleGroup(string Id, string Name, bool FromDirectory)
{
    public static bool ValidName(string? value) => !string.IsNullOrWhiteSpace(value) && value.Length <= 128 && !value.Any(char.IsControl);
}
