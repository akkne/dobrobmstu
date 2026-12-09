namespace LiveLectures;

internal static class LiveMessages
{
    internal static string Get(string code, bool en)
    {
        var (ru, english) = code switch
        {
            "invalid_input" => ("Проверьте параметры запроса.", "Check the request parameters."),
            "forbidden" => ("Действие недоступно.", "Permission denied."),
            "unauthorized" => ("Войдите в портал.", "Sign in to the portal."),
            "not_found" => ("Объект не найден.", "Resource not found."),
            "invalid_invitation" => ("Приглашение недействительно.", "Invalid invitation."),
            "participant_removed" => ("Участник отключён.", "Participant removed."),
            "room_not_started" => ("Преподаватель ещё не начал эфир.", "The lecturer has not started the session yet."),
            "room_closed" => ("Эфир завершён.", "Room closed."),
            "room_full" => ("Все места заняты.", "Room is full."),
            "admission_exists" => ("Уже есть активный допуск.", "An admission is already active."),
            "admission_expired" => ("Срок допуска истёк.", "Admission expired."),
            "invite_changed" => ("Версия ссылки изменилась.", "Invitation version changed."),
            "active_room_exists" => ("Уже есть открытая комната.", "A room is already open."),
            "id_conflict" => ("Идентификатор уже использован.", "This identifier is already in use."),
            "chat_unavailable" => ("Чат временно недоступен.", "Chat is temporarily unavailable."),
            "message_conflict" => ("Под этим номером сохранён другой текст.", "Different text is stored for this message ID."),
            "concurrent_update" => ("Повторите запрос после обновления.", "Refresh and retry."),
            "identity_unavailable" => ("Сервис входа недоступен.", "The identity service is unavailable."),
            "media_unavailable" => ("Аудиосервис недоступен.", "Audio service unavailable."),
            "publisher_unavailable" => ("Ожидание преподавателя.", "Waiting for the presenter."),
            "payload_too_large" => ("Слишком большой запрос.", "Request body is too large."),
            "unsupported_media" => ("Формат медиа не поддерживается.", "Unsupported media."),
            "connection_exists" => ("Соединение уже открыто.", "A connection already exists."),
            "connection_expired" => ("Соединение истекло.", "Connection expired."),
            "negotiation_conflict" => ("Параметры соединения изменились.", "Connection parameters changed."),
            "rate_limited" => ("Повторите позже.", "Try again later."),
            _ => ("Сервис временно недоступен.", "Service temporarily unavailable.")
        };
        return en ? english : ru;
    }
}
