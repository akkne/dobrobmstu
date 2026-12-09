namespace ApiGateway.Configuration;

public sealed class SsoDestination
{
    internal const string Section = "ReverseProxy:Clusters:sso:Destinations:sso";
    public string? Address { get; set; }

    public bool IsValid() =>
        Uri.TryCreate(Address, UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)
        && uri.Host.Length > 0 && uri.UserInfo.Length == 0
        && uri.PathAndQuery == "/" && uri.Fragment.Length == 0;
}
