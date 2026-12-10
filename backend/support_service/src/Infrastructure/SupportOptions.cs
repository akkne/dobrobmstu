namespace SupportService.Infrastructure;

internal sealed class SupportOptions
{
    public string Kafka { get; set; } = "kafka:9092";
    public string SsoOrigin { get; set; } = "http://sso:8080";
    public bool AiEnabled { get; set; } = true;
    public string AiOrigin { get; set; } = "http://ai-call-service:8080";
    public string AiKey { get; set; } = "";

    internal bool IsValid() => !string.IsNullOrWhiteSpace(Kafka) && IsOrigin(SsoOrigin) &&
        (!AiEnabled || IsOrigin(AiOrigin) && AiKey.Length >= 32 &&
            AiKey.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'));

    internal static bool IsOrigin(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var address) &&
        address.Scheme is "http" or "https" && address.AbsolutePath == "/" &&
        address.Query == "" && address.Fragment == "" && address.UserInfo == "";
}
