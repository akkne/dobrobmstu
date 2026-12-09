using Microsoft.EntityFrameworkCore;

namespace LiveLectures.Tests;

// The previous schema had no preparation timestamp.
internal sealed class PreviousRoomDb(DbContextOptions<PreviousRoomDb> options) : DbContext(options)
{
    internal DbSet<LiveRoom> Rooms => Set<LiveRoom>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        builder.Entity<LiveRoom>().ToTable("LiveRooms").Ignore(r => r.PreparedAt);
    }
}
