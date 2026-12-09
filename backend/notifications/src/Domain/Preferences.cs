using System.Text.Json.Serialization;

namespace Notifications.Domain;

public sealed record Preferences([property: JsonRequired] int Revision, Dictionary<string, Rule> Types)
{
    public static readonly IReadOnlyDictionary<string, int> Defaults = new Dictionary<string, int>
    {
        ["classStart"] = 60,
        ["scheduleChange"] = 0,
        ["grades"] = 0,
        ["event"] = 60,
        ["deadline"] = 1440,
        ["digest"] = 0
    };

    public static Preferences Initial => new(0, Defaults.ToDictionary(p => p.Key, p => new Rule(true, p.Value)));

    public bool IsValid() => Revision >= 0 && Types is not null && Types.Count == Defaults.Count &&
        Types.All(p => Defaults.ContainsKey(p.Key) && p.Value is { LeadMinutes: >= 0 and <= 1440 });
}
