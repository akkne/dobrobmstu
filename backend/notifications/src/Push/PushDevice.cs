namespace Notifications.Push;

internal sealed class PushDevice
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public required string Token { get; set; }
    public required string Platform { get; set; }
    public required string Language { get; set; }
    public bool Sound { get; set; }
    public DateTimeOffset RegisteredAt { get; set; }
    public DateTimeOffset ExpiresAt { get; set; }
}
