using System.Net.Http.Headers;
using Sso.Application;

namespace Sso.Http;

internal sealed class AuthenticationFilter(ISessionService sessions, Caller caller) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        var http = ctx.HttpContext;
        var auth = http.Request.Headers.Authorization;
        var token = auth.Count == 0 ? http.Request.Cookies[SessionCookie.Name] :
            AuthenticationHeaderValue.TryParse(auth, out var header)
            && header.Scheme.Equals(SessionCookie.BearerScheme, StringComparison.OrdinalIgnoreCase) ? header.Parameter : null;
        (caller.Account, caller.Session) = await sessions
            .AuthenticateAsync(token, false, http.RequestAborted);
        return await next(ctx);
    }
}
