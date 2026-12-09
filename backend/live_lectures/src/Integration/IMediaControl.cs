namespace LiveLectures;

public interface IMediaControl
{
    Task CloseAsync(Guid roomId, Guid? admissionId, CancellationToken cancellationToken);
    Task RecoverAsync(CancellationToken cancellationToken);
    Task<IReadOnlySet<Guid>> ConnectedAdmissionsAsync(Guid roomId, CancellationToken cancellationToken);
}
