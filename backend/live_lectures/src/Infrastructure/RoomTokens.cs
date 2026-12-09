using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;

namespace LiveLectures;

public sealed class RoomTokens(LiveSettings settings)
{
    private string Sign(string input) => WebEncoders.Base64UrlEncode(HMACSHA256.HashData(settings.SigningKey, Encoding.UTF8.GetBytes(input)));
    public string Admission(Guid room, Guid user, Guid admission) => Sign($"admission/{room:D}/{user:D}/{admission:D}");
    public string Invite(Guid room, Guid? user, long version, DateTimeOffset until) =>
        Sign(FormattableString.Invariant($"invitation/{room:D}/{user:D}/{version}/{until.ToUnixTimeSeconds()}"));
    public static bool Matches(string? left, string right) => left?.Length == right.Length &&
        CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(left), Encoding.UTF8.GetBytes(right));
    public static string Digest(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
