namespace News.Domain;

public sealed class NewsException(NewsError error) : Exception(error.ToString())
{
    public NewsError Error { get; } = error;
}
