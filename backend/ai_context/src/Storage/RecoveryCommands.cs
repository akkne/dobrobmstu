using AiContext.Events;
using AiContext.Library;
using AiContext.Search;
using Microsoft.EntityFrameworkCore;

namespace AiContext.Storage;

public static class RecoveryCommands
{
    public static async Task<bool> RunAsync(string[] args, IServiceProvider services, CancellationToken ct)
    {
        var db = services.GetRequiredService<ContextDb>();
        await db.Database.MigrateAsync(ct);
        if (args is ["reindex"])
        {
            await IndexQueue.ReplayAsync(db, services.GetRequiredService<TimeProvider>(), ct);
            return true;
        }
        if (args.FirstOrDefault() == "import-library")
        {
            if (args.Length != 2 || new FileInfo(args[1]).Length > 2_097_152)
                throw new InvalidOperationException("Usage: import-library JSON_FILE (up to 2 MiB)");
            await using var input = File.OpenRead(args[1]);
            var count = await services.GetRequiredService<LibraryCatalog>().ImportAsync(input, ct);
            Console.WriteLine($"Catalog versions imported: {count}");
            return true;
        }
        if (args.FirstOrDefault() != "replay-rejection") return false;
        if (args.Length != 4 || !int.TryParse(args[2], out var partition) || !long.TryParse(args[3], out var offset))
            throw new InvalidOperationException("Usage: replay-rejection TOPIC PARTITION OFFSET");
        var rejected = await db.Rejected.AsNoTracking().SingleOrDefaultAsync(x => x.Topic == args[1] && x.Partition == partition && x.Offset == offset, ct)
            ?? throw new InvalidOperationException("Rejection not found");
        var delivery = services.GetRequiredService<RejectionArchive>().Open(rejected);
        await services.GetRequiredService<IEventSink>().StoreAsync(delivery, ct);
        if (!await db.Rejected.AnyAsync(x => x.Topic == args[1] && x.Partition == partition && x.Offset == offset && x.ResolvedAt != null, ct))
            throw new InvalidOperationException("Original delivery still rejected. Inspect Rejected.Reason.");
        return true;
    }
}
