using Microsoft.EntityFrameworkCore;
using Npgsql;
using SupportService.Application;
using SupportService.Domain;
using SupportService.Infrastructure;
using Xunit;

namespace SupportService.Tests;

public sealed class TicketTests
{
    [Fact]
    public async Task AccessRequest_WhenReplayed_ReachesOnlyStaffWithoutRequestingAi()
    {
        var options = TestDatabase();
        await using var db = new SupportDb(options);
        try
        {
            await db.Database.MigrateAsync();
            var input = new CreateAccessRequest(" student@example.test ", " I lost access to my account. ");
            var command = Guid.NewGuid();
            var ids = await Task.WhenAll(CreateAsync(), CreateAsync());
            Assert.Equal(ids[0], ids[1]);
            var service = Use(db);
            Assert.Equal("invalid_ticket", (await Assert.ThrowsAsync<SupportFailure>(() =>
                service.CreateAccessRequestAsync(Guid.NewGuid(), input with { ContactEmail = "bad-email" }, default))).Code);
            Assert.Equal("idempotency_conflict", (await Assert.ThrowsAsync<SupportFailure>(() =>
                service.CreateAccessRequestAsync(command, input with { Description = "Changed" }, default))).Code);
            var ticket = Assert.Single((await service.ListAsync(null, long.MaxValue, 50, default)).Items);
            Assert.Equal(ids[0], ticket.Id);
            Assert.Equal("it", ticket.Service);
            Assert.Equal("kept", ticket.Status);
            Assert.Equal("student@example.test", ticket.ContactEmail);
            Assert.Equal("I lost access to my account.", ticket.Description);
            Assert.Empty((await service.ListAsync(Guid.NewGuid(), long.MaxValue, 50, default)).Items);
            Assert.Equal("support.ticket-kept.v1", (await db.Outbox.SingleAsync()).Topic);

            async Task<Guid> CreateAsync()
            {
                await using var session = new SupportDb(options);
                return await Use(session).CreateAccessRequestAsync(command, input, default);
            }
        }
        finally
        {
            await db.Database.EnsureDeletedAsync();
        }
    }

    [Fact]
    public async Task Ticket_WhenReplayedAndKept_PublishesOneConfirmationAndRestrictsAccess()
    {
        var options = TestDatabase();
        await using var db = new SupportDb(options);
        try
        {
            await db.Database.MigrateAsync();
            await db.Database.MigrateAsync();
            Assert.False(db.Database.HasPendingModelChanges());

            var owner = Guid.NewGuid();
            var outsider = Guid.NewGuid();
            var command = Guid.NewGuid();
            var draft = new CreateTicket("facilities", "Room 312", "The projector does not start");
            var service = Use(db);
            var (ticket, replay) = await ParallelCreateAsync();
            Assert.Equal(ticket.Id, replay.Id);
            Assert.Equal("awaiting_ai", ticket.Status);
            Assert.Single(await db.Outbox.Where(x => x.Topic == "support.advice-requested.v1").ToListAsync());
            Assert.Empty((await service.ListAsync(null, long.MaxValue, 50, default)).Items);
            Assert.Empty((await service.ListAsync(outsider, long.MaxValue, 50, default)).Items);
            Assert.Equal("idempotency_conflict", (await Assert.ThrowsAsync<SupportFailure>(() =>
                service.CreateAsync(owner, command, draft with { Description = "Another issue" }, default))).Code);
            Assert.Equal(409, (await Assert.ThrowsAsync<SupportFailure>(() =>
                service.DecideAsync(owner, ticket.Id, "keep", default))).Status);
            Assert.Equal(404, (await Assert.ThrowsAsync<SupportFailure>(() =>
                service.DecideAsync(outsider, ticket.Id, "keep", default))).Status);

            var retained = await db.Tickets.SingleAsync(x => x.Id == ticket.Id);
            retained.RecordAdvice(new Advice("Справка", "Guidance", "projector", "1", "Проектор", "Projector"), TimeProvider.System.GetUtcNow());
            await db.SaveChangesAsync();

            var outcomes = await Task.WhenAll(DecideAsync("keep"), DecideAsync("keep"));
            Assert.All(outcomes, outcome => Assert.Equal("kept", outcome.Status));
            Assert.Equal("Guidance", Assert.Single((await service.ListAsync(null, long.MaxValue, 50, default)).Items).Advice?.TextEn);
            Assert.Single(await db.Outbox.Where(x => x.Topic == "support.ticket-kept.v1").ToListAsync());
            Assert.Equal(409, (await Assert.ThrowsAsync<SupportFailure>(() =>
                DecideAsync("withdraw"))).Status);

            var otherCommand = Guid.NewGuid();
            var other = await service.CreateAsync(owner, otherCommand, draft, default);
            (await db.Tickets.SingleAsync(x => x.Id == other.Id)).RecordAdvice(null, TimeProvider.System.GetUtcNow());
            await db.SaveChangesAsync();
            var withdrawn = await Use(db).DecideAsync(owner, other.Id, "withdraw", default);
            Assert.Null(withdrawn.Description);
            Assert.Null(withdrawn.Location);
            Assert.Null(withdrawn.Advice);
            Assert.Equal("withdrawn", (await service.CreateAsync(owner, otherCommand, draft, default)).Status);
            Assert.Equal(ticket.Id, Assert.Single((await service.ListAsync(owner, long.MaxValue, 50, default)).Items).Id);

            async Task<(TicketView, TicketView)> ParallelCreateAsync()
            {
                async Task<TicketView> CreateAsync()
                {
                    await using var session = new SupportDb(options);
                    return await Use(session).CreateAsync(owner, command, draft, default);
                }
                var results = await Task.WhenAll(CreateAsync(), CreateAsync());
                return (results[0], results[1]);
            }

            async Task<TicketView> DecideAsync(string decision)
            {
                await using var session = new SupportDb(options);
                return await Use(session).DecideAsync(owner, ticket.Id, decision, default);
            }
        }
        finally
        {
            await db.Database.EnsureDeletedAsync();
        }
    }

