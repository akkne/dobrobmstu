namespace AiContext.Storage;

public sealed class RejectedDelivery
{
    public required string Topic { get; set; }
    public int Partition { get; set; }
    public long Offset { get; set; }
    public byte[]? Archive { get; set; }
    public DateTimeOffset? ResolvedAt { get; set; }
    public Guid? EventId { get; set; }
    public required string Reason { get; set; }
    public required string Sha256 { get; set; }
}
