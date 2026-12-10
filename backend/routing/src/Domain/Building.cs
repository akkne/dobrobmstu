using System.Text.Json.Serialization;

namespace Routing.Domain;

internal sealed record Building(Guid Id, string Code, string Kind, string NameRu, string NameEn,
    string? ZoneCode, string? AddressRu, string? AddressEn, Guid SourceId) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
