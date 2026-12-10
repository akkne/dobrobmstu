namespace LibraryService.Catalog;

public sealed record BookQuery(string? Search, int? Year, string? Subject, int Page, int PageSize);
