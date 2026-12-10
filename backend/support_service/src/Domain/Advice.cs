namespace SupportService.Domain;

public sealed record Advice(string TextRu, string TextEn, string? DocumentId, string? DocumentVersion,
    string? TitleRu, string? TitleEn);
