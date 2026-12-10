namespace PersonalPlanner;

public sealed class PlannerError(int status, string code, string english, string russian, object? details = null) : Exception(english)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
    public string Russian { get; } = russian;
    public object? Details { get; } = details;

    public static PlannerError Invalid(string field) => new(400, "validation_error", $"Invalid field '{field}'.", $"Некорректное поле «{field}».");
    public static PlannerError Hidden() => new(404, "not_found", "Record unavailable.", "Запись недоступна.");
    public static PlannerError Session() => new(401, "unauthorized", "Sign in again.", "Войдите снова.");
    public static PlannerError Forbidden() => new(403, "forbidden", "Publication permission required.", "Требуются полномочия для публикации.");
    public static PlannerError TeacherRequired() => new(403, "forbidden", "Teacher role required.", "Требуется роль преподавателя.");
    public static PlannerError Unavailable() => new(503, "owner_unavailable", "Data source unavailable.", "Источник данных недоступен.");
    public static PlannerError Stale() => new(409, "revision_conflict", "Read the current revision.", "Прочитайте актуальную версию.");
    public static PlannerError Conflict(object details) => new(409, "slot_conflict", "The interval is no longer available.", "Интервал больше недоступен.", details);
}
