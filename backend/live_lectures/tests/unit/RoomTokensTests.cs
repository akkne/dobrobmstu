using Xunit;

namespace LiveLectures.Tests;

public sealed class RoomTokensTests
{
    [Fact]
    public void Invite_WhenChangingPurposeUserVersionOrRoom_ProducesDifferentSignatures()
    {
        var tokens = new RoomTokens(new("", new("http://localhost"), new("http://localhost"), new byte[32]));
        var room = Guid.NewGuid();
        var user = Guid.NewGuid();
        var until = DateTimeOffset.FromUnixTimeSeconds(100);
        var shared = tokens.Invite(room, null, 1, until);
        Assert.True(RoomTokens.Matches(shared, tokens.Invite(room, null, 1, until)));
        Assert.False(RoomTokens.Matches(shared, tokens.Invite(room, user, 1, until)));
        Assert.False(RoomTokens.Matches(shared, tokens.Invite(room, null, 2, until)));
        Assert.False(RoomTokens.Matches(shared, tokens.Invite(room, null, 1, until.AddSeconds(1))));
        Assert.False(RoomTokens.Matches(shared, tokens.Invite(user, null, 1, until)));
        Assert.False(RoomTokens.Matches(shared, tokens.Admission(room, user, Guid.NewGuid())));
    }
}
