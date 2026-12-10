namespace ApiGateway.Operations;

internal sealed record ActivityCount(string Role, string Section, int Current, int Previous);
