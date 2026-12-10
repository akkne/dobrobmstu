using System.Collections.Frozen;

namespace Integrations.Application.Abstractions;

public sealed class ProviderCapabilities(
    IEnumerable<ProviderCapability> flags,
    int maxPageSize,
    TimeSpan? recommendedPollingInterval = null,
    TimeSpan? maxWebhookTtl = null)
{
    public IReadOnlySet<ProviderCapability> Flags { get; } = flags.ToFrozenSet();
    public int MaxPageSize { get; } = maxPageSize > 0 ? maxPageSize
        : throw new ArgumentOutOfRangeException(nameof(maxPageSize));
    public TimeSpan? RecommendedPollingInterval { get; } = recommendedPollingInterval;
    public TimeSpan? MaxWebhookTtl { get; } = maxWebhookTtl;
}
