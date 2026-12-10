using AiContext.Library;

namespace LibraryService.Catalog;

public sealed record BookPage(int Page, int PageSize, bool HasMore, IReadOnlyList<LibraryRecord> Items);
