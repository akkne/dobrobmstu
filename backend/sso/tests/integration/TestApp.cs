using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Sso.Application;
using Sso.Domain;
using Sso.Infrastructure;
using Xunit;

namespace Sso.Tests;

internal sealed class TestApp(bool mail, IStudyGroupCatalog? studyGroups = null) : WebApplicationFactory<Program>
{
    public const string Password = "sample-passphrase-one";
    public const string TelegramServiceKey = "fixture-only-telegram-service-key-for-tests";
    public const string NewPassword = "sample-passphrase-two";
    public TestClock Clock { get; } = new();
    private readonly string _connection = new NpgsqlConnectionStringBuilder(
        Environment.GetEnvironmentVariable("SSO_TEST_CONNECTION") ??
        throw new InvalidOperationException("Set SSO_TEST_CONNECTION to the PostgreSQL test server."))
    { Database = $"sso_test_{Guid.NewGuid():N}", Pooling = false }.ConnectionString;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Sso", _connection);
        builder.UseSetting("SSO_EMAIL_ENABLED", mail.ToString());
        builder.UseSetting("StudyGroupCatalog:BaseUrl", "");
        builder.UseSetting("Telegram:BotName", "FixtureBot");
        builder.UseSetting("Telegram:ServiceKey", TelegramServiceKey);
        builder.ConfigureServices(services =>
        {
            services.AddSingleton<TimeProvider>(Clock);
            if (studyGroups is not null) services.AddSingleton(studyGroups);
        });
    }

    public async Task<HttpClient> StartAsync(bool cookies = false)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDatabase>();
        await db.Database.MigrateAsync();
        Assert.False(db.Database.HasPendingModelChanges());
        await db.Database.MigrateAsync();
        return CreateClient(new() { BaseAddress = new Uri("https://localhost/api/v1/"), HandleCookies = cookies });
    }

    public override async ValueTask DisposeAsync()
    {
        await using var db = new IdentityDatabase(new DbContextOptionsBuilder<IdentityDatabase>().UseNpgsql(_connection).Options);
        await db.Database.EnsureDeletedAsync();
        await base.DisposeAsync();
    }

    public async Task<string?> ReadMailAsync(string email, MailPurpose purpose)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDatabase>();
        return await (from message in db.MockPaymentMailbox
                      join action in db.EmailActions on message.EmailActionId equals action.Id
                      where message.Recipient == email && action.Purpose == purpose
                      select message.Token).SingleOrDefaultAsync();
    }

    public async Task CreateAdminAsync(string email)
    {
        using var scope = Services.CreateScope();
        var services = scope.ServiceProvider;
        await services.GetRequiredService<ITransaction>().RunAsync(() => Task.FromResult(
            services.GetRequiredService<IAccountService>().Register(email, "Admin", Password, Role.Admin)), default);
    }

    public static Task<HttpResponseMessage> RegisterAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("users", new { email, displayName = "Test Student", password = Password });

    public static async Task<TokenPair> LoginAsync(HttpClient client, string email, string password = Password)
    {
        var response = await client.PostAsJsonAsync("session", new { login = email, password });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<TokenPair>(JsonOptions))!;
    }

    public static System.Text.Json.JsonSerializerOptions JsonOptions { get; } = new(System.Text.Json.JsonSerializerDefaults.Web)
    {
        Converters = { new System.Text.Json.Serialization.JsonStringEnumConverter<Role>() }
    };

    public static void UseToken(HttpClient client, string token) =>
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
}
