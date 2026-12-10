namespace PersonalPlanner;

public sealed record GroupAccess(bool CanRead, bool CanPublish, string[] SubgroupIds);
