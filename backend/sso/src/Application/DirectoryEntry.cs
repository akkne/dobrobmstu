using Sso.Domain;

namespace Sso.Application;

public sealed record DirectoryEntry(Guid Id, string FullName, Role Role, string? GroupName,
    string? GroupId, string? LeadGroupId, string? StudyMode);
