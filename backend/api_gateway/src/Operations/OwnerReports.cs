using System.Text.Json;

namespace ApiGateway.Operations;

internal sealed class OwnerReports(IConfiguration config, IHttpClientFactory clients)
{
    internal async Task<IResult> ReadAsync(string source, CancellationToken ct)
    {
        var setting = source switch
        {
            "library" => "Library",
            "context" => "Context",
            "integrations" => "Integrations",
            _ => null
        };
        if (setting is null || config[$"Operations:Sources:{setting}"] is not { Length: > 0 } address)
            return Results.NotFound();
        if (!Uri.TryCreate(address, UriKind.Absolute, out var origin) ||
            origin.Scheme is not ("http" or "https") || origin.PathAndQuery != "/" ||
            origin.Fragment.Length != 0 || origin.UserInfo.Length != 0)
            return Results.StatusCode(503);
        try
        {
            using var client = clients.CreateClient("owner-reports");
            using var response = await client.GetAsync(new Uri(origin, "/internal/v1/operations/overview"), ct);
            if (!response.IsSuccessStatusCode) return Results.StatusCode(503);
            var report = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            return report.ValueKind == JsonValueKind.Object ? Results.Ok(report) : Results.StatusCode(503);
        }
        catch (Exception error) when (error is HttpRequestException or JsonException or NotSupportedException ||
            error is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return Results.StatusCode(503);
        }
    }
}
