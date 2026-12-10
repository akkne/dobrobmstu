using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace News.Tests.Integration;

public sealed class NewsMediaTests(NewsFixture fixture) : IClassFixture<NewsFixture>
{
    private const string Admin = "/api/v1/admin/news";
    private const string Public = "/api/v1/news";

    [MediaFact]
    public async Task PrivateObjects_WithCoverPdfAndVideo_RespectRangeAndPublication()
    {
        using var admin = AdminClient();
        using var anonymous = fixture.CreateClient();
        var article = await CreateAsync(admin);
        var id = article.GetProperty("id").GetGuid();
        var cover = await UploadAsync(admin, id, 1, "cover.png", "image/png");
        var coverId = LastAttachment(cover).GetProperty("id").GetGuid();
        var pdf = await UploadAsync(admin, id, 2, "brief.pdf", "application/pdf");
        var pdfId = LastAttachment(pdf).GetProperty("id").GetGuid();
        var video = await UploadAsync(admin, id, 3, "video.mp4", "video/mp4");
        var videoId = LastAttachment(video).GetProperty("id").GetGuid();

        var edited = await JsonAsync(await admin.PutAsJsonAsync($"{Admin}/{id}/attachments", new
        {
            revision = 4,
            coverAttachmentId = coverId,
            attachments = new[] { new { id = videoId, altText = "Описание видео" }, new { id = coverId, altText = "Обложка" }, new { id = pdfId, altText = "PDF" } }
        }), HttpStatusCode.OK);
        Assert.Equal(coverId, edited.GetProperty("coverAttachmentId").GetGuid());
        var url = $"{Public}/{id}/attachments/{videoId}";
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync(url)).StatusCode);

        await JsonAsync(await admin.PatchAsJsonAsync($"{Admin}/{id}", new
        {
            revision = 5,
            body = $"![Обложка](attachment:{coverId:D})",
            status = "published"
        }), HttpStatusCode.OK);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync($"{Public}/{id}/attachments/{pdfId}")).StatusCode);

        using var range = new HttpRequestMessage(HttpMethod.Get, url);
        range.Headers.Range = new RangeHeaderValue(10, 39);
        using var response = await anonymous.SendAsync(range);
        Assert.Equal(HttpStatusCode.PartialContent, response.StatusCode);
        Assert.Equal("video/mp4", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(10, response.Content.Headers.ContentRange?.From);
        var videoBytes = await File.ReadAllBytesAsync(FixtureFile("video.mp4"));
        Assert.Equal(videoBytes[10..40], await response.Content.ReadAsByteArrayAsync());

        var wrong = await CreateAsync(admin);
        var wrongId = wrong.GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"{Admin}/{wrongId}/attachments/{videoId}")).StatusCode);
        await JsonAsync(await admin.PatchAsJsonAsync($"{Admin}/{id}", new { revision = 6, status = "draft" }), HttpStatusCode.OK);
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync(url)).StatusCode);

        using var remove = new HttpRequestMessage(HttpMethod.Delete, $"{Admin}/{id}/attachments/{pdfId}");
        remove.Headers.IfMatch.Add(new EntityTagHeaderValue("\"7\""));
        await JsonAsync(await admin.SendAsync(remove), HttpStatusCode.OK);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync($"{Admin}/{id}/attachments/{pdfId}")).StatusCode);
        await using var db = fixture.OpenDb();
        var timeout = DateTime.UtcNow.AddSeconds(25);
        while (await db.CleanupJobs.AnyAsync() && DateTime.UtcNow < timeout)
            await Task.Delay(TimeSpan.FromMilliseconds(250));
        Assert.False(await db.CleanupJobs.AnyAsync());
    }

    [MediaFact]
    public async Task Upload_WhenMimeOrContentsDoNotMatch_DoesNotChangeRevision()
    {
        using var admin = AdminClient();
        var id = (await CreateAsync(admin)).GetProperty("id").GetGuid();
        await UploadAsync(admin, id, 1, "cover.png", "video/mp4", HttpStatusCode.UnsupportedMediaType);
        await UploadAsync(admin, id, 1, "cover.png", "image/png", HttpStatusCode.UnsupportedMediaType, "not an image"u8.ToArray());

        var article = await JsonAsync(await admin.GetAsync($"{Admin}/{id}"), HttpStatusCode.OK);
        Assert.Equal(1, article.GetProperty("revision").GetInt64());
        Assert.Empty(article.GetProperty("attachments").EnumerateArray());
    }

    [Fact]
    public async Task Markdown_WhenHtmlOrUnsafeUrlIsSupplied_IsRejected()
    {
        using var admin = AdminClient();
        foreach (var body in new[] { "<script>alert(1)</script>", "[open](javascript:alert)", "![pixel](https://other.example.test/p.png)" })
        {
            using var response = await admin.PostAsJsonAsync(Admin, new { title = "News", body, status = "published" });
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
    }

    private HttpClient AdminClient()
    {
        var client = fixture.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "admin");
        return client;
    }

    private static async Task<JsonElement> CreateAsync(HttpClient client) =>
        await JsonAsync(await client.PostAsJsonAsync(Admin, new { title = "Attachments", body = "News", status = "draft" }), HttpStatusCode.Created);

    private static JsonElement LastAttachment(JsonElement article) => article.GetProperty("attachments").EnumerateArray().Last();

    private static async Task<JsonElement> UploadAsync(HttpClient client, Guid id, int revision, string filename, string type,
        HttpStatusCode expected = HttpStatusCode.Created, byte[]? content = null)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{Admin}/{id}/attachments");
        request.Headers.IfMatch.Add(new EntityTagHeaderValue($"\"{revision}\""));
        using var multipart = new MultipartFormDataContent();
        var file = new ByteArrayContent(content ?? await File.ReadAllBytesAsync(FixtureFile(filename)));
        file.Headers.ContentType = new MediaTypeHeaderValue(type);
        multipart.Add(file, "file", filename);
        request.Content = multipart;
        return await JsonAsync(await client.SendAsync(request), expected);
    }

    private static string FixtureFile(string filename) => Path.Combine(AppContext.BaseDirectory, "Fixtures", filename);

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response, HttpStatusCode expected)
    {
        using (response)
        {
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.StatusCode == expected, $"{response.StatusCode}: {text}");
            using var json = JsonDocument.Parse(text);
            return json.RootElement.Clone();
        }
    }
}
