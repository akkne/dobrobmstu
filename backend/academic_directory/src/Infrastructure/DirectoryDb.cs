namespace AcademicDirectory.Infrastructure;

public sealed class DirectoryDb(DbContextOptions<DirectoryDb> options) : DbContext(options)
{
    public DbSet<StudyGroup> Groups => Set<StudyGroup>();
    public DbSet<Person> People => Set<Person>();
    public DbSet<Student> Students => Set<Student>();
    public DbSet<Teacher> Teachers => Set<Teacher>();
    public DbSet<Room> Rooms => Set<Room>();
    public DbSet<Offering> Offerings => Set<Offering>();
    public DbSet<OfferingGroup> OfferingGroups => Set<OfferingGroup>();
    public DbSet<Enrollment> Enrollments => Set<Enrollment>();
    public DbSet<Subgroup> Subgroups => Set<Subgroup>();
    public DbSet<Membership> Memberships => Set<Membership>();
    public DbSet<SubgroupMembership> SubgroupMemberships => Set<SubgroupMembership>();
    public DbSet<TeachingAssignment> Assignments => Set<TeachingAssignment>();
    public DbSet<GroupRole> Roles => Set<GroupRole>();
    public DbSet<Grade> Grades => Set<Grade>();
    public DbSet<GradeImport> Imports => Set<GradeImport>();
    public DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();
    public DbSet<PublisherLock> PublisherLocks => Set<PublisherLock>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<OfferingGroup>().HasKey(x => new { x.OfferingId, x.GroupId });
        model.Entity<Enrollment>().HasKey(x => new { x.OfferingId, x.StudentProfileId });
        model.Entity<Person>().HasIndex(x => x.AccountId).IsUnique();
        model.Entity<Grade>().HasIndex(x => new { x.StudentProfileId, x.OfferingId, x.AssessmentId }).IsUnique();
        model.Entity<Grade>().HasIndex(x => new { x.LessonId, x.OfferingId, x.StudentProfileId, x.AssessmentKind }).IsUnique();
        model.Entity<GradeImport>().HasIndex(x => new { x.AccountId, x.Key }).IsUnique();
        model.Entity<OutboxMessage>().HasIndex(x => new { x.EntityType, x.EntityId, x.EntityVersion }).IsUnique();
        model.Entity<OutboxMessage>().HasIndex(x => new { x.PublishedAt, x.OccurredAt });
        model.Entity<PublisherLock>().HasData(new PublisherLock(1, Guid.Empty));
        model.Entity<Student>().HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Teacher>().HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Teacher>().HasOne<Room>().WithMany().HasForeignKey(x => x.OfficeRoomId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<OfferingGroup>().HasOne<Offering>().WithMany().HasForeignKey(x => x.OfferingId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<OfferingGroup>().HasOne<StudyGroup>().WithMany().HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Enrollment>().HasOne<Offering>().WithMany().HasForeignKey(x => x.OfferingId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Enrollment>().HasOne<Student>().WithMany().HasForeignKey(x => x.StudentProfileId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Subgroup>().HasOne<StudyGroup>().WithMany().HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Subgroup>().HasOne<Offering>().WithMany().HasForeignKey(x => x.OfferingId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Membership>().HasOne<Student>().WithMany().HasForeignKey(x => x.StudentProfileId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Membership>().HasOne<StudyGroup>().WithMany().HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<SubgroupMembership>().HasOne<Student>().WithMany().HasForeignKey(x => x.StudentProfileId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<SubgroupMembership>().HasOne<Subgroup>().WithMany().HasForeignKey(x => x.SubgroupId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<TeachingAssignment>().HasOne<Teacher>().WithMany().HasForeignKey(x => x.TeacherId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<TeachingAssignment>().HasOne<Offering>().WithMany().HasForeignKey(x => x.OfferingId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<TeachingAssignment>().HasOne<Subgroup>().WithMany().HasForeignKey(x => x.SubgroupId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<GroupRole>().HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<GroupRole>().HasOne<StudyGroup>().WithMany().HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Grade>().HasOne<Student>().WithMany().HasForeignKey(x => x.StudentProfileId).OnDelete(DeleteBehavior.Restrict);
        model.Entity<Grade>().HasOne<Offering>().WithMany().HasForeignKey(x => x.OfferingId).OnDelete(DeleteBehavior.Restrict);
    }
}
