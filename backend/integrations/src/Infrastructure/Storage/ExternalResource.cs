using Integrations.Application.Abstractions;

namespace Integrations.Infrastructure.Storage;

public sealed class ExternalResource
{
    public Guid Id { get; set; }
    public Guid ConnectionId { get; set; }
    public string ExternalResourceId { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string? TimeZone { get; set; }
    public CalendarAccessRole AccessRole { get; set; }
    public bool IsPrimary { get; set; }
    public string[] SupportedCapabilities { get; set; } = [];
    public bool IsDeletedUpstream { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}
