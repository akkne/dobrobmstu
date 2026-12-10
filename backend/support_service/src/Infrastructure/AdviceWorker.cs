using System.Text.Json;
using Confluent.Kafka;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SupportService.Application;
using SupportService.Domain;

namespace SupportService.Infrastructure;

internal sealed class AdviceWorker(IServiceScopeFactory scopes, IOptions<SupportOptions> options,
    TimeProvider clock, ILogger<AdviceWorker> log) : BackgroundService
{
    private const int MaxAttempts = 3;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var config = new ConsumerConfig
        {
            BootstrapServers = options.Value.Kafka,
            GroupId = "support-advice-v1",
            AutoOffsetReset = AutoOffsetReset.Earliest,
            EnableAutoCommit = false,
            EnableAutoOffsetStore = false,
            AllowAutoCreateTopics = false,
            MaxPollIntervalMs = 420_000
        };
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var consumer = new ConsumerBuilder<string, string>(config).Build();
                consumer.Subscribe(OutboxMessage.AdviceRequested);
                try
                {
                    while (!stoppingToken.IsCancellationRequested)
                    {
                        var record = consumer.Consume(stoppingToken);
                        await ProcessAsync(record.Message, stoppingToken);
                        consumer.Commit(record);
                    }
                }
                finally
                {
                    consumer.Close();
                }
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                log.LogWarning("Support advice consumer will resume from its committed offset ({Failure})", ex.GetType().Name);
                await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
            }
        }
    }

    private async Task ProcessAsync(Message<string, string> message, CancellationToken ct)
    {
        if (!Guid.TryParse(message.Key, out var id) || message.Value is not { Length: > 0 and <= 256 }) return;
        BrokerMessage? delivery;
        try
        {
            delivery = JsonSerializer.Deserialize<BrokerMessage>(message.Value, JsonSerializerOptions.Web);
        }
        catch (JsonException)
        {
            log.LogWarning("Skipping an invalid support advice message");
            return;
        }
        if (delivery is null || delivery.EventId == Guid.Empty || delivery.Attempt is < 1 or > MaxAttempts) return;

        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SupportDb>();
        var ticket = await db.Tickets.SingleOrDefaultAsync(x => x.Id == id && x.Status == SupportRules.Pending &&
            x.Attempt == delivery.Attempt, ct);
        if (ticket?.Description is not { } description) return;

        var client = scope.ServiceProvider.GetRequiredService<IAdviceClient>();
        var advice = await client.GetAsync(ticket.Service, description, ct);
        OutboxMessage? retry = null;
        if (advice is not null || ticket.Attempt >= MaxAttempts)
        {
            ticket.RecordAdvice(advice, clock.GetUtcNow());
        }
        else
        {
            ticket.ScheduleRetry();
            retry = new OutboxMessage
            {
                TicketId = id,
                Topic = OutboxMessage.AdviceRequested,
                Attempt = ticket.Attempt,
                AvailableAt = clock.GetUtcNow().AddSeconds(ticket.Attempt == 2 ? 10 : 30)
            };
        }
        var store = scope.ServiceProvider.GetRequiredService<ITicketStore>();
        if (await store.SaveAsync(retry, ct) && retry is null && advice is null)
            log.LogWarning("Support advice unavailable after {Attempts} attempts", MaxAttempts);
    }
}
