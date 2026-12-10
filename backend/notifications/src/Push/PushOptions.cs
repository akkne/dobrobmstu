namespace Notifications.Push;

internal sealed class PushOptions
{
    public bool Enabled { get; set; }
    public string? AccessToken { get; set; }
    public Uri Origin { get; set; } = new("https://exp.host/");
}
