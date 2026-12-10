namespace Sso.Configuration;

internal sealed class StudyGroupCatalogOptions
{
    public string BaseUrl { get; set; } = "";

    public bool IsValid() => BaseUrl.Length == 0 ||
        Uri.TryCreate(BaseUrl, UriKind.Absolute, out var url) &&
        url.Scheme is "http" or "https" && url.AbsolutePath == "/" &&
        url.UserInfo.Length == 0 && url.Query.Length == 0 && url.Fragment.Length == 0;
}
