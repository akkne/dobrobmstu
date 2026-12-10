namespace AiContext.Support;

internal sealed record SupportDocument(string Id, string Version, string Service,
    string TitleRu, string TitleEn, string TextRu, string TextEn);
