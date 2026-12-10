namespace ApiGateway.Operations;

internal sealed record OperationsWindow(DateTimeOffset UpdatedAt, DateTimeOffset From, DateTimeOffset PreviousFrom,
    DateTimeOffset CoverageFrom, OperationSample[] Current, OperationSample[] Previous, OperationFailure[] LastFailures);
