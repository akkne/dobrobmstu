namespace PersonalPlanner;

public sealed class EventReceipt
{
    public Guid OwnerId { get; set; }
    public required string Operation { get; set; }
    public required string Key { get; set; }
    public required string RequestHash { get; set; }
    public required string Result { get; set; }
}
