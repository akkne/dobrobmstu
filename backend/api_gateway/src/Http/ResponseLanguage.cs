namespace ApiGateway.Http;

internal static class ResponseLanguage
{
    internal static string Select(HttpRequest request) => request.GetTypedHeaders().AcceptLanguage?
        .Where(item => item.Quality != 0)
        .OrderByDescending(item => item.Quality ?? 1)
        .Select(item => item.Value.Value?.Split('-')[0].ToLowerInvariant())
        .FirstOrDefault(value => value is "en" or "ru") ?? "ru";
}
