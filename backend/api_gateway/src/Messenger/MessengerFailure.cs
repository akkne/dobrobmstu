namespace ApiGateway.Messenger;

internal sealed class MessengerFailure(int status, string code, string russian, string english) : Exception(code)
{
    internal int Status { get; } = status;
    internal string Code { get; } = code;
    internal string LocalizedMessage(string language) => language == "en" ? english : russian;

    internal static MessengerFailure InvalidInput() => new(400, "invalid_input", "Проверьте параметры команды.", "Check the command parameters.");
    internal static MessengerFailure Unauthorized() => new(401, "unauthorized", "Требуется вход.", "Sign in to continue.");
    internal static MessengerFailure SsoUnavailable() => new(503, "sso_unavailable", "Сервис учётных записей недоступен.", "The account service is unavailable.");
    internal static MessengerFailure BrokerUnavailable() => new(503, "broker_unavailable", "Брокер сообщений недоступен.", "The message broker is unavailable.");
}
