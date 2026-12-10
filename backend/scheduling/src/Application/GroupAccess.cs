namespace Scheduling.Application;

public sealed record GroupAccess(bool CanRead, bool CanPublish, string[] SubgroupIds)
{
    public bool Includes(string[] subgroups, Actor actor) => CanRead &&
        (actor.IsAdmin || subgroups.Length == 0 || subgroups.Intersect(SubgroupIds, StringComparer.Ordinal).Any());
}
