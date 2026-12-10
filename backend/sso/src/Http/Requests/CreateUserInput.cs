using Sso.Domain;

namespace Sso.Http.Requests;

public sealed record CreateUserInput(string Email, string DisplayName, string Password, Role Role, string? LeadGroupId = null);
