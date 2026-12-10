namespace ApiGateway.Operations;

internal sealed record OperationSample(string Operation, string Outcome, long Count, int? P95UpperMs);
