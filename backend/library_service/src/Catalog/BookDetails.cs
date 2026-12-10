using System.Text.Json;
using AiContext.Library;

namespace LibraryService.Catalog;

public sealed record BookDetails(LibraryRecord Record, JsonElement Metadata);
