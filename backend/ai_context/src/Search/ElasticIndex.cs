using System.Net;
using System.Text;
using System.Text.Json;
using AiContext.Events;
using AiContext.Storage;

namespace AiContext.Search;

public sealed class ElasticIndex(IHttpClientFactory factory, IConfiguration config) : ISearchIndex
{
    public const int CandidateLimit = 64;
    private readonly string _index = config["Elasticsearch:Index"] ?? "ai-context-v1";

    public async Task WriteAsync(Projection projection, CancellationToken ct)
    {
        using var facts = JsonDocument.Parse(projection.Facts);
        var text = projection.Suppressed ? "" : string.Join(' ', facts.RootElement.EnumerateObject()
            .Where(x => x.Name is "title" or "roomId" or "groupId" or "offeringId").Select(x => x.Value.GetString())
            .Prepend(projection.EntityId).Prepend(projection.EntityType));
        var document = new { projection.Source, projection.EntityType, projection.EntityId, projection.EntityVersion, projection.Suppressed, text };
        var id = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{projection.Source}/{projection.EntityType}/{projection.EntityId}"))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        using var client = factory.CreateClient("elastic");
        using var response = await client.PutAsJsonAsync($"{_index}/_doc/{id}?version={projection.EntityVersion}&version_type=external_gte", document, ct);
        if (response.StatusCode == HttpStatusCode.Conflict)
        {
            using var error = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
            if (error.RootElement.GetProperty("error").GetProperty("type").GetString() == "version_conflict_engine_exception") return;
        }
        response.EnsureSuccessStatusCode();
    }

    public async Task<IReadOnlyList<Candidate>> SearchAsync(string query, CancellationToken ct)
    {
        using var client = factory.CreateClient("elastic");
        var body = new
        {
            size = CandidateLimit,
            _source = new[] { "source", "entityType", "entityId", "entityVersion" },
            query = new { @bool = new { must = new { match = new { text = query } }, filter = new { term = new { suppressed = false } } } }
        };
        using var response = await client.PostAsJsonAsync($"{_index}/_search?allow_partial_search_results=false", body, ct);
        if (response.StatusCode == HttpStatusCode.NotFound)
        {
            using var error = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
            if (error.RootElement.GetProperty("error").GetProperty("type").GetString() == "index_not_found_exception")
                throw new MissingIndexException();
        }
        response.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
        var root = doc.RootElement;
        if (root.GetProperty("timed_out").GetBoolean() || root.GetProperty("_shards").GetProperty("failed").GetInt32() != 0)
            throw new HttpRequestException("Incomplete search");
        var hits = new List<Candidate>();
        foreach (var hit in root.GetProperty("hits").GetProperty("hits").EnumerateArray())
        {
            var item = hit.GetProperty("_source").Deserialize<Candidate>(JsonSerializerOptions.Web);
            if (item == null || !Streams.Topics.Values.Contains(item.Source) || !Streams.Identifier(item.EntityType)
                || !Streams.Identifier(item.EntityId) || item.EntityVersion < 1) throw new JsonException("Invalid document reference");
            hits.Add(item);
        }
        return hits;
    }
}
