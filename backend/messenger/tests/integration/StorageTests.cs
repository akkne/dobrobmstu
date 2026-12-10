using Messenger.Domain;
using Messenger.Storage;
using MongoDB.Bson;
using MongoDB.Driver;
using StackExchange.Redis;
using Xunit;

namespace Messenger.Tests.Integration;

public sealed class StorageTests
{
    [Fact]
    public async Task Store_WhenCommandsRaceOrMembersLoseAccess_PreservesHistoryAndReceipts()
    {
        var mongoUrl = Environment.GetEnvironmentVariable("MESSENGER_TEST_MONGO") ?? "mongodb://localhost:27017/?directConnection=true";
        var redisUrl = Environment.GetEnvironmentVariable("MESSENGER_TEST_REDIS") ?? "localhost:6379";
        using var mongo = new MongoClient(mongoUrl);
        using var redis = await ConnectionMultiplexer.ConnectAsync(redisUrl);
        var database = mongo.GetDatabase($"messenger_test_{Guid.NewGuid():N}");
        var store = new MongoMessengerStore(database, redis, TimeProvider.System);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        var token = timeout.Token;
        try
        {
            await store.InitializeAsync(token);
            await store.InitializeAsync(token);
            var actor = Guid.NewGuid().ToString();
            var member = Guid.NewGuid().ToString();
            var outsider = Guid.NewGuid().ToString();
            var conversation = Guid.NewGuid().ToString();
            var create = new MessengerCommand(Guid.NewGuid().ToString(), "createConversation", actor, conversation,
                null, new[] { actor, member }.Order(StringComparer.Ordinal).ToArray(), null, "test-retry");
            await Task.WhenAll(store.ApplyAsync(create, token), store.ApplyAsync(create, token));
            Assert.Equal(conversation, (await store.ResultAsync(actor, create.CommandId, token))?.ResourceId);
            Assert.Null(await store.ResultAsync(member, create.CommandId, token));
            Assert.Single(await store.ListAsync(member, token));
            Assert.Empty(await store.ListAsync(outsider, token));

            var createConflict = create with
            {
                CommandId = Guid.NewGuid().ToString(),
                MemberIds = new[] { actor, outsider }.Order(StringComparer.Ordinal).ToArray()
            };
            await store.ApplyAsync(createConflict, token);
            Assert.Equal("idempotency_conflict", (await store.ResultAsync(actor, createConflict.CommandId, token))?.Code);
            Assert.Equal(conversation, (await store.ResultAsync(actor, create.CommandId, token))?.ResourceId);

            var first = Send(actor, conversation, "first");
            await Task.WhenAll(store.ApplyAsync(first, token), store.ApplyAsync(first, token));
            var firstPage = await store.HistoryAsync(member, conversation, 0, 1, token);
            Assert.Equal(1, Assert.Single(firstPage!.Items).Seq);
            Assert.Null(firstPage.NextCursor);
            var conflict = first with { CommandId = Guid.NewGuid().ToString(), Text = "changed" };
            await store.ApplyAsync(conflict, token);
            Assert.Equal("idempotency_conflict", (await store.ResultAsync(actor, conflict.CommandId, token))?.Code);
            Assert.Equal("applied", (await store.ResultAsync(actor, first.CommandId, token))?.Status);

            await Task.WhenAll(store.ApplyAsync(Send(member, conversation, "second"), token),
                store.ApplyAsync(Send(actor, conversation, "third"), token));
            var page = await store.HistoryAsync(member, conversation, 0, 1, token);
            Assert.Equal("first", Assert.Single(page!.Items).Text);
            Assert.Equal(1, page.NextCursor);
            var next = await store.HistoryAsync(member, conversation, 1, 2, token);
            Assert.Equal(new long[] { 2, 3 }, next!.Items.Select(m => m.Seq));
            Assert.Null(next.NextCursor);
            var latest = await store.HistoryAsync(member, conversation, null, 1, token);
            Assert.Equal(3, Assert.Single(latest!.Items).Seq);
            Assert.Null(latest.NextCursor);
            Assert.Null(await store.HistoryAsync(outsider, conversation, 0, 1, token));

            // Membership changes can originate independently of a cached page or an enqueued send.
            var conversations = database.GetCollection<BsonDocument>("conversations");
            await conversations.UpdateOneAsync(Builders<BsonDocument>.Filter.Eq("_id", conversation),
                Builders<BsonDocument>.Update.Pull("memberIds", member), cancellationToken: token);
            Assert.Null(await store.HistoryAsync(member, conversation, 0, 1, token));
            var late = Send(member, conversation, "late delivery");
            await store.ApplyAsync(late, token);
            Assert.Equal("conversation_not_found", (await store.ResultAsync(member, late.CommandId, token))?.Code);
            Assert.Equal(3, await store.MessageCountAsync(token));
        }
        finally
        {
            await mongo.DropDatabaseAsync(database.DatabaseNamespace.DatabaseName);
        }
    }

    private static MessengerCommand Send(string actor, string conversation, string text)
    {
        var key = Guid.NewGuid().ToString();
        return new(Guid.NewGuid().ToString(), "sendMessage", actor, conversation, key, null, text, key);
    }

}
