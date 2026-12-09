namespace LiveLectures;

public sealed record LiveProfile(Guid Id, string DisplayName, string Role, bool Disabled)
{
    public static LiveProfile Of(HttpContext context) => context.Features.Get<LiveProfile>() ?? throw new LiveException(401, "unauthorized");
}
