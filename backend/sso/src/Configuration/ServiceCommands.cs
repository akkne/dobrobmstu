using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Sso.Application;
using Sso.Domain;
using Sso.Infrastructure;

namespace Sso.Configuration;

internal static class ServiceCommands
{
    private const string Migrate = "migrate";
    private const string CreateAdmin = "create-admin";

    private const string ImportTelegram = "import-telegram-links";

    internal static async Task<bool> TryRunAsync(string[] args, IServiceProvider provider)
    {
        if (args is not ([Migrate] or [CreateAdmin] or [ImportTelegram]))
            return false;

        await using var scope = provider.CreateAsyncScope();
        var services = scope.ServiceProvider;
        if (args[0] == Migrate)
        {
            await services.GetRequiredService<IdentityDatabase>().Database.MigrateAsync();
        }
        else if (args[0] == ImportTelegram)
        {
            await TelegramImport.RunAsync(services, Console.In, Console.Out);
        }
        else
        {
            var admin = services.GetRequiredService<IOptions<AdminOptions>>().Value;
            var accounts = services.GetRequiredService<IAccountService>();
            await services.GetRequiredService<ITransaction>().RunAsync(() => Task.FromResult(
                accounts.Register(admin.Email, admin.DisplayName, admin.Password, Role.Admin)), CancellationToken.None);
        }
        return true;
    }
}
