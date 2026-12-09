using Microsoft.AspNetCore.Http.Features;

namespace LiveLectures.Media;

public static class MediaEndpoints
{
    public static IServiceCollection AddMedia(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<MediaOptions>().Bind(configuration.GetSection("Media"))
            .Validate(o => Uri.TryCreate(o.Janus, UriKind.Absolute, out var url) && url.Scheme is "http" or "https", "Invalid Media:Janus")
            .Validate(o => o.TurnSecret.Length >= 16, "Media:TurnSecret requires at least 16 characters")
            .Validate(o => Uri.CheckHostName(o.TurnHost) != UriHostNameType.Unknown, "Invalid Media:TurnHost")
            .ValidateOnStart();
        services.AddHttpClient("janus", client => client.Timeout = TimeSpan.FromSeconds(50)).RemoveAllLoggers();
        services.AddSingleton<MediaRooms>();
        services.AddSingleton<IMediaControl>(s => s.GetRequiredService<MediaRooms>());
        services.AddHostedService(s => s.GetRequiredService<MediaRooms>());
        return services;
    }

    public static WebApplication MapMedia(this WebApplication app)
    {
        const string path = "/api/v1/live-rooms/{roomId:guid}/connections/{connectionId:guid}";
        app.MapPut(path, (HttpContext http, Guid roomId, Guid connectionId, IRoomAccess access, MediaRooms rooms) => RunAsync("reserve", http, roomId, connectionId, access, rooms));
        app.MapPut(path + "/lease", (HttpContext http, Guid roomId, Guid connectionId, IRoomAccess access, MediaRooms rooms) => RunAsync("lease", http, roomId, connectionId, access, rooms));
        app.MapPut(path + "/description", (HttpContext http, Guid roomId, Guid connectionId, IRoomAccess access, MediaRooms rooms) => RunAsync("description", http, roomId, connectionId, access, rooms));
        app.MapDelete(path, (HttpContext http, Guid roomId, Guid connectionId, IRoomAccess access, MediaRooms rooms) => RunAsync("delete", http, roomId, connectionId, access, rooms));
        return app;
    }

    private static async Task<IResult> RunAsync(string operation, HttpContext http, Guid room, Guid connection, IRoomAccess access, MediaRooms rooms)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(http.RequestAborted);
        deadline.CancelAfter(TimeSpan.FromSeconds(10));
        var ct = deadline.Token;
        try
        {
            var owner = await access.RequireAsync(http, room, ct);
            AudioDescription? description = null;
            if (operation == "description")
            {
                if (http.Request.ContentLength > 131072) throw new LiveException(413, "payload_too_large");
                var limit = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
                if (limit is { IsReadOnly: false }) limit.MaxRequestBodySize = 131072;
                description = await http.Request.ReadFromJsonAsync<AudioDescription>(ct) ?? throw new LiveException(400, "invalid_input");
            }
            return await rooms.RunAsync(operation, connection, owner, description, () => access.RequireAsync(http, room, ct), ct);
        }
        catch (System.Text.Json.JsonException) { throw new LiveException(400, "invalid_input"); }
        catch (HttpRequestException) { throw new LiveException(503, "media_unavailable"); }
        catch (OperationCanceledException) when (!http.RequestAborted.IsCancellationRequested) { throw new LiveException(503, "media_unavailable"); }
        catch (LiveException e) when (e.Code == "publisher_unavailable") { http.Response.Headers.RetryAfter = "2"; throw; }
    }
}
