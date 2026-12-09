using Sso.Domain;

namespace Sso.Http;

internal sealed class AdminFilter(Caller caller) : IEndpointFilter
{
    public ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next) =>
        caller.Account.Role == Role.Admin ? next(context) : throw new AccountError(Failure.Forbidden);
}
