namespace Sso.Domain;

public sealed class Session
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public required Guid AccountId { get; init; }
    public required string AccessHash { get; set; }
    public required string RefreshHash { get; set; }
    public DateTimeOffset AccessUntil { get; set; }
    public DateTimeOffset RefreshUntil { get; init; }
}
