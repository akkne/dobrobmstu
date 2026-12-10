using System.Xml;
using System.Xml.Linq;
using Integrations.Application;

namespace Integrations.Infrastructure.Providers.Apple;

internal static class CalDavXml
{
    internal static readonly XNamespace Dav = "DAV:";
    internal static readonly XNamespace Cal = "urn:ietf:params:xml:ns:caldav";
    internal static readonly XNamespace CalendarServer = "http://calendarserver.org/ns/";

    internal static async Task<XElement> ReadAsync(HttpResponseMessage response, CancellationToken token)
    {
        try
        {
            using var stream = await response.Content.ReadAsStreamAsync(token);
            using var reader = XmlReader.Create(stream, new XmlReaderSettings
            {
                Async = true,
                DtdProcessing = DtdProcessing.Prohibit,
                XmlResolver = null,
                MaxCharactersInDocument = ProviderHttp.MaxBodyBytes
            });
            var document = await XDocument.LoadAsync(reader, LoadOptions.None, token);
            return document.Root ?? throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        catch (XmlException)
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
    }

    internal static IEnumerable<XElement> Responses(XElement multistatus)
    {
        if (multistatus.Name != Dav + "multistatus")
        {
            throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);
        }
        return multistatus.Elements(Dav + "response");
    }

    internal static string Href(XElement response) => response.Element(Dav + "href")?.Value
        ?? throw ProviderHttp.Error(IntegrationErrorCategory.InvalidProviderResponse);

    internal static XElement? Property(XElement response, XName name) =>
        response.Elements(Dav + "propstat").Where(item => HasStatus(item, 200))
            .Select(item => item.Element(Dav + "prop")?.Element(name)).FirstOrDefault(item => item is not null);

    internal static bool HasStatus(XElement response, int status) =>
        response.Element(Dav + "status")?.Value.Split(' ', StringSplitOptions.RemoveEmptyEntries).Skip(1).FirstOrDefault()
            == status.ToString(System.Globalization.CultureInfo.InvariantCulture);

    internal static XElement PropFind(params XName[] names) =>
        new(Dav + "propfind", new XElement(Dav + "prop", names.Select(name => new XElement(name))));
}
