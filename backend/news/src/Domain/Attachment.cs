namespace News.Domain;

public sealed class Attachment
{
    private Attachment() { }

    public Attachment(Guid id, Guid newsId, string objectKey, string displayName, string mediaType,
        long sizeBytes, int sortOrder, DateTimeOffset createdAt, string checksum)
    {
        Id = id;
        NewsId = newsId;
        ObjectKey = objectKey;
        DisplayName = displayName;
        MediaType = mediaType;
        SizeBytes = sizeBytes;
        SortOrder = sortOrder;
        CreatedAt = createdAt;
        Checksum = checksum;
    }

    public Guid Id { get; private set; }
    public Guid NewsId { get; private set; }
    public string ObjectKey { get; private set; } = "";
    public string DisplayName { get; private set; } = "";
    public string MediaType { get; private set; } = "";
    public long SizeBytes { get; private set; }
    public int SortOrder { get; private set; }
    public string? AltText { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public string Checksum { get; private set; } = "";

    internal void Describe(int order, string? altText)
    {
        SortOrder = order;
        AltText = altText?.Trim();
    }
}
