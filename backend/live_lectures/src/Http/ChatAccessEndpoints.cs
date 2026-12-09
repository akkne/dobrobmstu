namespace LiveLectures;

public static class ChatAccessEndpoints
{
    internal const string Prefix = "/internal/chat-access";

    public static void MapChatAccess(this WebApplication app) =>
        app.MapMethods(Prefix + "/{roomId:guid}", ["GET", "POST"],
            (HttpContext context, Guid roomId, IRoomAccess access, CancellationToken ct) => access.RequireAsync(context, roomId, ct));
}
