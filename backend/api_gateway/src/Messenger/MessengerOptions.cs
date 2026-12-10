namespace ApiGateway.Messenger;

internal sealed class MessengerOptions
{
    internal const string Section = "Messenger";
    public bool Enabled { get; set; }
    public string? BootstrapServers { get; set; }
}
