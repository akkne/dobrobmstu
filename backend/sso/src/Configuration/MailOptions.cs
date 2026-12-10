namespace Sso.Configuration;

internal sealed class MailOptions
{
    [ConfigurationKeyName("SSO_EMAIL_ENABLED")]
    public bool Enabled { get; set; }
}
