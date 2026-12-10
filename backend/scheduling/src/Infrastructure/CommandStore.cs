using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Scheduling.Application;
using Scheduling.Domain;

namespace Scheduling.Infrastructure;

public sealed class CommandStore(SchedulingDb db) : ICommands
{
    public async Task<CommandResult> RunAsync(Actor actor, string key, string operation, object input, Func<Task<CommandResult>> change, CancellationToken ct)
    {
        if (key.Length is < 1 or > 128 || key.Any(c => c < '!' || c > '~' || c == ',')) throw Fault.Invalid();
        var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(operation + "\n" + JsonSerializer.Serialize(input, CommandResult.Options))));
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.LockAsync("commands", ct);
        var receipt = await db.Receipts.FindAsync([actor.Id, key], ct);
        if (receipt != null)
        {
            if (fingerprint != receipt.Fingerprint) throw Fault.Duplicate();
            return new(receipt.Status, receipt.Json, receipt.IsError);
        }
        var result = await change();
        db.Receipts.Add(new CommandReceipt { Actor = actor.Id, Key = key, Fingerprint = fingerprint, Status = result.Status, Json = result.Json, IsError = result.IsError });
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return result;
    }
}
