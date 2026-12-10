using AiContext.Library;

namespace AiContext.Events;

public static class Streams
{
    public static readonly IReadOnlyDictionary<string, string> Topics = new Dictionary<string, string>
    {
        ["academic-directory.events.v1"] = "academic_directory",
        ["scheduling.events.v1"] = "scheduling",
        ["planner.events.v1"] = "planner",
        [LibraryRecordRules.Topic] = LibraryCatalog.Source
    };

    public static bool Identifier(string? value) => value is { Length: > 0 and <= 128 }
        && value is not ("." or "..") && value.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.');
}
