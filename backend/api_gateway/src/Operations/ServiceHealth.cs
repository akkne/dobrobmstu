namespace ApiGateway.Operations;

internal sealed record ServiceHealth(string Service, string State, int? Status, double? Ms);
