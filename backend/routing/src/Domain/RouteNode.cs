using System.Text.Json.Serialization;

namespace Routing.Domain;

internal sealed record RouteNode(Guid Id, Guid MapViewId, string Kind, decimal X, decimal Y, Guid SourceId, string? ConnectorCode) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
