namespace Sso.Http;

internal static class ApiRoutes
{
    internal const string Api = "/api/v1";
    internal const string Users = "/users";
    internal const string Session = "/session";
    internal const string Refresh = "/session/refresh";
    internal const string TelegramPasswordReset = "/password/telegram";
    internal const string ResendEmail = "/email/resend";
    internal const string ResetPassword = "/password/reset";
    internal const string ConfirmEmail = "/email/confirm";
    internal const string MyProfile = "/users/me";
    internal const string UsersDirectory = "/users/directory";
    internal const string MyStudentProfile = MyProfile + "/student-profile";
    internal const string Sessions = "/sessions";
    internal const string ChangePassword = "/password/change";
    internal const string AdminUsers = "/admin/users";
    internal const string ById = "/{id:guid}";
    internal const string Readiness = "/health/ready";
}
