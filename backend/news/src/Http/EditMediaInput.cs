using News.Domain;

namespace News.Http;

internal sealed record EditMediaInput(long Revision, Guid? CoverAttachmentId, IReadOnlyList<AttachmentEdit>? Attachments);
