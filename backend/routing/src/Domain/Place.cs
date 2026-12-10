using System.Text.Json.Serialization;

namespace Routing.Domain;

internal sealed record Place(Guid Id, Guid FloorId, string Kind, string Code, string NameRu, string NameEn,
    Guid SourceId, bool IsDefaultEntrance, string? DirectoryRoomId) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
    [JsonIgnore]
    public string CodeNormalized { get; set; } = "";
}
