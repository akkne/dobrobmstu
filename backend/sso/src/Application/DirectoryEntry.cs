using Sso.Domain;

namespace Sso.Application;

public sealed record DirectoryEntry(Guid Id, string FullName, Role Role, string? GroupName);
