namespace Sso.Http.Requests;

public sealed record ResetInput(string Token, string NewPassword);
