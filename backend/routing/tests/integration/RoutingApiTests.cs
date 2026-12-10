using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Routing.Domain;
using Xunit;

namespace Routing.Tests;

public sealed class RoutingApiTests
{
    private const string Api = "/api/v1/routing/campuses";
    private static readonly Guid Campus = Guid.Parse("0a41e41d-0f3a-53a4-9d5c-c68ff5a89006");
    private static readonly Guid Entrance = Guid.Parse("0cdf920a-0236-5ab8-a0bc-33adb6f26a58");
    private static readonly Guid Room = Guid.Parse("272f8e64-65fd-57a4-b08b-006604bfd4e4");
    private static readonly Guid OtherEntrance = Guid.Parse("49888b7b-7e15-57de-96e5-a0739fec3bc5");
    private static readonly Guid FloorMap = Guid.Parse("dc1c8c51-e560-5c18-bc14-31f0f9744318");

    [Fact]
    public async Task Routing_WhenPublished_ServesLocalMapsAndRespectsWalkingProfiles()
    {
        await using var app = new RoutingApp();
        using var client = await app.StartAsync();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/health/ready")).StatusCode);
        await Problem(client.GetAsync(Api), HttpStatusCode.Unauthorized, "authentication_required");
        client.DefaultRequestHeaders.Add("Cookie", "__Host-sso=test-cookie");
        Assert.Empty((await client.GetFromJsonAsync<JsonElement>(Api)).EnumerateArray());

        var package = await File.ReadAllBytesAsync(Path.Combine(AppContext.BaseDirectory, "fixtures", "campus.json"));
        var revision = await app.EditAsync(publisher => publisher.ImportAsync(package, default));
        Assert.Equal(revision, await app.EditAsync(publisher => publisher.ImportAsync(package, default)));
        Assert.Empty((await client.GetFromJsonAsync<JsonElement>(Api)).EnumerateArray());
        await app.EditAsync(publisher => publisher.PublishAsync(Campus, revision, default));
        Assert.Equal(revision, (await client.GetFromJsonAsync<JsonElement>(Api))[0].GetProperty("revisionId").GetGuid());
        client.DefaultRequestHeaders.Remove("Cookie");
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "routing-test-token");

        var map = await client.GetFromJsonAsync<JsonElement>($"{Api}/{Campus}/maps/{FloorMap}?revisionId={revision}");
        Assert.Equal("verified", map.GetProperty("quality").GetString());
        Assert.Equal(Room, map.GetProperty("features")[0].GetProperty("place").GetProperty("id").GetGuid());
        var places = await client.GetFromJsonAsync<JsonElement>($"{Api}/{Campus}/places?revisionId={revision}&q=212%D0%9B");
        Assert.Equal(Room, Assert.Single(places.GetProperty("items").EnumerateArray()).GetProperty("id").GetGuid());
        var firstPage = await client.GetFromJsonAsync<JsonElement>($"{Api}/{Campus}/places?revisionId={revision}&limit=1");
        var cursor = firstPage.GetProperty("nextCursor").GetString();
        Assert.False(string.IsNullOrEmpty(cursor));
        await Problem(client.GetAsync($"{Api}/{Campus}/places?revisionId={revision}&q=212&cursor={cursor}"),
            HttpStatusCode.BadRequest, "invalid_request");

