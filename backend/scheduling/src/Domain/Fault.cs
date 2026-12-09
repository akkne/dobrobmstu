namespace Scheduling.Domain;

public sealed class Fault(int status, string code, string ru, string en) : Exception(en)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
    public string Russian { get; } = ru;

    public static Fault Invalid() => new(400, "invalid_input", "Проверьте параметры запроса.", "Check the request parameters.");
    public static Fault Session() => new(401, "invalid_session", "Требуется действующая сессия.", "A valid session is required.");
    public static Fault Forbidden() => new(403, "forbidden", "Недостаточно прав.", "Insufficient permission.");
    public static Fault Hidden() => new(404, "not_found", "Объект не найден.", "Object not found.");
    public static Fault Stale() => new(409, "revision_conflict", "Состояние объекта изменилось.", "The object has changed.");
    public static Fault Busy() => new(409, "room_unavailable", "Аудитория занята в выбранное время.", "The room is occupied during the requested interval.");
    public static Fault Duplicate() => new(409, "idempotency_conflict", "Ключ использован для другой команды.", "The key was used for another command.");
    public static Fault Down() => new(503, "owner_unavailable", "Источник данных недоступен.", "The data owner is unavailable.");
}
