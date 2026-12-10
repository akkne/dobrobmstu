namespace Sso.Domain;

public sealed class Account
{
    public Guid Id { get; init; } = Guid.NewGuid();
    public required string Email { get; init; }
    public required string DisplayName { get; set; }
    public required string PasswordHash { get; set; }
    public Role Role { get; set; }
    public string? LeadGroupId { get; set; }
    public string? StudentFullName { get; set; }
    public string? StudentGroupId { get; set; }
    public string? StudentGroupName { get; set; }
    public string? StudentIdNumber { get; set; }
    public string? StudyMode { get; set; }
    public string? ContactEmail { get; set; }
    public string? Avatar { get; set; }
    public bool EmailVerified { get; set; }
    public bool Disabled { get; set; }
}
