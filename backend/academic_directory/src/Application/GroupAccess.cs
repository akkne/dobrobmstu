namespace AcademicDirectory.Application;

public sealed record GroupAccess(bool CanRead, bool CanPublish, string[] SubgroupIds);
