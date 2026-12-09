namespace Sso.Domain;

public sealed class Account
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public required string Email { get; init; }
    public required string DisplayName { get; set; }
    public required string PasswordHash { get; set; }
    public Role Role { get; set; }
    public bool EmailVerified { get; set; }
    public bool Disabled { get; set; }
}
