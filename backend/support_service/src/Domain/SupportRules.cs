namespace SupportService.Domain;

internal static class SupportRules
{
    internal const string Pending = "awaiting_ai";
    internal const string Ready = "ai_answered";
    internal const string Unavailable = "ai_unavailable";
    internal const string Kept = "kept";
    internal const string Withdrawn = "withdrawn";

    internal static bool IsService(string? service) =>
        service is "academic" or "it" or "facilities" or "library";
}
