namespace Integrations.Infrastructure.Storage;

internal sealed class IntegrationCalendarEvent
{
    public Guid Id { get; set; }
    public Guid OwnerAccountId { get; set; }
    public Guid? TargetSyncConfigId { get; set; }
    public Guid? OriginSyncConfigId { get; set; }
    public string? EventJson { get; set; }
    public long Revision { get; set; }
    public DateTimeOffset ChangedAt { get; set; }
}
