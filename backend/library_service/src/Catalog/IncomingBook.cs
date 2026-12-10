using AiContext.Library;

namespace LibraryService.Catalog;

public sealed record IncomingBook(LibraryRecord Record, string[] Authors, string[] Subjects, string[] Isbns, string Metadata);
