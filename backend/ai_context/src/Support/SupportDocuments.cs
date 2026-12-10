using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace AiContext.Support;

internal static class SupportDocuments
{
    internal static void MapSupportDocuments(this WebApplication app)
    {
        var key = app.Configuration["SupportDocuments:ApiKey"];
        if (string.IsNullOrEmpty(key)) return;
        if (key.Length < 32 || !key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'))
            throw new InvalidOperationException("Check SupportDocuments__ApiKey");

        var keyHash = SHA256.HashData(Encoding.UTF8.GetBytes(key));
        using var stream = typeof(SupportDocuments).Assembly.GetManifestResourceStream("SupportDocuments.json")
            ?? throw new InvalidOperationException("Support documents are missing.");
        var catalog = JsonSerializer.Deserialize<SupportDocument[]>(stream, JsonSerializerOptions.Web)
            ?? throw new InvalidOperationException("Support documents are invalid.");

        app.MapGet("/internal/v1/context/support-documents/{service}", (string service, HttpContext http) =>
        {
            http.Response.Headers.CacheControl = "no-store";
            var supplied = http.Request.Headers["X-Support-Documents-Key"];
            if (supplied.Count != 1 || !CryptographicOperations.FixedTimeEquals(keyHash,
                SHA256.HashData(Encoding.UTF8.GetBytes(supplied[0] ?? "")))) return Results.Unauthorized();
            var documents = catalog.Where(document => document.Service == service).ToArray();
            return documents.Length == 0 ? Results.NotFound() : Results.Ok(new { documents });
        });
    }
}
