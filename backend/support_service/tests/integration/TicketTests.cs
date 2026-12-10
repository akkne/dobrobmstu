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
            retained.RecordAdvice(new Advice("Справка", "Guidance", "projector", "1", "Проектор", "Projector"));
            await db.SaveChangesAsync();

            var outcomes = await Task.WhenAll(DecideAsync("keep"), DecideAsync("keep"));
            Assert.All(outcomes, outcome => Assert.Equal("kept", outcome.Status));
            Assert.Equal("Guidance", Assert.Single((await service.ListAsync(null, long.MaxValue, 50, default)).Items).Advice?.TextEn);
            Assert.Single(await db.Outbox.Where(x => x.Topic == "support.ticket-kept.v1").ToListAsync());
            Assert.Equal(409, (await Assert.ThrowsAsync<SupportFailure>(() =>
                DecideAsync("withdraw"))).Status);

            var otherCommand = Guid.NewGuid();
            var other = await service.CreateAsync(owner, otherCommand, draft, default);
            (await db.Tickets.SingleAsync(x => x.Id == other.Id)).RecordAdvice(null);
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
