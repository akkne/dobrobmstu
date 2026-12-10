namespace ApiGateway.Operations;

internal sealed record IdentityResult(int Status, PortalActor? Actor = null);
