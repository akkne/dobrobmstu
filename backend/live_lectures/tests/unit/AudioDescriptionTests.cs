using LiveLectures.Media;
using Xunit;

namespace LiveLectures.Tests;

public sealed class AudioDescriptionTests
{
    private const string Offer = "v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=rtpmap:111 opus/48000/2\r\na=sendonly\r\n";

    [Fact]
    public void Validate_WhenPublisherUsesOneOpusTrack_AcceptsOffer() => new AudioDescription("offer", Offer).Validate(true);

    [Fact]
    public void Validate_WhenListenerReceivesOneOpusTrack_AcceptsAnswer() =>
        new AudioDescription("answer", Offer.Replace("sendonly", "recvonly")).Validate(false);

    [Theory]
    [InlineData("m=application 9 UDP/DTLS/SCTP webrtc-datachannel")]
    [InlineData("m=video 9 UDP/TLS/RTP/SAVPF 111")]
    [InlineData("a=recvonly")]
    [InlineData("a=ssrc:10 cname:a\r\na=ssrc:11 cname:b")]
    [InlineData("a=rid:second send")]
    public void Validate_WhenSecondStreamOrDirectionIsRequested_RejectsMedia(string extra)
    {
        var error = Assert.Throws<LiveException>(() => new AudioDescription("offer", Offer + extra + "\r\n").Validate(true));
        Assert.Equal("unsupported_media", error.Code);
    }

    [Theory]
    [InlineData("m=audio 9", "m=audio 0")]
    [InlineData("rtpmap:111", "rtpmap:98")]
    [InlineData("opus/48000/2", "PCMU/8000")]
    [InlineData("UDP/TLS/RTP/SAVPF", "RTP/AVP")]
    public void Validate_WhenTrackCannotCarrySecureOpus_RejectsMedia(string find, string replacement)
    {
        var error = Assert.Throws<LiveException>(() => new AudioDescription("offer", Offer.Replace(find, replacement)).Validate(true));
        Assert.Equal("unsupported_media", error.Code);
    }

    [Fact]
    public void Validate_WhenUtf8BodyExceeds64KiB_RejectsSize()
    {
        var error = Assert.Throws<LiveException>(() => new AudioDescription("offer", Offer + new string('я', 33000)).Validate(true));
        Assert.Equal(413, error.StatusCode);
    }
}
