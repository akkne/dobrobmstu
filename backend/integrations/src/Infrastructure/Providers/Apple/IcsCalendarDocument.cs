using System.Text;
using Integrations.Application;

namespace Integrations.Infrastructure.Providers.Apple;

internal sealed record IcsCalendarDocument(IReadOnlyList<string> Lines, IReadOnlyList<IcsEventBlock> Events)
{
    internal static IcsCalendarDocument Parse(string text)
    {
        var lines = Unfold(text);
        if (lines.Count < 2 || !string.Equals(lines[0], "BEGIN:VCALENDAR", StringComparison.OrdinalIgnoreCase)
            || !string.Equals(lines[^1], "END:VCALENDAR", StringComparison.OrdinalIgnoreCase))
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }

        var stack = new Stack<string>();
        var events = new List<IcsEventBlock>();
        var start = -1;
        var properties = new List<IcsProperty>();
        for (var index = 0; index < lines.Count; index++)
        {
            var property = IcsProperty.Parse(lines[index]);
            if (property.Name == "BEGIN")
            {
                var component = property.Value.ToUpperInvariant();
                stack.Push(component);
                if (stack.Count == 2 && component == "VEVENT")
                {
                    start = index;
                    properties = [];
                }
                if (stack.Count > 10)
                {
                    throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
                }
            }
            else if (property.Name == "END")
            {
                if (!stack.TryPop(out var opened) || !string.Equals(opened, property.Value, StringComparison.OrdinalIgnoreCase))
                {
                    throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
                }
                if (start >= 0 && opened == "VEVENT" && stack.Count == 1)
                {
                    events.Add(new IcsEventBlock(start, index, properties));
                    start = -1;
                }
            }
            else if (start >= 0 && stack.Count == 2)
            {
                properties.Add(property);
            }
        }

        if (stack.Count != 0)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        return new IcsCalendarDocument(lines, events);
    }

    internal static string Serialize(IEnumerable<string> lines)
    {
        var result = new StringBuilder();
        foreach (var line in lines)
        {
            var count = 0;
            foreach (var rune in line.EnumerateRunes())
            {
                if (count + rune.Utf8SequenceLength > 75)
                {
                    result.Append("\r\n ");
                    count = 1;
                }
                result.Append(rune);
                count += rune.Utf8SequenceLength;
            }

            result.Append("\r\n");
        }
        return result.ToString();
    }

    private static List<string> Unfold(string text)
    {
        var lines = new List<string>();
        using var reader = new StringReader(text);
        var current = new StringBuilder();
        while (reader.ReadLine() is { } line)
        {
            if (line.Length > 0 && line[0] is ' ' or '\t' && current.Length > 0)
            {
                current.Append(line.AsSpan(1));
            }
            else
            {
                if (current.Length > 0)
                {
                    lines.Add(current.ToString());
                }
                current.Clear();
                current.Append(line);
            }

            if (current.Length > 524288 || lines.Count > 100_000)
            {
                throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
            }
        }
        if (current.Length > 0)
        {
            lines.Add(current.ToString());
        }
        return lines;
    }
}
