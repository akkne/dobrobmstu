namespace News.Http;

internal sealed record ReviseNewsInput(long Revision, string? Title, string? Body, string? Status);
