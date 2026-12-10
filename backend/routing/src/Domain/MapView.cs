using System.Text.Json.Serialization;

namespace Routing.Domain;

internal sealed record MapView(Guid Id, string Kind, Guid? FloorId, decimal Width, decimal Height, string Quality, Guid SourceId) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
