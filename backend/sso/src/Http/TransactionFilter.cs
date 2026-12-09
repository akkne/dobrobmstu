using Sso.Application;

namespace Sso.Http;

internal sealed class TransactionFilter(ITransaction transaction) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        var http = ctx.HttpContext;
        var result = await transaction.RunAsync(async () => await next(ctx), http.RequestAborted);
        if (result is TokenPair tokens)
        {
            var options = SessionCookie.Options();
            options.Expires = tokens.AccessExpiresAt;
            http.Response.Cookies.Append(SessionCookie.Name, tokens.AccessToken, options);
        }
        else if (http.GetEndpoint()?.Metadata.GetMetadata<ClearCookie>() != null)
            http.Response.Cookies.Delete(SessionCookie.Name, SessionCookie.Options());
        return result;
    }
}
