using Yarp.ReverseProxy.Forwarder;

namespace ApiGateway.Http;

internal sealed class ForwardingErrors(RequestDelegate next, ILogger<ForwardingErrors> logger)
{
    public async Task InvokeAsync(HttpContext http)
    {
        await next(http);
        var failure = http.Features.Get<IForwarderErrorFeature>();
        if (failure is null || http.Response.HasStarted || http.RequestAborted.IsCancellationRequested)
            return;

        if (http.Response.StatusCode is not (StatusCodes.Status502BadGateway or StatusCodes.Status504GatewayTimeout))
            return;

        var timeout = http.Response.StatusCode == StatusCodes.Status504GatewayTimeout;
        logger.LogWarning("Request {RequestId} failed with {ForwarderError}", http.TraceIdentifier, failure.Error);
        var language = http.Request.GetTypedHeaders().AcceptLanguage?
            .Where(item => item.Quality != 0)
            .OrderByDescending(item => item.Quality ?? 1)
            .Select(item => item.Value.Value?.Split('-')[0].ToLowerInvariant())
            .FirstOrDefault(value => value is "en" or "ru") ?? "ru";

        http.Response.StatusCode = timeout ? StatusCodes.Status504GatewayTimeout : StatusCodes.Status502BadGateway;
        http.Response.Headers.ContentLanguage = language;
        http.Response.Headers.CacheControl = "no-store";
        await http.Response.WriteAsJsonAsync(new
        {
            code = timeout ? "upstream_timeout" : "upstream_unavailable",
            message = (timeout, language) switch
            {
                (true, "en") => "The service timed out.",
                (true, _) => "Истекло время ожидания ответа сервиса.",
                (false, "en") => "The service is unavailable.",
                _ => "Сервис недоступен."
            },
            requestId = http.TraceIdentifier
        }, http.RequestAborted);
    }
}
