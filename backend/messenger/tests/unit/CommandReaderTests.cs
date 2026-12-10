using System.Text;
using System.Text.Json;
using Messenger.Domain;
using Messenger.Messaging;
using Xunit;

namespace Messenger.Unit.Tests;

public sealed class CommandReaderTests
{
    [Theory]
    [InlineData("null")]
    [InlineData("{")]
    [InlineData("{}")]
    [InlineData("[]")]
    public void Read_WithoutCommandIdentity_DiscardsRecord(string json)
    {
        Assert.Null(CommandReader.Read(Encoding.UTF8.GetBytes(json)));
    }

    [Fact]
    public void Read_WhenPayloadHasWrongType_PreservesIdentityForRejection()
    {
        var commandId = Guid.NewGuid().ToString();
        var actorId = Guid.NewGuid().ToString();
        var bytes = JsonSerializer.SerializeToUtf8Bytes(new { type = "sendMessage", commandId, actorId, text = 42 });

        var command = Assert.IsType<MessengerCommand>(CommandReader.Read(bytes));

        Assert.Equal(commandId, command.CommandId);
        Assert.Equal(actorId, command.ActorId);
        Assert.False(CommandRules.IsValid(command));
    }
}
