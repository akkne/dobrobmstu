namespace Integrations.Application.Abstractions;

public interface ICapabilityRegistry
{
    T? Find<T>(string providerKey, ProviderCapability capability) where T : class, IIntegrationProvider;
}
