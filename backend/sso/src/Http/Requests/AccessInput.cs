using Sso.Domain;

namespace Sso.Http.Requests;

public sealed record AccessInput(Role? Role, bool? Disabled, string? LeadGroupId = null);
