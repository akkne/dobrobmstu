namespace Notifications.Push;

internal sealed class PushDelivery
{
    public Guid NoticeId { get; set; }
    public Guid DeviceId { get; set; }
    public DateTimeOffset ClaimedAt { get; set; }
    public string? TicketId { get; set; }
    public string? Result { get; set; }
}
