namespace LiveLectures;

public sealed class AccessChange
{
    public Guid RoomId { get; set; }
    public long Revision { get; set; }
    public required string Kind { get; set; }
    public Guid? TargetAdmissionId { get; set; }
    public bool MediaApplied { get; set; }
    public bool ChatApplied { get; set; }
}
