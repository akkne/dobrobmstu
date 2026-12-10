using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Routing.Application;
using Routing.Domain;
using Routing.Infrastructure;

namespace Routing.Http;

internal static class RoutingCommands
{
    private static readonly Guid SeedCampus = Guid.Parse("2153fc00-adf9-5bc5-8e97-38dee42c660c");

    internal static async Task<int> RunAsync(IServiceProvider services, string[] args)
    {
        await using var scope = services.CreateAsyncScope();
        var provider = scope.ServiceProvider;
        var publisher = provider.GetRequiredService<MapPublisher>();
        var cancellation = CancellationToken.None;

        try
        {
            switch (args)
            {
                case ["migrate"]:
                    await provider.GetRequiredService<RoutingDb>().Database.MigrateAsync(cancellation);
                    break;
                case ["import", var file]:
                    Console.WriteLine(await publisher.ImportAsync(await ReadAsync(file), cancellation));
                    break;
                case ["publish", var campusId, var revisionId] when Guid.TryParse(campusId, out var campus) &&
                    Guid.TryParse(revisionId, out var revision):
                    Console.WriteLine(await publisher.PublishAsync(campus, revision, cancellation));
                    break;
                case ["initialize"]:
                    await provider.GetRequiredService<RoutingDb>().Database.MigrateAsync(cancellation);
                    await SeedAsync(provider, publisher, cancellation);
                    break;
                case ["seed"]:
                    await SeedAsync(provider, publisher, cancellation);
                    break;
                default:
                    Console.Error.WriteLine("Usage: initialize | migrate | seed | import <path> | publish <campusId> <revisionId>");
                    return 2;
            }
        }
        catch (RoutingFailure error)
        {
            Console.Error.WriteLine($"{error.Code}: {error.Message}");
            return 1;
        }
        catch (JsonException error)
        {
            Console.Error.WriteLine($"invalid_request: Invalid package at {error.Path}.");
            return 1;
        }
        catch (IOException error)
        {
            Console.Error.WriteLine($"invalid_request: {error.Message}");
            return 1;
        }
        return 0;
    }

    private static async Task SeedAsync(IServiceProvider provider, MapPublisher publisher, CancellationToken cancellation)
    {
        var store = provider.GetRequiredService<IRoutingStore>();
        if ((await store.CampusAsync(SeedCampus, cancellation))?.ActiveRevisionId is null)
        {
            var imported = await publisher.ImportAsync(
                await ReadAsync(Path.Combine(AppContext.BaseDirectory, "Data", "bauman-catalog.json")), cancellation);
            Console.WriteLine(await publisher.PublishAsync(SeedCampus, imported, cancellation));
        }
    }

    private static async Task<byte[]> ReadAsync(string path)
    {
        await using var stream = File.OpenRead(path);
        if (stream.Length > 16 * 1024 * 1024)
            throw RoutingRules.Invalid("Map package exceeds 16 MiB.");
        var content = new byte[stream.Length];
        await stream.ReadExactlyAsync(content);
        if (stream.ReadByte() != -1)
            throw RoutingRules.Invalid("Map package was modified while reading.");
        return content;
    }
}
