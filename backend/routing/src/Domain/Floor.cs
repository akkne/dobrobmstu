using System.Text.Json.Serialization;

namespace Routing.Domain;

internal sealed record Floor(Guid Id, Guid BuildingId, string Code, int SortOrder, string LabelRu, string LabelEn, Guid SourceId) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
