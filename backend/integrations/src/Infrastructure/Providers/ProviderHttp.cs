using System.Net;
using System.Text.Json;
using Integrations.Application;

namespace Integrations.Infrastructure.Providers;

internal sealed class ProviderHttp(HttpClient client, TimeProvider timeProvider)
{
    internal const int MaxBodyBytes = 10 * 1024 * 1024;

    internal async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        HttpResponseMessage? response = null;
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(15));
            response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (response.Content.Headers.ContentLength > MaxBodyBytes)
            {
                throw Error(IntegrationErrorCategory.InvalidProviderResponse);
            }

            await response.Content.LoadIntoBufferAsync(MaxBodyBytes, timeout.Token);
            return response;
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            response?.Dispose();
            throw Error(IntegrationErrorCategory.Transient);
        }
        catch (HttpRequestException exception)
        {
            response?.Dispose();
            throw Error(exception.HttpRequestError == HttpRequestError.ConfigurationLimitExceeded
                ? IntegrationErrorCategory.InvalidProviderResponse : IntegrationErrorCategory.Transient);
        }
        catch
        {
            response?.Dispose();
            throw;
        }
    }

    internal async Task<JsonDocument> ReadJsonAsync(HttpResponseMessage response, CancellationToken token)
    {
        try
        {
            return JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(token));
        }
        catch (JsonException)
        {
            throw Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
    }

    internal IntegrationException MapError(HttpResponseMessage response, bool rateLimited = false, bool cursorExpired = false)
    {
        var category = response.StatusCode switch
        {
            HttpStatusCode.BadRequest => IntegrationErrorCategory.InvalidInput,
            HttpStatusCode.Unauthorized => IntegrationErrorCategory.ReauthorizationRequired,
            HttpStatusCode.Forbidden when rateLimited => IntegrationErrorCategory.RateLimited,
            HttpStatusCode.Forbidden => IntegrationErrorCategory.PermissionDenied,
            HttpStatusCode.NotFound => IntegrationErrorCategory.NotFound,
            HttpStatusCode.Gone when cursorExpired => IntegrationErrorCategory.CursorExpired,
            HttpStatusCode.Gone => IntegrationErrorCategory.NotFound,
            HttpStatusCode.Conflict or HttpStatusCode.PreconditionFailed => IntegrationErrorCategory.Conflict,
            HttpStatusCode.TooManyRequests => IntegrationErrorCategory.RateLimited,
            HttpStatusCode.RequestTimeout => IntegrationErrorCategory.Transient,
            >= HttpStatusCode.InternalServerError => IntegrationErrorCategory.Transient,
            _ => IntegrationErrorCategory.InvalidProviderResponse
        };
        var retry = response.Headers.RetryAfter;
        var delay = retry?.Delta ?? (retry?.Date - timeProvider.GetUtcNow());
        return Error(category, delay > TimeSpan.Zero ? delay : null);
    }

    internal static IntegrationException Error(IntegrationErrorCategory category, TimeSpan? retry = null) =>
        new(new(category, retry));
}
