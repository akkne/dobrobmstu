namespace Routing.Http;

internal sealed record RoutingError(string Code, string Message, string RequestId, Guid? RevisionId);
