using Messenger.Domain;
using MongoDB.Driver;
using StackExchange.Redis;

namespace Messenger.Storage;

public sealed class MongoMessengerStore(IMongoDatabase database, IConnectionMultiplexer redis, TimeProvider time)
    : IMessengerStore
{
    private static readonly TransactionOptions Transaction = new(
        readConcern: ReadConcern.Snapshot, writeConcern: WriteConcern.WMajority);
    private readonly IMongoCollection<ConversationDocument> _conversations = database.GetCollection<ConversationDocument>("conversations");
    private readonly IMongoCollection<MessageDocument> _messages = database.GetCollection<MessageDocument>("messages");
    private readonly IMongoCollection<CommandReceipt> _receipts = database.GetCollection<CommandReceipt>("processedCommands");
    private readonly HistoryCache _cache = new(redis);

    public async Task InitializeAsync(CancellationToken cancellationToken)
    {
        var conversations = Builders<ConversationDocument>.IndexKeys;
        await _conversations.Indexes.CreateOneAsync(new CreateIndexModel<ConversationDocument>(
            conversations.Ascending(c => c.MemberIds).Descending(c => c.CreatedAt)), cancellationToken: cancellationToken);

        var messages = Builders<MessageDocument>.IndexKeys;
        var unique = new CreateIndexOptions { Unique = true };
        await _messages.Indexes.CreateManyAsync([
            new(messages.Ascending(m => m.ConversationId).Ascending(m => m.Seq), unique),
            new(messages.Ascending(m => m.ConversationId).Ascending(m => m.AuthorId).Ascending(m => m.ClientMessageId), unique)
        ], cancellationToken);
        await _receipts.Indexes.CreateOneAsync(new CreateIndexModel<CommandReceipt>(
            Builders<CommandReceipt>.IndexKeys.Ascending(r => r.OperationKey),
            new CreateIndexOptions { Unique = true, Sparse = true }), cancellationToken: cancellationToken);
    }

    public async Task<string[]> ApplyAsync(MessengerCommand command, CancellationToken cancellationToken)
    {
        if (!CommandRules.IsValidEnvelope(command))
        {
            throw new ArgumentException("Invalid command identity.", nameof(command));
        }
        using var session = await database.Client.StartSessionAsync(cancellationToken: cancellationToken);
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await session.WithTransactionAsync<string[]>(async (transaction, token) =>
                {
                    if (await _receipts.Find(transaction, r => r.Id == command.CommandId).AnyAsync(token))
                    {
                        return [];
                    }
                    var (receipt, members) = await ProcessAsync(transaction, command, token);
                    await _receipts.InsertOneAsync(transaction, receipt, cancellationToken: token);
                    return members;
                }, Transaction, cancellationToken);
            }
            catch (MongoWriteException ex) when (attempt < 4 && ex.WriteError?.Category == ServerErrorCategory.DuplicateKey)
            {
                // Another transaction may have just claimed the operation key. Read its committed receipt.
            }
        }
    }

    private async Task<(CommandReceipt Receipt, string[] NotifyMembers)> ProcessAsync(
        IClientSessionHandle session, MessengerCommand command, CancellationToken cancellationToken)
    {
        if (!CommandRules.IsValid(command))
        {
            return (new(command.CommandId, command.ActorId, null, null, "rejected", null, "invalid_command"), []);
        }

        var operation = CommandRules.OperationKey(command);
        var fingerprint = CommandRules.Fingerprint(command);
        var original = await _receipts.Find(session, r => r.OperationKey == operation).FirstOrDefaultAsync(cancellationToken);
        if (original is not null)
        {
            return original.Fingerprint == fingerprint
                ? (original with { Id = command.CommandId, OperationKey = null }, [])
                : (new(command.CommandId, command.ActorId, null, fingerprint, "rejected", null, "idempotency_conflict"), []);
        }

        var now = time.GetUtcNow().UtcDateTime;
        if (command.Type == CommandRules.Create)
        {
            var conversation = new ConversationDocument(command.ConversationId!, command.MemberIds!, command.ActorId, now, 0);
            await _conversations.InsertOneAsync(session, conversation, cancellationToken: cancellationToken);
            return (new(command.CommandId, command.ActorId, operation, fingerprint, "applied", conversation.Id, null), conversation.MemberIds);
        }

        var updated = await _conversations.FindOneAndUpdateAsync<ConversationDocument>(session,
            c => c.Id == command.ConversationId && c.MemberIds.Contains(command.ActorId),
            Builders<ConversationDocument>.Update.Inc(c => c.LastSeq, 1),
            new FindOneAndUpdateOptions<ConversationDocument> { ReturnDocument = ReturnDocument.After },
            cancellationToken);
        if (updated is null)
        {
            return (new(command.CommandId, command.ActorId, operation, fingerprint, "rejected", null, "conversation_not_found"), []);
        }

        var message = new MessageDocument(command.CommandId, updated.Id, updated.LastSeq,
            command.ActorId, command.ClientMessageId!, command.Text!, now);
        await _messages.InsertOneAsync(session, message, cancellationToken: cancellationToken);
        return (new(command.CommandId, command.ActorId, operation, fingerprint, "applied", message.Id, null), updated.MemberIds);
    }

    public async Task<IReadOnlyList<ConversationView>> ListAsync(string actorId, CancellationToken cancellationToken)
    {
        var conversations = await _conversations.Find(c => c.MemberIds.Contains(actorId))
            .SortByDescending(c => c.CreatedAt).ThenBy(c => c.Id).ToListAsync(cancellationToken);
        return conversations.ConvertAll(c => c.ToView());
    }

    public async Task<MessagePage?> HistoryAsync(string actorId, string conversationId, long? cursor, int limit,
        CancellationToken cancellationToken)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(cursor ?? 0);
        if (limit is < 1 or > 100)
        {
            throw new ArgumentOutOfRangeException(nameof(limit));
        }
        var conversation = await _conversations.Find(c => c.Id == conversationId && c.MemberIds.Contains(actorId))
            .FirstOrDefaultAsync(cancellationToken);
        if (conversation is null)
        {
            return null;
        }
        var after = cursor ?? Math.Max(0, conversation.LastSeq - limit);
        var key = $"messenger:{database.DatabaseNamespace.DatabaseName}:v1:{actorId}:{conversationId}:{conversation.LastSeq}:{after}:{limit}";
        var cached = await _cache.GetAsync(key, cancellationToken);
        if (cached is not null)
        {
            return cached;
        }

        var rows = await _messages.Find(m => m.ConversationId == conversationId && m.Seq > after && m.Seq <= conversation.LastSeq)
            .SortBy(m => m.Seq).Limit(limit + 1).ToListAsync(cancellationToken);
        var items = rows.Take(limit).Select(m => m.ToView()).ToArray();
        var page = new MessagePage(items, rows.Count > limit ? items[^1].Seq : null);
        await _cache.SetAsync(key, page, cancellationToken);
        return page;
    }

    public async Task<CommandResult?> ResultAsync(string actorId, string commandId, CancellationToken cancellationToken)
    {
        var receipt = await _receipts.Find(r => r.Id == commandId && r.ActorId == actorId).FirstOrDefaultAsync(cancellationToken);
        return receipt?.ToResult();
    }

    public Task<long> MessageCountAsync(CancellationToken cancellationToken) =>
        _messages.CountDocumentsAsync(FilterDefinition<MessageDocument>.Empty, cancellationToken: cancellationToken);
}
