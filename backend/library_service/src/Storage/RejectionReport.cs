using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;

namespace LibraryService.Storage;

internal sealed class RejectionReport(LibraryDb db, TimeProvider clock, ILogger<RejectionReport> log)
{
    public async Task AddAsync(string file, string? id, string hash, string reason, CancellationToken ct)
    {
        var key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{file}\n{hash}\n{reason}")));
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.LockAsync(CatalogGate.Writer, ct);
        if (await db.Rejections.FindAsync([key], ct) != null) return;
        db.Rejections.Add(new() { Key = key, File = file, CardId = id, Reason = reason, RecordedAt = clock.GetUtcNow() });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        log.LogWarning("Catalog card rejected from {File} for {CardId}: {Reason}", file, id, reason);
    }
}
