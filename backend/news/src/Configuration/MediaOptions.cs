using News.Application;

namespace News.Configuration;

internal sealed class MediaOptions
{
    [ConfigurationKeyName("NEWS_S3_ENDPOINT")]
    public string? Endpoint { get; set; }
    [ConfigurationKeyName("NEWS_S3_BUCKET")]
    public string Bucket { get; set; } = "news";
    [ConfigurationKeyName("NEWS_S3_ACCESS_KEY")]
    public string? AccessKey { get; set; }
    [ConfigurationKeyName("NEWS_S3_SECRET_KEY")]
    public string? SecretKey { get; set; }
    [ConfigurationKeyName("NEWS_REDIS_CONNECTION")]
    public string? RedisConnection { get; set; }
    [ConfigurationKeyName("NEWS_MEDIA_SIGN_TTL_SECONDS")]
    public int SignSeconds { get; set; } = 300;
    [ConfigurationKeyName("NEWS_MEDIA_CACHE_TTL_SECONDS")]
    public int CacheSeconds { get; set; } = 240;
    [ConfigurationKeyName("NEWS_IMAGE_MAX_MIB")]
    public int ImageMiB { get; set; } = 20;
    [ConfigurationKeyName("NEWS_PDF_MAX_MIB")]
    public int PdfMiB { get; set; } = 50;
    [ConfigurationKeyName("NEWS_VIDEO_MAX_MIB")]
    public int VideoMiB { get; set; } = 500;
    [ConfigurationKeyName("NEWS_ARTICLE_MEDIA_MAX_MIB")]
    public int ArticleMiB { get; set; } = 1024;
    [ConfigurationKeyName("NEWS_MAX_ATTACHMENTS")]
    public int Attachments { get; set; } = 20;

    public bool Enabled => !string.IsNullOrWhiteSpace(Endpoint);
    public MediaLimits Limits => new(ImageMiB * 1_048_576L, PdfMiB * 1_048_576L, VideoMiB * 1_048_576L,
        ArticleMiB * 1_048_576L, Attachments);

    public bool IsValid() =>
        ImageMiB is > 0 and <= 200 && PdfMiB is > 0 and <= 200 &&
        VideoMiB is > 0 and <= 1024 && ArticleMiB is > 0 and <= 16384 &&
        Attachments is > 0 and <= 100 && SignSeconds is > 1 and <= 3600 && CacheSeconds > 0 &&
        CacheSeconds < SignSeconds &&
        (!Enabled || (NewsOptions.IsOrigin(Endpoint) && Bucket.Length is >= 3 and <= 63 &&
            !string.IsNullOrWhiteSpace(AccessKey) && !string.IsNullOrWhiteSpace(SecretKey)));
}
