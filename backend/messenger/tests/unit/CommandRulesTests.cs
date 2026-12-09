using Messenger.Domain;
using Xunit;

namespace Messenger.Tests.Unit;

public sealed class CommandRulesTests
{
    private const string Actor = "00000000-0000-0000-0000-000000000001";
    private const string Member = "00000000-0000-0000-0000-000000000002";
    private const string Conversation = "00000000-0000-0000-0000-000000000003";
    private const string ClientId = "00000000-0000-0000-0000-000000000004";

    private static readonly MessengerCommand Create = new(
        ClientId, "createConversation", Actor, Conversation, null, [Actor, Member], null, "retry");
    private static readonly MessengerCommand Send = new(
        ClientId, "sendMessage", Actor, Conversation, ClientId, null, " hello ", ClientId);

    [Fact]
    public void Create_WhenMembersOrKeyAreInvalid_RejectsCommand()
    {
        Assert.True(CommandRules.IsValid(Create));
        Assert.False(CommandRules.IsValid(Create with { MemberIds = [Member] }));
        Assert.False(CommandRules.IsValid(Create with { MemberIds = [Actor, Actor] }));
        Assert.False(CommandRules.IsValid(Create with { MemberIds = [Member, Actor] }));
        Assert.False(CommandRules.IsValid(Create with { IdempotencyKey = "a b" }));
        Assert.False(CommandRules.IsValid(Create with { ActorId = Guid.Empty.ToString() }));
    }

    [Fact]
    public void Send_WhenBodyChanges_PreservesLogicalKeyAndChangesFingerprint()
    {
        var changed = Send with { Text = "hello" };
        Assert.True(CommandRules.IsValid(Send));
        Assert.Equal(CommandRules.OperationKey(Send), CommandRules.OperationKey(changed));
        Assert.NotEqual(CommandRules.Fingerprint(Send), CommandRules.Fingerprint(changed));
        Assert.False(CommandRules.IsValid(Send with { Text = "   " }));
        Assert.False(CommandRules.IsValid(Send with { Text = new string('a', 4001) }));
        Assert.True(CommandRules.IsValid(Send with { Text = new string('a', 4000) }));
    }
}
