namespace Routing.Domain;

internal sealed class RoutingFailure(int status, string code, string message, Guid? revisionId = null) : Exception(message)
{
    internal int Status { get; } = status;
    internal string Code { get; } = code;
    internal Guid? RevisionId { get; } = revisionId;
}
