namespace News.Domain;

public enum NewsError
{
    InvalidInput,
    NotFound,
    ConcurrentUpdate,
    Unauthorized,
    Forbidden,
    MediaTooLarge,
    UnsupportedMedia,
    MediaUnavailable,
    UploadBusy,
    AttachmentInUse,
    IdentityUnavailable
}
