using System.Text.Json;
using AiContext.Library;
using LibraryService.Catalog;
using Microsoft.EntityFrameworkCore;

namespace LibraryService.Storage;

internal static class CatalogCommands
{
    public static async Task<int?> RunAsync(string[] args, IServiceProvider services, CancellationToken ct)
    {
        var db = services.GetRequiredService<LibraryDb>();
        await db.Database.MigrateAsync(ct);
        if (args is ["revoke", var id] && LibraryRecordRules.BmstuId(id))
        {
            var revoked = await services.GetRequiredService<ICatalogWriter>().RevokeAsync(id, ct);
            if (!revoked) Console.Error.WriteLine($"Book not found ({id})");
            return revoked ? 0 : 1;
        }
        if (args is ["import-report"])
        {
            var imported = await db.Books.CountAsync(ct);
            var withdrawn = await db.Books.CountAsync(x => x.Withdrawn, ct);
            var pending = await db.Outbox.CountAsync(x => x.PublishedAt == null, ct);
            var oldest = await db.Outbox.Where(x => x.PublishedAt == null).MinAsync(x => (DateTimeOffset?)x.OccurredAt, ct);
            var rejected = await db.Rejections.OrderBy(x => x.RecordedAt).Select(x => new
            {
                x.File,
                x.CardId,
                x.Reason,
                x.RecordedAt
            }).ToListAsync(ct);
            Console.WriteLine(JsonSerializer.Serialize(new { imported, withdrawn, pending, oldest, rejected },
                JsonSerializerOptions.Web));
            return 0;
        }
        if (args.FirstOrDefault() is "revoke" or "import-report")
        {
            Console.Error.WriteLine("Usage: revoke bmstu-ID | import-report");
            return 2;
        }
        return null;
    }
}
