using System.Security.Cryptography;
using System.Text;

namespace LiveLectures;

public sealed class ChatControlSettings
{
    internal const string Header = "X-Chat-Service-Key";
    internal Uri Origin { get; }
    internal string Key { get; }
    private readonly byte[] digest;

    public ChatControlSettings(IConfiguration config)
    {
        if (!Uri.TryCreate(config["CHAT_SERVICE_ORIGIN"], UriKind.Absolute, out var origin) ||
            origin.Scheme is not ("http" or "https") || origin.PathAndQuery != "/" || origin.Fragment.Length != 0 || origin.UserInfo.Length != 0)
            throw new InvalidOperationException("CHAT_SERVICE_ORIGIN");
        Origin = origin;
        Key = config["CHAT_SERVICE_KEY"] is { Length: > 0 } key ? key : throw new InvalidOperationException("CHAT_SERVICE_KEY");
        digest = SHA256.HashData(Encoding.UTF8.GetBytes(Key));
    }

    internal bool Accepts(string submitted) =>
        CryptographicOperations.FixedTimeEquals(digest, SHA256.HashData(Encoding.UTF8.GetBytes(submitted)));
}
