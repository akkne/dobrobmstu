using News.Domain;
using Xunit;

namespace News.Tests.Unit;

public sealed class ArticleTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 10, 9, 0, 0, TimeSpan.Zero);

    [Fact]
    public void PublicationTime_WhenRepublished_AssignsNewTimestamp()
    {
        var article = Draft();
        article.Revise(1, null, "Text", NewsStatus.Published, Start.AddMinutes(1));
        Assert.Equal(Start.AddMinutes(1), article.PublishedAt);

        article.Revise(2, "Edited", null, null, Start.AddMinutes(2));
        Assert.Equal(Start.AddMinutes(1), article.PublishedAt);
        article.Revise(3, null, null, NewsStatus.Draft, Start.AddMinutes(3));
        Assert.Null(article.PublishedAt);
        article.Revise(4, null, null, NewsStatus.Published, Start.AddMinutes(4));
        Assert.Equal(Start.AddMinutes(4), article.PublishedAt);
        Assert.Equal(5, article.Revision);
    }

    [Fact]
    public void Revise_WhenPublicationIsInvalid_PreservesArticle()
    {
        var article = Draft();
        var error = Assert.Throws<NewsException>(() =>
            article.Revise(1, "Changed", " ", NewsStatus.Published, Start.AddMinutes(1)));

        Assert.Equal(NewsError.InvalidInput, error.Error);
        Assert.Equal("Title", article.Title);
        Assert.Equal(NewsStatus.Draft, article.Status);
        Assert.Equal(1, article.Revision);
    }

    [Fact]
    public void Delete_WhenStaleRevision_RejectsWithoutDeleting()
    {
        var article = Draft();
        article.Revise(1, "Changed", null, null, Start.AddMinutes(1));

        var error = Assert.Throws<NewsException>(() => article.Delete(1, Start.AddMinutes(2)));
        Assert.Equal(NewsError.ConcurrentUpdate, error.Error);
        Assert.Null(article.DeletedAt);

        article.Delete(2, Start.AddMinutes(3));
        Assert.Equal(Start.AddMinutes(3), article.DeletedAt);
        Assert.Equal(3, article.Revision);
        Assert.Equal(NewsError.NotFound,
            Assert.Throws<NewsException>(() => article.Revise(3, "Undelete", null, null, Start)).Error);
    }

    [Theory]
    [InlineData("")]
    [InlineData("  ")]
    [InlineData("Title\nNewline")]
    public void Create_WhenTitleInvalid_Rejects(string title)
    {
        Assert.Equal(NewsError.InvalidInput, Assert.Throws<NewsException>(() =>
            Article.Create(Guid.NewGuid(), Guid.NewGuid(), title, "", NewsStatus.Draft, Start)).Error);
    }

    [Fact]
    public void Create_WhenBodyExceedsLimit_Rejects()
    {
        Assert.Equal(NewsError.InvalidInput, Assert.Throws<NewsException>(() =>
            Article.Create(Guid.NewGuid(), Guid.NewGuid(), "Title", new string('a', 100_001),
                NewsStatus.Draft, Start)).Error);
    }

    private static Article Draft() => Article.Create(Guid.NewGuid(), Guid.NewGuid(), "Title", "",
        NewsStatus.Draft, Start);
}
