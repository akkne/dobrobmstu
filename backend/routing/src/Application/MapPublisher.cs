using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Routing.Domain;

namespace Routing.Application;

internal sealed class MapPublisher(IRoutingStore store, TimeProvider clock)
{
    private static readonly JsonSerializerOptions PackageOptions = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        NumberHandling = JsonNumberHandling.Strict
    };

    internal async Task<Guid> ImportAsync(byte[] content, CancellationToken cancellation)
    {
        if (content.Length > 16 * 1024 * 1024)
            throw RoutingRules.Invalid("Map package exceeds 16 MiB.");
        var package = JsonSerializer.Deserialize<MapPackage>(content, PackageOptions);
        if (package is null || package.SchemaVersion != 1 || package.CampusId == Guid.Empty || package.ImportId == Guid.Empty)
            throw RoutingRules.Invalid("Provide schemaVersion 1, campusId and importId.");

        var checksum = SHA256.HashData(content);
        return await store.WriteAsync(async () =>
        {
            var existing = await store.ImportedAsync(package.CampusId, package.ImportId, cancellation);
            if (existing is not null)
            {
                if (!checksum.AsSpan().SequenceEqual(existing.PackageSha256))
                    throw new RoutingFailure(409, "import_id_conflict", "The import ID already exists with different contents.");
                return existing.Id;
            }

            var campus = await store.CampusAsync(package.CampusId, cancellation);
            MapRevision? basis = null;
            if (package.BaseRevisionId is Guid baseRevisionId)
            {
                basis = await store.RevisionAsync(package.CampusId, baseRevisionId, cancellation);
                if (basis?.PublishedAt is null)
                    throw RoutingRules.Invalid("The base revision must have been published for this campus.");
            }
            if (campus is null)
            {
                if (!RoutingRules.Text(package.Slug, 80) ||
                    !Regex.IsMatch(package.Slug!, "^[a-z0-9]+(?:-[a-z0-9]+)*$", RegexOptions.CultureInvariant))
                    throw RoutingRules.Invalid("Provide a lowercase campus slug.");
                campus = new Campus(package.CampusId, package.Slug!);
                store.AddCampus(campus);
            }
            else if (package.Slug is not null && package.Slug != campus.Slug)
            {
                throw RoutingRules.Invalid("The campus slug is immutable.");
            }

            var nameRu = package.NameRu ?? basis?.NameRu;
            var nameEn = package.NameEn ?? basis?.NameEn;
            if (!RoutingRules.Text(nameRu) || !RoutingRules.Text(nameEn))
                throw RoutingRules.Invalid("Provide campus names in Russian and English.");

            var data = package.Apply(basis is null ? RoutingData.Empty : await store.DataAsync(basis.Id, cancellation));
            RoutingRules.Validate(data);
            var revision = new MapRevision(Guid.NewGuid(), campus.Id, basis?.Id, package.ImportId, checksum,
                clock.GetUtcNow(), nameRu!, nameEn!);
            store.AddRevision(revision, data);
            return revision.Id;
        }, cancellation);
    }

    internal Task<Guid> PublishAsync(Guid campusId, Guid revisionId, CancellationToken cancellation) =>
        store.WriteAsync(async () =>
        {
            var campus = await store.CampusAsync(campusId, cancellation);
            var revision = await store.RevisionAsync(campusId, revisionId, cancellation);
            if (campus is null || revision is null)
                throw new RoutingFailure(404, "routing_object_not_found", "Campus or revision was not found.");
            if (campus.ActiveRevisionId == revisionId)
                return revisionId;
            if (campus.ActiveRevisionId != revision.BaseRevisionId)
                throw new RoutingFailure(409, "map_revision_changed", "Prepare the package against the active revision.", campus.ActiveRevisionId);

            revision.PublishedAt = clock.GetUtcNow();
            campus.ActiveRevisionId = revisionId;
            return revisionId;
        }, cancellation);
}
