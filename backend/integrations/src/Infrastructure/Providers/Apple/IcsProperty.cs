using Integrations.Application;

namespace Integrations.Infrastructure.Providers.Apple;

internal sealed record IcsProperty(string Name, string Header, string Value)
{
    internal static IcsProperty Parse(string line)
    {
        var quoted = false;
        for (var index = 0; index < line.Length; index++)
        {
            if (line[index] == '"')
            {
                quoted = !quoted;
            }
            if (line[index] == ':' && !quoted)
            {
                var header = line[..index];
                var name = header.Split(';', 2)[0].ToUpperInvariant();
                return new IcsProperty(name, header, line[(index + 1)..]);
            }
        }

        throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
    }

    internal string? Parameter(string name)
    {
        var prefix = ";" + name + "=";
        var index = Header.IndexOf(prefix, StringComparison.OrdinalIgnoreCase);
        if (index < 0)
        {
            return null;
        }

        var remaining = Header[(index + prefix.Length)..];
        if (remaining.Length > 1 && remaining[0] == '"' && remaining.IndexOf('"', 1) is var closing && closing > 0)
        {
            return remaining[1..closing];
        }
        return remaining.Split(';', 2)[0];
    }
}
