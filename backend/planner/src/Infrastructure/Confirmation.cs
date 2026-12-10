namespace PersonalPlanner;

public sealed class Confirmation
{
    public Guid OwnerId { get; set; }
    public required string Key { get; set; }
    public required string Request { get; set; }
    public required Guid[] BlockIds { get; set; }
}
