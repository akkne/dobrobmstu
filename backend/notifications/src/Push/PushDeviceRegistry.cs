using Microsoft.EntityFrameworkCore;
using Npgsql;
using Notifications.Infrastructure;

namespace Notifications.Push;

internal sealed class PushDeviceRegistry(NotificationDatabase db, TimeProvider clock)
{
    public async Task<DateTimeOffset?> RegisterAsync(Guid id, Guid user, PushDeviceInput input, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var device = await db.PushDevices.SingleOrDefaultAsync(d => d.Id == id, ct);
        if (device == null)
        {
            device = new PushDevice { Id = id, Token = input.Token!, Platform = input.Platform!, Language = input.Language! };
            db.PushDevices.Add(device);
        }
        if (device.UserId != user || device.ExpiresAt <= now)
            device.RegisteredAt = now;
        device.UserId = user;
        device.Token = input.Token!;
        device.Language = input.Language!;
        device.Platform = input.Platform!;
        device.Sound = input.Sound;
        device.ExpiresAt = now.AddDays(30);

        try
        {
            await db.SaveChangesAsync(ct);
            return device.ExpiresAt;
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return null;
        }
    }

    public Task<int> UnlinkAsync(Guid user, Guid? id, CancellationToken ct) =>
        db.PushDevices.Where(device => device.UserId == user && (id == null || device.Id == id))
            .ExecuteDeleteAsync(ct);
}
