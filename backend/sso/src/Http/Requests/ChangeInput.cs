namespace Sso.Http.Requests;

public sealed record ChangeInput(string CurrentPassword, string NewPassword);
