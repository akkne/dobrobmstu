using System.Text.Json.Serialization;
using System.Text.Json;

namespace Routing.Domain;

internal sealed record RouteEdge(Guid Id, Guid FromNodeId, Guid ToNodeId, string Mode, decimal DistanceM, int DurationS,
    string Access, string StepFree, Guid SourceId, JsonElement? Geometry) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
