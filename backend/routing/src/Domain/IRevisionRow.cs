namespace Routing.Domain;

internal interface IRevisionRow
{
    Guid RevisionId { get; set; }
    Guid Id { get; }
}
