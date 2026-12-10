namespace Routing.Domain;

internal sealed record Campus(Guid Id, string Slug)
{
    public Guid? ActiveRevisionId { get; set; }
}
