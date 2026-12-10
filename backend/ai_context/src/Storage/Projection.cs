namespace AiContext.Storage;

public sealed class Projection
{
    public required string Source { get; set; }
    public required string EntityType { get; set; }
    public required string EntityId { get; set; }
    public long EntityVersion { get; set; }
    public Guid LatestEventId { get; set; }
    public bool Suppressed { get; set; }
    public required string Facts { get; set; }
    public long MissingVersions { get; set; }
}
