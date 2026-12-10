namespace AiContext.Query;

public sealed class QueryFailure(int status, string code) : Exception(code)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
}
