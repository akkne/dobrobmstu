namespace Messenger.Http;

internal sealed class SessionFilter : IEndpointFilter
{
    private static readonly object ActorKey = new();

    internal static string Actor(HttpContext context) => (string)context.Items[ActorKey]!;

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var sso = http.RequestServices.GetRequiredService<SsoSession>();
        http.Items[ActorKey] = await sso.AuthenticateAsync(http.Request, http.RequestAborted);
        return await next(context);
    }
}
