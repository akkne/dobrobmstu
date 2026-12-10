namespace Routing.Domain;

internal sealed record MapRevision(
    Guid Id, Guid CampusId, Guid? BaseRevisionId, Guid ImportId, byte[] PackageSha256,
    DateTimeOffset CreatedAt, string NameRu, string NameEn)
{
    public DateTimeOffset? PublishedAt { get; set; }
}
