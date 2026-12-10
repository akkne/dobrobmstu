using System.Diagnostics;
using Yarp.ReverseProxy.Configuration;

namespace ApiGateway.Operations;

internal sealed class ServiceProbes(IProxyConfigProvider config, IHttpClientFactory clients)
{
    private static readonly string[] Owners = [
        "sso", "live", "chat", "assistant", "notifications", "academic-directory", "scheduling",
        "planner", "portal", "routing", "support", "news", "messenger", "integrations", "classroom-reservation"
    ];

    internal async Task<ServiceHealth[]> ReadAsync(CancellationToken ct)
    {
        var clusters = config.GetConfig().Clusters;
        using var client = clients.CreateClient("readiness");
        var rows = await Task.WhenAll(Owners.Select(async owner =>
        {
            var destinations = clusters.FirstOrDefault(cluster => cluster.ClusterId == owner)?.Destinations;
            if (destinations is not { Count: > 0 }) return new ServiceHealth(owner, "unconfigured", null, null);
            var responses = await Task.WhenAll(destinations.Values.Select(destination => ReadOneAsync(client, owner, destination, ct)));
            var answered = responses.Where(row => row.Status.HasValue).ToArray();
            var healthy = responses.Count(row => row.State == "ready");
            var state = healthy == responses.Length ? "ready" : healthy > 0 ? "degraded" : "unavailable";
            return new ServiceHealth(owner, state, answered.FirstOrDefault(row => row.State != "ready")?.Status ??
                answered.FirstOrDefault()?.Status, answered.Length == 0 ? null : answered.Max(row => row.Ms));
        }));
        return [new("gateway", "ready", 200, null), .. rows];
    }

    private static async Task<ServiceHealth> ReadOneAsync(HttpClient client, string owner, DestinationConfig destination, CancellationToken ct)
    {
        if (!Uri.TryCreate(destination.Address, UriKind.Absolute, out var address) ||
            address.Scheme is not ("http" or "https") || address.UserInfo.Length != 0)
            return new(owner, "unconfigured", null, null);
        var started = Stopwatch.GetTimestamp();
        try
        {
            using var response = await client.GetAsync(new Uri(address, "/health/ready"), HttpCompletionOption.ResponseHeadersRead, ct);
            return new(owner, response.IsSuccessStatusCode ? "ready" : "unavailable", (int)response.StatusCode,
                Math.Round(Stopwatch.GetElapsedTime(started).TotalMilliseconds));
        }
        catch (Exception error) when (error is HttpRequestException || error is OperationCanceledException && !ct.IsCancellationRequested)
        {
            return new(owner, "unavailable", null, null);
        }
    }
}
