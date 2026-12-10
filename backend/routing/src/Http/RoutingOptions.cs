namespace Routing.Http;

internal sealed class RoutingOptions
{
    public string SsoOrigin { get; set; } = "";

    internal static bool IsOrigin(string? input) => Uri.TryCreate(input, UriKind.Absolute, out var address) &&
        address.Scheme is "http" or "https" && address.AbsolutePath == "/" &&
        address.UserInfo.Length == 0 && address.Query.Length == 0 && address.Fragment.Length == 0;
}
