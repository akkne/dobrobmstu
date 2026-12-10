namespace Integrations.Application;

public sealed class IntegrationException(IntegrationError error) : Exception(error.Category.ToString())
{
    public IntegrationError Error { get; } = error;
}
