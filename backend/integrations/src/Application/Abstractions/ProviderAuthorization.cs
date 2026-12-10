namespace Integrations.Application.Abstractions;

public sealed class ProviderAuthorization(
    string externalAccountId,
    string accountLabel,
    DecryptedCredentials credentials,
    IReadOnlyList<ExternalCalendar> calendars)
{
    public string ExternalAccountId { get; } = externalAccountId;
    public string AccountLabel { get; } = accountLabel;
    public DecryptedCredentials Credentials { get; } = credentials;
    public IReadOnlyList<ExternalCalendar> Calendars { get; } = calendars;
}
