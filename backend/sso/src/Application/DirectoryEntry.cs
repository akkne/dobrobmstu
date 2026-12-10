using Sso.Domain;

namespace Sso.Application;

public sealed record DirectoryEntry(
    Guid Id,
    string FullName,
    string DisplayName,
    Role Role,
    string? GroupId,
    string? GroupName,
    string? LeadGroupId,
    string? StudyMode,
    string? ContactEmail,
    string? Avatar)
{
    public static DirectoryEntry From(Account account) => new(
        account.Id,
        account.StudentFullName ?? account.DisplayName,
        account.DisplayName,
        account.Role,
        account.StudentGroupId ?? account.LeadGroupId,
        account.StudentGroupName ?? account.LeadGroupId,
        account.LeadGroupId,
        account.StudyMode,
        account.ContactEmail,
        account.Avatar);
}
