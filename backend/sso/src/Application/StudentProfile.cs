using Sso.Domain;

namespace Sso.Application;

public sealed record StudentProfile(string FullName, string GroupId, string GroupName, string StudentIdNumber, string StudyMode)
{
    public static StudentProfile? From(Account account) => account is
    {
        StudentFullName: { } fullName,
        StudentGroupId: { } groupId,
        StudentGroupName: { } groupName,
        StudentIdNumber: { } studentIdNumber,
        StudyMode: { } studyMode
    } ? new(fullName, groupId, groupName, studentIdNumber, studyMode) : null;
}
