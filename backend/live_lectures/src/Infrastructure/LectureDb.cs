using Microsoft.EntityFrameworkCore;

namespace LiveLectures;

public sealed class LectureDb(DbContextOptions<LectureDb> options) : DbContext(options)
{
    public DbSet<LiveRoom> LiveRooms => Set<LiveRoom>();
    public DbSet<RoomMember> RoomMembers => Set<RoomMember>();
    public DbSet<AccessChange> AccessChanges => Set<AccessChange>();
    public DbSet<ControllerLock> ControllerLocks => Set<ControllerLock>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var rooms = model.Entity<LiveRoom>();
        rooms.HasIndex(r => r.HostUserId).IsUnique().HasFilter("\"State\" IN ('live','ending')");
        rooms.ToTable(t =>
        {
            t.HasCheckConstraint("CK_LiveRooms_State", "\"State\" IN ('prepared','live','ending','ended')");
            t.HasCheckConstraint("CK_LiveRooms_Timestamps",
                "(\"PreparedAt\" IS NOT NULL OR \"StartedAt\" IS NOT NULL) AND " +
                "(\"StartedAt\" IS NULL) = (\"HostDeadlineAt\" IS NULL) AND " +
                "(\"State\" <> 'prepared' OR \"StartedAt\" IS NULL) AND " +
                "(\"State\" NOT IN ('live','ending') OR \"StartedAt\" IS NOT NULL)");
            t.HasCheckConstraint("CK_LiveRooms_EndedAt", "(\"State\" = 'ended') = (\"EndedAt\" IS NOT NULL)");
        });
        rooms.Property(r => r.Title).HasMaxLength(160);
        rooms.Property(r => r.HostDisplayName).HasMaxLength(100);
        var members = model.Entity<RoomMember>();
        members.HasKey(m => new { m.RoomId, m.UserId });
        members.HasIndex(m => new { m.RoomId, m.AdmissionId }).IsUnique();
        members.HasIndex(m => new { m.RoomId, m.State, m.ExpiresAt });
        members.HasOne<LiveRoom>().WithMany().HasForeignKey(m => m.RoomId);
        members.ToTable(t =>
        {
            t.HasCheckConstraint("CK_RoomMembers_Role", "\"Role\" IN ('host','listener')");
            t.HasCheckConstraint("CK_RoomMembers_State", "\"State\" IN ('present','left','removing','removed')");
        });
        members.Property(m => m.DisplayName).HasMaxLength(100);
        var changes = model.Entity<AccessChange>();
        changes.HasKey(c => new { c.RoomId, c.Revision });
        changes.HasOne<LiveRoom>().WithMany().HasForeignKey(c => c.RoomId);
        changes.ToTable(t => t.HasCheckConstraint("CK_AccessChanges_Kind", "\"Kind\" IN ('remove','leave','expire','end')"));
        model.Entity<ControllerLock>().HasData(new ControllerLock { Id = 1 });
    }
}
