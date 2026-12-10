using System.Text.Json.Serialization;

namespace Routing.Domain;

internal sealed record Source(Guid Id, string Kind, string Reference, DateTimeOffset? VerifiedAt) : IRevisionRow
{
    [JsonIgnore]
    public Guid RevisionId { get; set; }
}
