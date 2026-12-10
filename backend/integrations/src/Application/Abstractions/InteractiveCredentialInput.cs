namespace Integrations.Application.Abstractions;

public sealed class InteractiveCredentialInput(string accountName, string appSpecificPassword)
{
    public string AccountName { get; } = accountName;
    public string AppSpecificPassword { get; } = appSpecificPassword;
}
