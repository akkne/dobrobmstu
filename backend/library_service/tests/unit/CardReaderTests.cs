using System.Text.Json;
using LibraryService.Catalog;
using LibraryService.Import;
using Xunit;

namespace LibraryService.Tests;

public sealed class CardReaderTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 10, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Read_UsesActualMetadataAndPreservesExtendedFields()
    {
        using var card = JsonDocument.Parse("""
            {"id":"594268","url":"https://library.bmstu.ru/Catalog/Details/594268","title":"  Учебное   пособие  ",
             "authors":["Первый Автор","Второй Автор"],"isbn":["978-5-7038-6666-5","9785703866665","5-89522-129-7"],
             "annotation":"Аннотация","year":2026,"reading":[{"login_link":true}]}
            """);
        IncomingBook book = CardReader.Read(card.RootElement, Now);
        Assert.Equal("bmstu-594268", book.Record.Id);
        Assert.Equal("Учебное пособие", book.Record.Title);
        Assert.Equal(["Первый Автор", "Второй Автор"], book.Record.Authors);
        Assert.Equal("9785703866665", book.Record.Isbn);
        Assert.Equal(["9785703866665", "5895221297"], book.Isbns);
        Assert.Equal("restricted", book.Record.AccessType);
        Assert.Null(book.Record.Publisher);
        using var metadata = JsonDocument.Parse(book.Metadata);
        Assert.Equal("Аннотация", metadata.RootElement.GetProperty("annotation").GetString());
    }

    [Fact]
    public void Read_WhenOptionalFieldsAbsent_UsesCatalogAccessAndNullMetadata()
    {
        using var card = JsonDocument.Parse("""
            {"id":594268,"url":"https://library.bmstu.ru/Catalog/Details/594268","title":"Title",
             "authors":["Author"],"reading":[{"login_link":false}]}
            """);
        var book = CardReader.Read(card.RootElement, Now);
        Assert.Null(book.Record.Isbn);
        Assert.Null(book.Record.Year);
        Assert.Equal("catalog", book.Record.AccessType);
    }

    [Fact]
    public void Read_WhenCardContainsInvalidUnicode_RejectsCard()
    {
        using var card = JsonDocument.Parse("""
            {"id":"594268","url":"https://library.bmstu.ru/Catalog/Details/594268","title":"\ud800","authors":["Author"]}
            """);
        Assert.Equal("invalid_record", Assert.Throws<InvalidDataException>(() => CardReader.Read(card.RootElement, Now)).Message);
    }

    [Theory]
    [InlineData("https://library.bmstu.ru/Catalog/Details/1235", "\"Author\"", "card_url")]
    [InlineData("http://library.bmstu.ru/Catalog/Details/1234", "\"Author\"", "card_url")]
    [InlineData("https://library.bmstu.ru/Catalog/Details/1234", "", "invalid_record")]
    public void Read_WhenIdentityOrAuthorMissing_RejectsCard(string url, string authors, string reason)
    {
        using var card = JsonDocument.Parse($$"""
            {"id":"1234","url":"{{url}}","title":"Title","authors":[{{authors}}]}
            """);
        Assert.Equal(reason, Assert.Throws<InvalidDataException>(() => CardReader.Read(card.RootElement, Now)).Message);
    }
}
