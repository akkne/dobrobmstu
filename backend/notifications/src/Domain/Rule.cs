using System.Text.Json.Serialization;

namespace Notifications.Domain;

public sealed record Rule([property: JsonRequired] bool Enabled, [property: JsonRequired] int LeadMinutes);
