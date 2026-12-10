using News.Domain;

namespace News.Application;

public sealed record MediaLink(Attachment Attachment, Uri SignedUrl);
