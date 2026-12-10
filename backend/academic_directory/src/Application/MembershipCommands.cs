namespace AcademicDirectory.Application;

public sealed class MembershipCommands(DirectoryDb db, EventJournal journal, Actor actor)
{
    private static string NewId(string? id) => Rules.Id(id ?? Guid.NewGuid().ToString());

    public async Task<string> JoinAsync(MembershipInput input, CancellationToken ct)
    {
        Rules.Period(input.ValidFrom, input.ValidToExclusive);
        var id = NewId(input.Id);
        if (await db.Memberships.AnyAsync(x => x.StudentProfileId == input.StudentProfileId &&
            (input.ValidToExclusive == null || x.ValidFrom < input.ValidToExclusive) &&
            (x.ValidToExclusive == null || input.ValidFrom < x.ValidToExclusive), ct)) throw DirectoryError.Conflict();
        db.Memberships.Add(new(id, input.StudentProfileId, input.GroupId, input.ValidFrom, input.ValidToExclusive));
        await MembershipChangedAsync(id, input.GroupId, input.ValidFrom, ct);
        return id;
    }

    private Task MembershipChangedAsync(string id, string group, DateOnly effectiveOn, CancellationToken ct) =>
        journal.AppendAsync("GroupMembershipChanged", "membership", id, new { groupIds = new[] { group }, effectiveOn }, ct);

    private IQueryable<Membership> Covering(string groupId, DateOnly start, DateOnly? end) =>
        db.Memberships.Where(x => x.GroupId == groupId && x.ValidFrom <= start &&
            (x.ValidToExclusive == null || end != null && x.ValidToExclusive >= end));

    public async Task<string> JoinSubgroupAsync(SubgroupMembershipInput input, CancellationToken ct)
    {
        Rules.Period(input.ValidFrom, input.ValidToExclusive);
        var id = NewId(input.Id);
        var subgroup = await db.Subgroups.FindAsync([input.SubgroupId], ct) ?? throw DirectoryError.Invalid("subgroupId");
        if (!await Covering(subgroup.GroupId, input.ValidFrom, input.ValidToExclusive).AnyAsync(x => x.StudentProfileId == input.StudentProfileId, ct))
            throw DirectoryError.Conflict();
        if (await db.SubgroupMemberships.AnyAsync(x => x.StudentProfileId == input.StudentProfileId &&
            db.Subgroups.Any(s => s.Id == x.SubgroupId && s.OfferingId == subgroup.OfferingId) &&
            (x.ValidToExclusive == null || x.ValidToExclusive > input.ValidFrom) &&
            (input.ValidToExclusive == null || input.ValidToExclusive > x.ValidFrom), ct)) throw DirectoryError.Conflict();
        db.SubgroupMemberships.Add(new(id, input.StudentProfileId, input.SubgroupId, input.ValidFrom, input.ValidToExclusive));
        await journal.AppendAsync("SubgroupMembershipChanged", "subgroupMembership", id, new { groupIds = new[] { subgroup.GroupId }, subgroupId = subgroup.Id, effectiveOn = input.ValidFrom }, ct);
        return id;
    }

    public async Task LeaveSubgroupAsync(string id, DateOnly effectiveOn, CancellationToken ct)
    {
        var membership = await db.SubgroupMemberships.FindAsync([id], ct) ?? throw DirectoryError.Missing();
        if (!Rules.Active(membership.ValidFrom, membership.ValidToExclusive, effectiveOn)) throw DirectoryError.Conflict();
        var group = await db.Subgroups.Where(s => s.Id == membership.SubgroupId).Select(s => s.GroupId).SingleAsync(ct);
        db.Entry(membership).CurrentValues.SetValues(membership with { ValidToExclusive = effectiveOn });
        await journal.AppendAsync("SubgroupMembershipChanged", "subgroupMembership", id,
            new { groupIds = new[] { group }, membership.SubgroupId, effectiveOn }, ct);
    }

