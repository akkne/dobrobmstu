using Sso.Application;

namespace Sso.Tests;

internal sealed class StudyGroupCatalogStub : IStudyGroupCatalog
{
    public Task<StudyGroup?> ResolveAsync(string group, CancellationToken ct) => Task.FromResult(group switch
    {
        "иу5 – 12/4" => new StudyGroup("ИУ5-12/4", "ИУ5-12/4"),
        "иу5 − 12/5" => new StudyGroup("ИУ5-12/5", "ИУ5-12/5"),
        _ => null
    });
}