    [Fact]
    public async Task StaffWork_WhenRetriedAndReopened_PersistsPublicAndPrivateHistoryAndAggregates()
    {
        var options = TestDatabase();
        await using var db = new SupportDb(options);
        try
        {
            await db.Database.MigrateAsync();
            var owner = Guid.NewGuid();
            var staff = Guid.NewGuid();
            var clock = new TestClock(DateTimeOffset.UtcNow.AddDays(-2));
            var intake = new TicketService(new TicketStore(db), clock);
            var work = new WorkService(new WorkStore(db), clock);
            var draft = await intake.CreateAsync(owner, Guid.NewGuid(), new("facilities", "Room 312", "Projector"), default);
            (await db.Tickets.SingleAsync()).RecordAdvice(null, clock.GetUtcNow());
            await db.SaveChangesAsync();
            await intake.DecideAsync(owner, draft.Id, "keep", default);
            clock.Now = clock.Now.AddHours(30);

            var page = await work.ListAsync("overdue", null, null, null, "Room", staff, 0, 1, null, null, default);
            var ticket = Assert.Single(page.Items);
            Assert.Equal(1, page.Total);
            Assert.Equal(1, (await work.OverviewAsync(7, default)).Overdue);

            var assign = Command(ticket.Revision, "assign") with { AssigneeId = staff };
            var key = Guid.NewGuid();
            var assigned = await Change(assign, key);
            Assert.Equal(staff, assigned.Ticket.AssigneeId);
            Assert.Equal(assigned.Ticket.Revision, (await Change(assign, key)).Ticket.Revision);
            Assert.Equal("work_conflict", (await Assert.ThrowsAsync<SupportFailure>(() =>
                Change(Command(ticket.Revision, "close")))).Code);

            var noted = await Change(Command(assigned.Ticket.Revision, "note", "Private notes"));
            Assert.Empty((await work.ThreadAsync(draft.Id, owner, null, default)).History);
            var answered = await Change(Command(noted.Ticket.Revision, "clarify", "Which projector?"));
            var publicThread = await work.ThreadAsync(draft.Id, owner, null, default);
            Assert.Equal("Which projector?", Assert.Single(publicThread.History).Text);
            Assert.Null(publicThread.History[0].ActorId);
            Assert.Null(publicThread.Ticket.AssigneeId);
            Assert.Equal(404, (await Assert.ThrowsAsync<SupportFailure>(() =>
                work.ThreadAsync(draft.Id, Guid.NewGuid(), null, default))).Status);

            clock.Now = clock.Now.AddMinutes(1);
            var closed = await Change(Command(answered.Ticket.Revision, "close"));
            clock.Now = clock.Now.AddMinutes(1);
            var reopened = await work.ChangeAsync(draft.Id, owner, false, Guid.NewGuid(),
                Command(closed.Ticket.Revision, "unresolved"), (_, _) => Task.FromResult(false), default);
            Assert.Equal(1, reopened.Ticket.ReopenCount);
            Assert.Null(reopened.Ticket.ClosedAt);
            clock.Now = clock.Now.AddMinutes(1);
            var summary = await work.OverviewAsync(7, default);
            Assert.Equal(1, summary.Open);
            Assert.Equal(0, summary.Overdue);
            Assert.Equal(1, summary.Current.Opened);
            Assert.Equal(1, summary.Current.Closed);
            Assert.Equal(1, summary.Current.Reopened);
            Assert.Equal(1, summary.Current.ClosedTickets);
            Assert.Equal(1, summary.Current.ReopenedAfterClose);
            Assert.Equal(1, summary.Current.Replied);
            Assert.Equal(1, summary.Current.AiUnavailable);
            Assert.Equal(30, summary.Current.MeanReplyHours);

            WorkCommand Command(int revision, string action, string? text = null) =>
                new(revision, action, text, null, null, null, null, null, null);
            Task<WorkThread> Change(WorkCommand command, Guid? id = null) =>
                work.ChangeAsync(draft.Id, staff, true, id ?? Guid.NewGuid(), command,
                    (_, _) => Task.FromResult(true), default);
        }
        finally
        {
            await db.Database.EnsureDeletedAsync();
        }
    }

    private sealed class TestClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static TicketService Use(SupportDb db) => new(new TicketStore(db), TimeProvider.System);

    private static DbContextOptions<SupportDb> TestDatabase()
    {
        var connection = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable("SUPPORT_TEST_DATABASE")
            ?? throw new InvalidOperationException("Set SUPPORT_TEST_DATABASE to a test server with CREATEDB privileges."))
        {
            Database = $"support_test_{Guid.NewGuid():N}"
        };
        return new DbContextOptionsBuilder<SupportDb>().UseNpgsql(connection.ConnectionString).Options;
    }
}
