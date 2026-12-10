namespace Sso.Http.Requests;

public sealed record RegisterInput(string? Email, string? DisplayName, string? Password, StudentProfileInput? StudentProfile);
