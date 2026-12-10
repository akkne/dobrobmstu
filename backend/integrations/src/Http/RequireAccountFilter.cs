namespace Integrations.Http;

internal sealed class RequireAccountFilter(SsoIdentityClient identity) : IEndpointFilter
{
    internal const string AccountItem = "integrations.owner";

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        context.HttpContext.Items[AccountItem] = await identity.AuthenticateAsync(context.HttpContext);
        return await next(context);
    }
}
