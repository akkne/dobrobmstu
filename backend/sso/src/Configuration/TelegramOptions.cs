using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace Sso.Configuration;

internal sealed class TelegramOptions
{
    public bool IntegrationEnabled { get; set; } = true;
    public string BotName { get; set; } = "";
    public string ServiceKey { get; set; } = "";

    public bool Enabled => IntegrationEnabled && BotName.Length > 0 && ServiceKey.Length > 0;

    public bool IsValid() => !IntegrationEnabled || BotName.Length == 0 && ServiceKey.Length == 0 ||
        Regex.IsMatch(BotName, "\\A[A-Za-z0-9_]{3,32}\\z") &&
        Regex.IsMatch(ServiceKey, "\\A[A-Za-z0-9_-]{32,128}\\z");

    public bool Matches(string? key) => Enabled && key?.Length == ServiceKey.Length &&
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(ServiceKey), Encoding.UTF8.GetBytes(key));
}
