using System.Text.Json.Serialization;

namespace News.Infrastructure;

internal sealed record SsoProfile(
    [property: JsonRequired] Guid Id,
    [property: JsonRequired] string Role,
    [property: JsonRequired] bool Disabled);