    public async Task<string> GrantAsync(RoleInput input, CancellationToken ct)
    {
        Rules.Period(input.ValidFrom, input.ValidToExclusive);
        var id = NewId(input.Id);
        if (input.Role != "headman") throw DirectoryError.Invalid("role");
        if (!await Covering(input.GroupId, input.ValidFrom, input.ValidToExclusive)
            .AnyAsync(m => db.Students.Any(s => s.Id == m.StudentProfileId && s.PersonId == input.PersonId), ct)) throw DirectoryError.Conflict();
        db.Roles.Add(new(id, input.PersonId, input.GroupId, input.Role, input.ValidFrom, input.ValidToExclusive, actor.Id));
        await journal.AppendAsync("GroupRoleGranted", "groupRole", id, new { groupIds = new[] { input.GroupId }, effectiveOn = input.ValidFrom }, ct);
        return id;
    }

    public async Task RevokeAsync(string id, DateOnly effectiveOn, CancellationToken ct)
    {
        var role = await db.Roles.FindAsync([id], ct) ?? throw DirectoryError.Missing();
        if (!Rules.Active(role.ValidFrom, role.ValidToExclusive, effectiveOn)) throw DirectoryError.Conflict();
        db.Entry(role).CurrentValues.SetValues(role with { ValidToExclusive = effectiveOn });
        await journal.AppendAsync("GroupRoleRevoked", "groupRole", id, new { groupIds = new[] { role.GroupId }, effectiveOn }, ct);
    }

    public async Task<string> TransferAsync(TransferInput input, CancellationToken ct)
    {
        var day = input.EffectiveOn;
        var old = await db.Memberships.SingleOrDefaultAsync(x => x.StudentProfileId == input.StudentProfileId && x.GroupId == input.FromGroupId &&
            x.ValidFrom < day && (x.ValidToExclusive == null || day < x.ValidToExclusive), ct);
        if (old == null || input.FromGroupId == input.ToGroupId) throw DirectoryError.Conflict();
        if (!await db.Groups.AnyAsync(x => x.Id == input.ToGroupId, ct)) throw DirectoryError.Invalid("toGroupId");
        var previousEnd = old.ValidToExclusive;
        var next = new Membership(NewId(null), input.StudentProfileId, input.ToGroupId, day, previousEnd);
        db.Entry(old).CurrentValues.SetValues(old with { ValidToExclusive = day });
        db.Memberships.Add(next);
        await MembershipChangedAsync(old.Id, old.GroupId, day, ct);
        await MembershipChangedAsync(next.Id, next.GroupId, day, ct);

        var student = await db.Students.SingleAsync(x => x.Id == input.StudentProfileId, ct);
        var children = await db.SubgroupMemberships.Where(x => x.StudentProfileId == student.Id &&
            db.Subgroups.Any(s => s.Id == x.SubgroupId && s.GroupId == old.GroupId) &&
            (previousEnd == null || x.ValidFrom < previousEnd) &&
            (x.ValidToExclusive == null || x.ValidToExclusive > day)).ToListAsync(ct);
        foreach (var child in children)
        {
            db.Entry(child).CurrentValues.SetValues(child with { ValidToExclusive = child.ValidFrom > day ? child.ValidFrom : day });
            await journal.AppendAsync("SubgroupMembershipChanged", "subgroupMembership", child.Id, new { groupIds = new[] { old.GroupId }, child.SubgroupId, effectiveOn = day }, ct);
        }
        var roles = await db.Roles.Where(x => x.PersonId == student.PersonId && x.GroupId == old.GroupId &&
            (previousEnd == null || x.ValidFrom < previousEnd) &&
            (x.ValidToExclusive == null || x.ValidToExclusive > day)).ToListAsync(ct);
        foreach (var role in roles)
        {
            db.Entry(role).CurrentValues.SetValues(role with { ValidToExclusive = role.ValidFrom > day ? role.ValidFrom : day });
            await journal.AppendAsync("GroupRoleRevoked", "groupRole", role.Id, new { groupIds = new[] { old.GroupId }, effectiveOn = day }, ct);
        }
        return next.Id;
    }
}
