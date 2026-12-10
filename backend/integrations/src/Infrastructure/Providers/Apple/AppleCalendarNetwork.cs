using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using Integrations.Application;

namespace Integrations.Infrastructure.Providers.Apple;

internal static partial class AppleCalendarNetwork
{
    internal static readonly Uri DiscoveryEndpoint = new("https://caldav.icloud.com/");

    internal static Uri Validate(Uri uri)
    {
        if (!uri.IsAbsoluteUri || uri.Scheme != "https" || uri.Port != 443 || uri.UserInfo.Length != 0
            || uri.Query.Length != 0 || uri.Fragment.Length != 0 || !AppleHost().IsMatch(uri.IdnHost)
            || uri.AbsolutePath.Length > 430 || uri.AbsolutePath.Contains("%2f", StringComparison.OrdinalIgnoreCase)
            || uri.AbsolutePath.Contains("%5c", StringComparison.OrdinalIgnoreCase))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        return uri;
    }

    internal static Uri Resolve(Uri origin, string href)
    {
        if (href.Length is 0 or > 900 || !Uri.TryCreate(origin, href, out var uri))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        return Validate(uri);
    }

    internal static Uri CollectionResource(Uri collection, string href)
    {
        var target = Resolve(collection, href);
        var prefix = collection.AbsolutePath;
        if (!prefix.EndsWith('/') || target.IdnHost != collection.IdnHost
            || !target.AbsolutePath.StartsWith(prefix, StringComparison.Ordinal)
            || target.AbsolutePath.Length == prefix.Length || target.AbsolutePath[prefix.Length..].Contains('/'))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        return target;
    }

    internal static bool IsPublicAddress(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        var bytes = address.GetAddressBytes();
        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            return (bytes[0] & 0xE0) == 0x20 && !(bytes[0] == 0x20 && bytes[1] == 0x02)
                && !(bytes[0] == 0x20 && bytes[1] == 0x01 && (bytes[2] <= 1 || (bytes[2] == 0x0d && bytes[3] == 0xb8)))
                && !(bytes[0] == 0x3f && bytes[1] == 0xff);
        }

        return bytes[0] is > 0 and < 224 and not (10 or 127)
            && !(bytes[0] == 100 && bytes[1] is >= 64 and <= 127)
            && !(bytes[0] == 169 && bytes[1] == 254)
            && !(bytes[0] == 172 && bytes[1] is >= 16 and <= 31)
            && !(bytes[0] == 192 && (bytes[1] is 0 or 168 || bytes[1] == 88 && bytes[2] == 99))
            && !(bytes[0] == 198 && (bytes[1] is 18 or 19 || bytes[1] == 51 && bytes[2] == 100))
            && !(bytes[0] == 203 && bytes[1] == 0 && bytes[2] == 113);
    }

    internal static async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken cancellationToken)
    {
        var host = context.DnsEndPoint;
        if (host.Port != 443 || !AppleHost().IsMatch(host.Host))
        {
            throw new HttpRequestException("Invalid Apple Calendar origin.");
        }

        var addresses = await Dns.GetHostAddressesAsync(host.Host, cancellationToken);
        if (addresses.Length == 0 || addresses.Any(address => !IsPublicAddress(address)))
        {
            throw new HttpRequestException("Invalid Apple Calendar address.");
        }

        foreach (var address in addresses)
        {
            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp);
            try
            {
                await socket.ConnectAsync(new IPEndPoint(address, host.Port), cancellationToken);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (SocketException)
            {
                socket.Dispose();
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        }

        throw new HttpRequestException("Apple Calendar connection failed.");
    }

    [GeneratedRegex(@"\A(?:p[0-9]{1,4}-)?caldav\.icloud\.com\z", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex AppleHost();
}
