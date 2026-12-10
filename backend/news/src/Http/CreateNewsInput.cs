namespace News.Http;

internal sealed record CreateNewsInput(string? Title, string? Body, string? Status);
