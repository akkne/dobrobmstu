namespace Messenger.Http;

internal sealed class SessionFailure(int statusCode) : Exception
{
    internal int StatusCode { get; } = statusCode;
}
