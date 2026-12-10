namespace Integrations.Application.Abstractions;

public sealed record ProviderDescriptor(
    string ProviderKey,
    ProviderCategory Category,
    AuthKind AuthKind,
    string DisplayNameRu,
    string DisplayNameEn,
    bool IsBeta = false,
    bool RequiresPublicWebhookIngress = false);
