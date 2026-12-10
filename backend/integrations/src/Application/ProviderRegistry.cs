using System.Collections.Frozen;
using System.Text.RegularExpressions;
using Integrations.Application.Abstractions;

namespace Integrations.Application;

public sealed partial class ProviderRegistry : ICapabilityRegistry
{
    private readonly FrozenDictionary<string, IIntegrationProvider> _providers;

    public ProviderRegistry(IEnumerable<IIntegrationProvider> providers)
    {
        var registered = new Dictionary<string, IIntegrationProvider>(StringComparer.Ordinal);
        foreach (var provider in providers)
        {
            var key = provider.Descriptor.ProviderKey;
            if (!ValidKey().IsMatch(key) || !registered.TryAdd(key, provider))
            {
                throw new InvalidOperationException("Integration provider keys must be valid and unique.");
            }

            ValidateContract(provider);
        }

        _providers = registered.ToFrozenDictionary(StringComparer.Ordinal);
    }

    public IEnumerable<IIntegrationProvider> Providers => _providers.Values.OrderBy(provider => provider.Descriptor.ProviderKey);

    public IIntegrationProvider? Find(string key) => _providers.GetValueOrDefault(key);

    public T? Find<T>(string providerKey, ProviderCapability capability) where T : class, IIntegrationProvider =>
        Find(providerKey) is T provider && provider.Capabilities.Flags.Contains(capability) ? provider : null;

    private static void ValidateContract(IIntegrationProvider provider)
    {
        var flags = provider.Capabilities.Flags;
        if ((provider.Descriptor.AuthKind == AuthKind.OAuth2Pkce && provider is not IOAuth2InteractiveProvider)
            || (provider.Descriptor.AuthKind == AuthKind.AppSpecificPassword && provider is not ICredentialInteractiveProvider)
            || (flags.Contains(ProviderCapability.CalendarList) && provider is not ICalendarListProvider)
            || (flags.Contains(ProviderCapability.CalendarRead) && provider is not ICalendarReadProvider)
            || (flags.Contains(ProviderCapability.CalendarWrite) && provider is not ICalendarWriteProvider)
            || (flags.Contains(ProviderCapability.IncrementalSyncToken) && provider is not ICalendarIncrementalSyncProvider)
            || (flags.Contains(ProviderCapability.WebhookPush) && provider is not IWebhookCapableProvider))
        {
            throw new InvalidOperationException("The integration provider declares capabilities without implementing their contracts.");
        }
    }

    [GeneratedRegex("^[a-z][a-z0-9_]{0,62}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex ValidKey();
}
