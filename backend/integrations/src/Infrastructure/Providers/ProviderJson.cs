using System.Text.Json;
using Integrations.Application;

namespace Integrations.Infrastructure.Providers;

internal static class ProviderJson
{
    internal static JsonElement Get(this JsonElement value, string key) =>
        value.ValueKind == JsonValueKind.Object && value.TryGetProperty(key, out var item) ? item : default;

    internal static string? Text(this JsonElement value, string key) =>
        value.Get(key) is { ValueKind: JsonValueKind.String } element ? element.GetString() : null;

    internal static string RequiredText(this JsonElement value, string key) =>
        value.Text(key) is { Length: > 0 } text ? text : throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);

    internal static IEnumerable<JsonElement> Items(this JsonElement element, string key) =>
        element.Get(key) is { ValueKind: JsonValueKind.Array } array ? array.EnumerateArray() : [];

    internal static bool True(this JsonElement element, string key) => element.Get(key).ValueKind == JsonValueKind.True;
}
