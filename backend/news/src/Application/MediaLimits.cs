namespace News.Application;

public sealed record MediaLimits(long ImageBytes, long PdfBytes, long VideoBytes, long ArticleBytes, int Attachments)
{
    public long MaximumUploadBytes => Math.Max(ImageBytes, Math.Max(PdfBytes, VideoBytes));
}
