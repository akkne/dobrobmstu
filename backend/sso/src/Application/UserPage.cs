namespace Sso.Application;

public sealed record UserPage(List<Profile> Items, Guid? NextCursor);
