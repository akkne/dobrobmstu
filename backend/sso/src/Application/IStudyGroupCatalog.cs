namespace Sso.Application;

public interface IStudyGroupCatalog
{
    Task<StudyGroup?> ResolveAsync(string group, CancellationToken ct);
}
