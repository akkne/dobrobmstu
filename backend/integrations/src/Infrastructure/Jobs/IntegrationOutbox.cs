using System.Text.Json;
using Integrations.Infrastructure.Storage;

namespace Integrations.Infrastructure.Jobs;

internal sealed class IntegrationOutbox(IntegrationsDatabase database, TimeProvider timeProvider)
{
    internal const string Topic = "integrations.events.v1";

    internal void Record(Guid owner, string type, Guid entityId, long version, Guid? originSyncConfigId, object data)
    {
        var id = Guid.NewGuid();
        var now = timeProvider.GetUtcNow();
        database.IntegrationOutboxMessages.Add(new IntegrationOutboxMessage
        {
            Id = id,
            Topic = Topic,
            PartitionKey = owner,
            EventType = type,
            CreatedAt = now,
            PayloadJson = JsonSerializer.Serialize(new
            {
                eventId = id,
                type,
                source = "integrations",
                schemaVersion = 1,
                entityId,
                entityVersion = version,
                occurredAt = now,
                originSyncConfigId,
                data
            })
        });
    }
}