        await Route(client, revision, Entrance, Room, "standard", 15, "stairs");
        await Route(client, revision, Entrance, Room, "step_free", 55, "elevator");
        await Route(client, revision, Entrance, OtherEntrance, "step_free", 15, "entrance");
        await Problem(RequestRoute(client, revision, Room, Entrance, "step_free"),
            HttpStatusCode.UnprocessableEntity, "route_unavailable");
    }

    [Fact]
    public async Task Publish_WhenTwoUpdatesShareTheBase_ActivatesOnlyOne()
    {
        await using var app = new RoutingApp();
        using var client = await app.StartAsync();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "routing-test-token");
        var original = await File.ReadAllBytesAsync(Path.Combine(AppContext.BaseDirectory, "fixtures", "campus.json"));
        var basis = await app.EditAsync(publisher => publisher.ImportAsync(original, default));
        await app.EditAsync(publisher => publisher.PublishAsync(Campus, basis, default));

        var invalid = JsonSerializer.SerializeToUtf8Bytes(new
        {
            schemaVersion = 1,
            campusId = Campus,
            baseRevisionId = basis,
            importId = Guid.NewGuid(),
            nodes = new { remove = new[] { Guid.NewGuid() } }
        });
        var validation = await Assert.ThrowsAsync<RoutingFailure>(() => app.EditAsync(publisher => publisher.ImportAsync(invalid, default)));
        Assert.Equal("invalid_request", validation.Code);

        var source = JsonNode.Parse(original)!["sources"]!["upsert"]![0]!["id"]!.GetValue<Guid>();
        var draftPackage = JsonSerializer.SerializeToUtf8Bytes(new
        {
            schemaVersion = 1,
            campusId = Campus,
            baseRevisionId = basis,
            importId = Guid.NewGuid(),
            buildings = new { upsert = new[] { new { id = Guid.NewGuid(), code = "T3", kind = "academic", nameRu = "Новый", nameEn = "New", sourceId = source } } }
        });
        var first = await app.EditAsync(publisher => publisher.ImportAsync(draftPackage, default));
        var retry = await app.EditAsync(publisher => publisher.ImportAsync(draftPackage, default));
        Assert.Equal(first, retry);
        var changed = draftPackage.Concat(Encoding.UTF8.GetBytes(" ")).ToArray();
        var conflict = await Assert.ThrowsAsync<RoutingFailure>(() => app.EditAsync(publisher => publisher.ImportAsync(changed, default)));
        Assert.Equal("import_id_conflict", conflict.Code);

        var second = await app.EditAsync(publisher => publisher.ImportAsync(JsonSerializer.SerializeToUtf8Bytes(new
        { schemaVersion = 1, campusId = Campus, baseRevisionId = basis, importId = Guid.NewGuid(), nameEn = "Renamed" }), default));
        var results = await Task.WhenAll(new[] { first, second }.Select(async draft =>
        {
            try { return await app.EditAsync(publisher => publisher.PublishAsync(Campus, draft, default)); }
            catch (RoutingFailure error)
            {
                Assert.Equal("map_revision_changed", error.Code);
                return Guid.Empty;
            }
        }));
        var active = Assert.Single(results, id => id != Guid.Empty);
        var stale = await Problem(client.GetAsync($"{Api}/{Campus}?revisionId={basis}"), HttpStatusCode.Conflict, "map_revision_changed");
        Assert.Equal(active, stale.GetProperty("revisionId").GetGuid());
        await Route(client, active, Entrance, Room, "step_free", 55, "elevator");
    }

    private static Task<HttpResponseMessage> RequestRoute(HttpClient client, Guid revision, Guid from, Guid to, string profile) =>
        client.PostAsJsonAsync($"{Api}/{Campus}/routes", new { revisionId = revision, fromPlaceId = from, toPlaceId = to, profile });

    private static async Task Route(HttpClient client, Guid revision, Guid from, Guid to, string profile, int duration, string mode)
    {
        using var response = await RequestRoute(client, revision, from, to, profile);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var result = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(duration, result.GetProperty("durationSeconds").GetInt32());
        Assert.Contains(result.GetProperty("segments").EnumerateArray(),
            segment => segment.GetProperty("kind").GetString() == "transition" && segment.GetProperty("mode").GetString() == mode);
    }

    private static async Task<JsonElement> Problem(Task<HttpResponseMessage> operation, HttpStatusCode status, string code)
    {
        using var response = await operation;
        Assert.Equal(status, response.StatusCode);
        var result = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(code, result.GetProperty("code").GetString());
        return result;
    }
}
