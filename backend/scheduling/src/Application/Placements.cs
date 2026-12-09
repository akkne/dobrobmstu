using Microsoft.EntityFrameworkCore;
using Scheduling.Domain;
using Scheduling.Infrastructure;

namespace Scheduling.Application;

public sealed class Placements(SchedulingDb db, IOwners owners)
{
    public async Task<RoomCard> RefreshRoomAsync(string id, CancellationToken ct)
    {
        var card = await owners.RoomAsync(id, ct);
        var stored = await db.Rooms.FindAsync([id], ct);
        if (stored == null) db.Rooms.Add(card);
        else db.Entry(stored).CurrentValues.SetValues(card);
        return card;
    }

    public async Task<bool> IsOccupiedAsync(string roomId, Interval time, string? exceptLesson, CancellationToken ct) =>
        await db.Lessons.AnyAsync(x => x.RoomId == roomId && x.Id != exceptLesson && x.Status == "scheduled" &&
            x.StartsAt < time.End && time.Start < x.EndsAt, ct) ||
        await db.Requests.AnyAsync(x => x.RoomId == roomId && x.Kind == "booking" && x.Status == "approved" &&
            x.StartsAt < time.End && time.Start < x.EndsAt, ct);

    public async Task<bool> VisibleAsync(Lesson lesson, Actor actor, CancellationToken ct)
    {
        foreach (var group in lesson.GroupIds)
        {
            try
            {
                if ((await owners.AccessAsync(group, ct)).Includes(lesson.SubgroupIds, actor)) return true;
            }
            catch (Fault error) when (error.Status == 404)
            {
                // A shared lecture can also belong to a group visible to this user.
            }
        }
        return false;
    }
}
