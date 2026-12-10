namespace ApiGateway.Operations;

internal static class OperationRoutes
{
    internal static string? Match(HttpRequest request)
    {
        var path = request.Path.Value?.TrimEnd('/').ToLowerInvariant() ?? "";
        if (!path.StartsWith("/api/v1/", StringComparison.Ordinal) ||
            path.StartsWith("/api/v1/admin/operations/", StringComparison.Ordinal) ||
            path == "/api/v1/portal-activity") return null;
        if (HttpMethods.IsPost(request.Method))
        {
            var operation = path switch
            {
                "/api/v1/session" => "login",
                "/api/v1/session/refresh" => "session_refresh",
                "/api/v1/users" => "registration",
                "/api/v1/password/reset" => "recovery",
                "/api/v1/assistant/questions" => "assistant",
                "/api/v1/admin/academic/grades/import" => "grades_import",
                "/api/v1/support/access-requests" => "access_request",
                _ => null
            };
            if (operation is not null) return operation;
        }

        if (path.StartsWith("/api/v1/live-rooms/", StringComparison.Ordinal) && HttpMethods.IsPut(request.Method))
        {
            var parts = path.Split('/');
            if (parts.Length >= 5 && Guid.TryParse(parts[4], out _))
            {
                if (parts.Length == 5) return "live_start";
                if (parts.Length == 7 && parts[5] == "admissions") return "live_admission";
                if (parts.Length == 7 && parts[5] == "connections" && Guid.TryParse(parts[6], out _) ||
                    parts.Length == 9 && parts[5] == "video" && parts[6] is ("camera" or "screen") &&
                    parts[7] == "connections" && Guid.TryParse(parts[8], out _)) return "live_connection";
            }
        }

        if ((path == "/api/v1/admin/news" || path.StartsWith("/api/v1/admin/news/", StringComparison.Ordinal)) &&
            (HttpMethods.IsPost(request.Method) || HttpMethods.IsPatch(request.Method) || HttpMethods.IsDelete(request.Method)))
            return "news_changes";
        if (HttpMethods.IsGet(request.Method) && path.StartsWith("/api/v1/news/", StringComparison.Ordinal) &&
            path["/api/v1/news/".Length..].IndexOf('/') < 0) return "news_reads";
        if (HttpMethods.IsGet(request.Method) && path.StartsWith("/api/v1/groups/", StringComparison.Ordinal) &&
            path.EndsWith("/schedule", StringComparison.Ordinal)) return "schedule_reads";
        return "other";
    }

    internal static string Outcome(int status, string? answerSource) => status switch
    {
        >= 500 => "failure",
        429 => "throttled",
        >= 400 => "rejected",
        >= 200 and < 300 => answerSource ?? "ok",
        _ => "other"
    };
}
