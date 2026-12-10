using System.Net;
using System.Text.Json;

namespace AcademicDirectory.Infrastructure;

public sealed class SsoClient(HttpClient client)
{
    public async Task<Actor> IdentifyAsync(HttpRequest request, CancellationToken ct)
    {
        var telegram = request.Path.StartsWithSegments("/internal/v1/telegram");
        using var outgoing = new HttpRequestMessage(HttpMethod.Get, telegram ? "/internal/v1/telegram/profile" : "/api/v1/users/me");
        CopySession(request, outgoing, telegram);
        if (!outgoing.Headers.Any()) throw new DirectoryError(401, "invalid_session");
        try
        {
            using var response = await client.SendAsync(outgoing, ct);
            if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                throw new DirectoryError(401, "invalid_session");
            if (!response.IsSuccessStatusCode) throw DirectoryError.Unavailable();
            var actor = await response.Content.ReadFromJsonAsync<Actor>(ct);
            if (actor is not { Id: var id, Role.Length: > 0 } || id == Guid.Empty) throw DirectoryError.Unavailable();
            return telegram && actor.IsAdmin ? actor with { Role = "student" } : actor;
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException or NotSupportedException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw DirectoryError.Unavailable();
        }
    }

    internal static void CopySession(HttpRequest request, HttpRequestMessage outgoing, bool telegram)
    {
        var auth = request.Headers.Authorization;
        if (auth.Count == 1) outgoing.Headers.TryAddWithoutValidation("Authorization", (string?)auth);
        if (!telegram && request.Cookies.TryGetValue("__Host-sso", out var cookie))
            outgoing.Headers.TryAddWithoutValidation("Cookie", $"__Host-sso={Uri.EscapeDataString(cookie)}");
    }
}
