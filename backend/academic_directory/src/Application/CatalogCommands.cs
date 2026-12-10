namespace AcademicDirectory.Application;

public sealed class CatalogCommands(DirectoryDb db, EventJournal journal)
{
    public async Task<string> CreateGroupAsync(GroupInput input, CancellationToken ct)
    {
        var id = Rules.Id(input.Id);
        db.Groups.Add(new(id, Rules.Text(input.Name, "name"), input.Program, input.Unit));
        await journal.AppendAsync("GroupCreated", "group", id, new { groupIds = new[] { id } }, ct);
        return id;
    }

    private async Task<string> PersonAsync(string profileId, string? personId, Guid? account, string name, CancellationToken ct)
    {
        var id = Rules.Id(personId ?? profileId, "personId");
        var officialName = Rules.Text(name, "name");
        if (account == Guid.Empty) throw DirectoryError.Invalid("accountId");
        var person = await db.People.FindAsync([id], ct);
        if (person == null)
            db.People.Add(new(id, account, officialName));
        else if (person.AccountId != account || person.Name != officialName)
            throw DirectoryError.Conflict();
        return id;
    }

    public async Task<string> CreateProfileAsync(ProfileInput input, CancellationToken ct)
    {
        var id = Rules.Id(input.Id);
        var person = await PersonAsync(id, input.PersonId, input.AccountId, input.Name, ct);
        db.Students.Add(new(id, person));
        await journal.AppendAsync("StudentProfileCreated", "profile", id, new { }, ct);
        return id;
    }

    public async Task<string> CreateTeacherAsync(TeacherInput input, CancellationToken ct)
    {
        var id = Rules.Id(input.Id);
        var person = await PersonAsync(id, input.PersonId, input.AccountId, input.Name, ct);
        db.Teachers.Add(new(id, person, input.Department, input.OfficeRoomId, input.PublicContact));
        await journal.AppendAsync("TeacherCreated", "teacher", id, new { }, ct);
        return id;
    }

    public async Task<string> SaveRoomAsync(RoomInput input, bool update, CancellationToken ct)
    {
        var id = Rules.Id(input.Id);
        if (input.Capacity < 0) throw DirectoryError.Invalid("capacity");
        Room? existing = null;
        if (update)
            existing = await db.Rooms.FindAsync([id], ct) ?? throw DirectoryError.Missing();
        var equipment = input.Equipment ?? existing?.Equipment ?? [];
        if (equipment.Length > 20 || equipment.Any(tag => string.IsNullOrWhiteSpace(tag) || tag.Length > 100))
            throw DirectoryError.Invalid("equipment");
        var room = new Room(id, Rules.Text(input.Number, "number"), Rules.Text(input.Building, "building"), input.Capacity,
            equipment.Select(tag => tag.Trim()).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray());
        if (existing != null) db.Entry(existing).CurrentValues.SetValues(room);
        else db.Rooms.Add(room);
        await journal.AppendAsync("RoomUpdated", "room", id, new { roomId = id, room.Number, room.Building, room.Capacity }, ct);
        return id;
    }

    public async Task<string> CreateOfferingAsync(OfferingInput input, CancellationToken ct)
    {
        var id = Rules.Id(input.Id);
        var students = input.StudentProfileIds ?? [];
        if (input.GroupIds == null || input.GroupIds.Length + students.Length is 0 or > 200)
            throw DirectoryError.Invalid("groupIds");
        db.Offerings.Add(new(id, Rules.Text(input.Name, "name"), Rules.Id(input.TermId, "termId")));
        foreach (var group in input.GroupIds.Distinct())
            db.OfferingGroups.Add(new(id, Rules.Id(group, "groupIds")));
        foreach (var student in students.Distinct())
            db.Enrollments.Add(new(id, Rules.Id(student, "studentProfileIds")));
        await journal.AppendAsync("OfferingCreated", "offering", id, new { groupIds = input.GroupIds.Distinct() }, ct);
        return id;
    }

    public async Task<string> CreateSubgroupAsync(SubgroupInput input, CancellationToken ct)
    {
        var id = Rules.Id(input.Id);
        if (!await db.OfferingGroups.AnyAsync(x => x.OfferingId == input.OfferingId && x.GroupId == input.GroupId, ct))
            throw DirectoryError.Invalid("offeringId");
        db.Subgroups.Add(new(id, Rules.Text(input.Name, "name"), input.GroupId, input.OfferingId));
        await journal.AppendAsync("SubgroupCreated", "subgroup", id, new { groupIds = new[] { input.GroupId } }, ct);
        return id;
    }

    public async Task EndAssignmentAsync(string id, DateOnly effectiveOn, CancellationToken ct)
    {
        var assignment = await db.Assignments.FindAsync([id], ct) ?? throw DirectoryError.Missing();
        if (!Rules.Active(assignment.ValidFrom, assignment.ValidToExclusive, effectiveOn)) throw DirectoryError.Conflict();
        db.Entry(assignment).CurrentValues.SetValues(assignment with { ValidToExclusive = effectiveOn });
        await journal.AppendAsync("TeachingAssignmentChanged", "teachingAssignment", id,
            new { assignment.OfferingId, assignment.SubgroupId, effectiveOn }, ct);
    }

    public async Task<string> AssignTeacherAsync(AssignmentInput input, CancellationToken ct)
    {
        var id = Rules.Id(input.Id ?? Guid.NewGuid().ToString());
        Rules.Period(input.ValidFrom, input.ValidToExclusive);
        if (input.SubgroupId != null && !await db.Subgroups.AnyAsync(x => x.Id == input.SubgroupId && x.OfferingId == input.OfferingId, ct))
            throw DirectoryError.Invalid("subgroupId");
        db.Assignments.Add(new(id, input.TeacherId, input.OfferingId, input.SubgroupId, input.ValidFrom, input.ValidToExclusive));
        await journal.AppendAsync("TeachingAssignmentChanged", "teachingAssignment", id, new { input.OfferingId, input.SubgroupId }, ct);
        return id;
    }
}
