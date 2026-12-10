namespace Messenger.Configuration;

internal sealed class MessengerOptions
{
    public string MongoUrl { get; set; } = "";
    public string Database { get; set; } = "messenger";
    public string Redis { get; set; } = "";
    public string BootstrapServers { get; set; } = "";
    public string Topic { get; set; } = "messenger.commands.v1";
    public string GroupId { get; set; } = "messenger.v1";
    public string SsoUrl { get; set; } = "";
}
