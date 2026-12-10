namespace Notifications.Infrastructure;

internal sealed class PreferenceRow
{
    public Guid UserId { get; set; }
    public int Revision { get; set; }
    public required string Rules { get; set; }
}
