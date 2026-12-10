using System.Net;
using System.Text;
using System.Text.Json;
using AiContext.Events;
using AiContext.Library;
using AiContext.Storage;

namespace AiContext.Search;

public sealed class ElasticIndex(IHttpClientFactory factory, IConfiguration config) : ISearchIndex
{
    public const int CandidateLimit = 64;
    private readonly string _index = config["Elasticsearch:Index"] ?? "ai-context-v1";
    private readonly string _library = config["Elasticsearch:LibraryIndex"] ?? "ai-library-v1";

    public async Task WriteAsync(Projection projection, CancellationToken ct)
    {
        using var facts = JsonDocument.Parse(projection.Facts);
        var text = projection.Suppressed ? "" : string.Join(' ', SearchText.Terms(projection.EntityType, projection.EntityId, facts.RootElement));
        var document = new { projection.Source, projection.EntityType, projection.EntityId, projection.EntityVersion, projection.Suppressed, text };
        var id = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{projection.Source}/{projection.EntityType}/{projection.EntityId}"))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        using var client = factory.CreateClient("elastic");
        await EnsureIndexAsync(client, _index, new
        {
            source = Keyword(),
            entityType = Keyword(),
            entityId = Keyword(),
            entityVersion = new { type = "long" },
            suppressed = new { type = "boolean" },
            text = Russian()
        }, ct);
        await WriteAsync(client, _index, id, projection.EntityVersion, document, ct);
    }

    public async Task WriteLibraryAsync(LibraryRecord record, CancellationToken ct)
    {
        using var client = factory.CreateClient("elastic");
        await EnsureIndexAsync(client, _library, new
        {
            source = Keyword(),
            entityType = Keyword(),
            entityId = Keyword(),
            entityVersion = new { type = "long" },
            suppressed = new { type = "boolean" },
            isbn = Keyword(),
            title = Russian(),
            authors = Russian(),
            subjects = Russian(),
            publisher = Russian()
        }, ct);
        var document = new
        {
            source = LibraryCatalog.Source,
            entityType = LibraryCatalog.Kind,
            entityId = record.Id,
            entityVersion = record.Version,
            suppressed = record.Withdrawn,
            title = record.Withdrawn ? null : NormalizeText(record.Title),
            authors = record.Withdrawn ? [] : record.Authors,
            subjects = record.Withdrawn ? [] : record.Subjects.Select(NormalizeText).ToArray(),
            publisher = record.Withdrawn ? null : record.Publisher,
            isbn = record.Withdrawn ? null : record.Isbn
        };
        await WriteAsync(client, _library, record.Id, record.Version, document, ct);
    }

    private static object Keyword() => new { type = "keyword" };
    private static object Russian() => new { type = "text", analyzer = "russian" };
    private static string NormalizeText(string text) => text.Replace("C++", "cpp", StringComparison.OrdinalIgnoreCase)
        .Replace("С++", "cpp", StringComparison.OrdinalIgnoreCase)
        .Replace("C#", "csharp", StringComparison.OrdinalIgnoreCase)
        .Replace("С#", "csharp", StringComparison.OrdinalIgnoreCase);

    private static async Task EnsureIndexAsync(HttpClient client, string index, object properties, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(HttpMethod.Head, index);
        using var head = await client.SendAsync(request, ct);
        if (head.IsSuccessStatusCode) return;
        if (head.StatusCode != HttpStatusCode.NotFound) head.EnsureSuccessStatusCode();
        using var create = await client.PutAsJsonAsync(index, new
        {
            settings = new { number_of_shards = 1, number_of_replicas = 0 },
            mappings = new { dynamic = "strict", properties }
        }, ct);
        if (create.StatusCode == HttpStatusCode.BadRequest &&
            await ErrorTypeAsync(create, ct) == "resource_already_exists_exception") return;
        create.EnsureSuccessStatusCode();
    }

    private static async Task WriteAsync(HttpClient client, string index, string id, long version, object document, CancellationToken ct)
    {
        using var response = await client.PutAsJsonAsync(
            $"{index}/_doc/{Uri.EscapeDataString(id)}?version={version}&version_type=external_gte", document, ct);
        if (response.StatusCode == HttpStatusCode.Conflict &&
            await ErrorTypeAsync(response, ct) == "version_conflict_engine_exception") return;
        response.EnsureSuccessStatusCode();
    }

    public Task<IReadOnlyList<Candidate>> SearchAsync(string query, CancellationToken ct)
    {
        var match = new
        {
            @bool = new
            {
                should = new object[] { new { match = new { text = query } }, new { term = new { entityId = query } } },
                minimum_should_match = 1
            }
        };
        return FindAsync(_index, match, CandidateLimit, false, ct);
    }

    public Task<IReadOnlyList<Candidate>> SearchLibraryAsync(string query, CancellationToken ct)
    {
        var isbn = LibraryCatalog.NormalizeIsbn(query);
        object match = isbn != null ? new { term = new { isbn } } : new
        {
            multi_match = new
            {
                query = NormalizeText(query),
                fields = new[] { "title^4", "authors^3", "subjects^2", "publisher" },
                type = "cross_fields",
                @operator = "and"
            }
        };
        return FindAsync(_library, match, 8, true, ct);
    }

    private async Task<IReadOnlyList<Candidate>> FindAsync(string index, object match, int limit, bool library, CancellationToken ct)
    {
        using var client = factory.CreateClient("elastic");
        var body = new
        {
            size = limit,
            _source = new[] { "source", "entityType", "entityId", "entityVersion" },
            query = new { @bool = new { must = match, filter = new { term = new { suppressed = false } } } }
        };
        using var response = await client.PostAsJsonAsync($"{index}/_search?allow_partial_search_results=false", body, ct);
        if (response.StatusCode == HttpStatusCode.NotFound &&
            await ErrorTypeAsync(response, ct) == "index_not_found_exception") throw new MissingIndexException();
        response.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
        var root = doc.RootElement;
        if (root.GetProperty("timed_out").GetBoolean() || root.GetProperty("_shards").GetProperty("failed").GetInt32() != 0)
            throw new HttpRequestException("Incomplete search");
        var hits = new List<Candidate>();
        foreach (var hit in root.GetProperty("hits").GetProperty("hits").EnumerateArray())
        {
            var item = hit.GetProperty("_source").Deserialize<Candidate>(JsonSerializerOptions.Web);
            if (item == null || !Streams.Identifier(item.EntityType) || !Streams.Identifier(item.EntityId) || item.EntityVersion < 1 ||
                (library ? item.Source != LibraryCatalog.Source || item.EntityType != LibraryCatalog.Kind : !Streams.Topics.Values.Contains(item.Source)))
                throw new JsonException("Invalid document reference");
            hits.Add(item);
        }
        return hits;
    }

    private static async Task<string?> ErrorTypeAsync(HttpResponseMessage response, CancellationToken ct)
    {
        using var error = JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(ct));
        return error.RootElement.GetProperty("error").GetProperty("type").GetString();
    }
}
