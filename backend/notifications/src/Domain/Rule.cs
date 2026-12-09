namespace Notifications.Domain;

public sealed record Rule(bool Enabled, int LeadMinutes);
