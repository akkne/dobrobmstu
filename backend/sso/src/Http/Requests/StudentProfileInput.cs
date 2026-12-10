using Sso.Application;

namespace Sso.Http.Requests;

public sealed record StudentProfileInput(string? FullName, string? Group, string? StudentIdNumber, string? StudyMode)
{
    public StudentProfileDraft ToDraft() => new(FullName, Group, StudentIdNumber, StudyMode);
}
