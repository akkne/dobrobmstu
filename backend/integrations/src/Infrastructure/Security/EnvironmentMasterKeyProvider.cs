using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Integrations.Application.Abstractions;

namespace Integrations.Infrastructure.Security;

public sealed partial class EnvironmentMasterKeyProvider : IMasterKeyProvider
{
    private readonly Dictionary<string, byte[]> _keys = new(StringComparer.Ordinal);

    public EnvironmentMasterKeyProvider(string? keys, string? activeKeyId)
    {
        if (string.IsNullOrWhiteSpace(keys) || string.IsNullOrWhiteSpace(activeKeyId))
        {
            throw new InvalidOperationException("Set INTEGRATIONS_MASTER_KEYS and INTEGRATIONS_ACTIVE_MASTER_KEY_ID.");
        }

        try
        {
            using var document = JsonDocument.Parse(keys);
            foreach (var item in document.RootElement.EnumerateObject())
            {
                if (!ValidKeyId().IsMatch(item.Name) || item.Value.GetString() is not { } value
                    || !_keys.TryAdd(item.Name, Convert.FromBase64String(value)) || _keys[item.Name].Length != 32)
                {
                    throw new FormatException();
                }
            }

            if (!_keys.ContainsKey(activeKeyId))
            {
                throw new FormatException();
            }
        }
        catch (Exception exception) when (exception is JsonException or FormatException or InvalidOperationException)
        {
            throw new InvalidOperationException("Set INTEGRATIONS_MASTER_KEYS to unique 32-byte Base64 keys and select an active key.");
        }

        ActiveKeyId = activeKeyId;
    }

    public string ActiveKeyId { get; }

    public ReadOnlyMemory<byte> GetKey(string id) =>
        _keys.TryGetValue(id, out var key) ? key : throw new CryptographicException("Integration key is unavailable.");

    [GeneratedRegex(@"\A[a-zA-Z0-9_-]{1,64}\z", RegexOptions.CultureInvariant)]
    private static partial Regex ValidKeyId();
}
