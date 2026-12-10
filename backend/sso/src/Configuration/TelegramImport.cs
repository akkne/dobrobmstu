using Sso.Application;

namespace Sso.Configuration;

internal static class TelegramImport
{
    internal static async Task RunAsync(IServiceProvider services, TextReader input, TextWriter output)
    {
        var transaction = services.GetRequiredService<ITransaction>();
        var links = services.GetRequiredService<TelegramLinks>();
        var imported = 0;
        var skipped = 0;
        while (await input.ReadLineAsync() is { } line)
        {
            var fields = line.Split('\t');
            if (fields.Length != 3 || !Guid.TryParse(fields[0], out var account) ||
                !long.TryParse(fields[1], out var chat) || fields[2] is not ("ru" or "en"))
                throw new FormatException("Expected account UUID, private chat ID and ru/en in a tab-separated row.");
            if (await transaction.RunAsync(() => links.ImportAsync(account, chat, fields[2], default), default))
                imported++;
            else
                skipped++;
        }
        await output.WriteLineAsync($"Telegram links imported={imported} skipped={skipped}");
    }
}
