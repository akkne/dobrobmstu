namespace ApiGateway.Operations;

internal sealed record OperationFailure(string Operation, int Status, string RequestId, DateTimeOffset At);
