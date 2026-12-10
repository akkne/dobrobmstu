using System.Text.Json.Serialization;
using System.Text.Json;

namespace Routing.Domain;

internal sealed record MapFeature(Guid Id, Guid MapViewId, string Kind, JsonElement Geometry, Guid SourceId,
    Guid? BuildingId, Guid? PlaceId, decimal? LabelX, decimal? LabelY) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
