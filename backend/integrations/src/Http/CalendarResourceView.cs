namespace Integrations.Http;

internal sealed record CalendarResourceView(Guid Id, string ExternalResourceId, string DisplayName, string? TimeZone,
    string AccessRole, bool IsPrimary, bool IsDeletedUpstream, string[] Capabilities, SyncConfigView? SyncConfig);
