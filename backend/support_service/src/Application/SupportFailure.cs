namespace SupportService.Application;

internal sealed class SupportFailure(int status, string code) : Exception(code)
{
    internal int Status { get; } = status;
    internal string Code { get; } = code;
}
