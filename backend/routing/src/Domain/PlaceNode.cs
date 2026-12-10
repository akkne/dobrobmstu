using System.Text.Json.Serialization;

namespace Routing.Domain;

internal sealed record PlaceNode(Guid PlaceId, Guid NodeId)
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
