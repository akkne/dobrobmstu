using System.Net.Http.Headers;
using Microsoft.Extensions.Options;
using News.Application;
using News.Configuration;
using News.Domain;
using News.Infrastructure;

namespace News.Http;

internal sealed class AdminFilter(SsoSession sessions, NewsCaller caller, IOptions<NewsOptions> options) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var request = context.HttpContext.Request;
        SessionCredential credential;
        if (request.Headers.TryGetValue("Authorization", out var authorization))
        {
            if (authorization.Count != 1 || !AuthenticationHeaderValue.TryParse(authorization, out var header) ||
                !header.Scheme.Equals(SsoSession.Bearer, StringComparison.OrdinalIgnoreCase) ||
                string.IsNullOrWhiteSpace(header.Parameter))
                throw new NewsException(NewsError.Unauthorized);

            credential = new(header.Parameter, IsCookie: false);
        }
        else if (request.Cookies.TryGetValue(SsoSession.Cookie, out var cookie) && !string.IsNullOrWhiteSpace(cookie))
        {
            var origin = new Uri(options.Value.PortalOrigin).GetLeftPart(UriPartial.Authority);
            if (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method) &&
                !string.Equals(request.Headers.Origin.ToString(), origin, StringComparison.OrdinalIgnoreCase))
                throw new NewsException(NewsError.Forbidden);

            credential = new(cookie, IsCookie: true);
        }
        else
        {
            throw new NewsException(NewsError.Unauthorized);
        }

        caller.Id = await sessions.RequireAdminAsync(credential, context.HttpContext.RequestAborted);
        return await next(context);
    }
}
