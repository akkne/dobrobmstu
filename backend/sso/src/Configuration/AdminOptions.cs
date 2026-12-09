namespace Sso.Configuration;

internal sealed class AdminOptions
{
    [ConfigurationKeyName("SSO_ADMIN_EMAIL")]
    public string? Email { get; set; }
    [ConfigurationKeyName("SSO_ADMIN_PASSWORD")]
    public string? Password { get; set; }
    [ConfigurationKeyName("SSO_ADMIN_NAME")]
    public string DisplayName { get; set; } = "Administrator";
}
