using SupportService.Domain;

namespace SupportService.Application;

internal sealed record WorkEvent(int Revision, string Action, Guid? ActorId, string? Text, string? Value, DateTimeOffset CreatedAt)
{
    internal static WorkEvent From(WorkEntry entry, bool staff) =>
        new(entry.Revision, entry.Action, staff ? entry.ActorId : null, entry.Text, staff ? entry.Value : null, entry.CreatedAt);
}
