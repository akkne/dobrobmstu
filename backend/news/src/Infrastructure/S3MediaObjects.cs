using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.Extensions.Options;
using News.Application;
using News.Configuration;
using News.Domain;

namespace News.Infrastructure;

internal sealed class S3MediaObjects : IMediaObjects, IDisposable
{
    private readonly MediaOptions _options;
    private readonly IAmazonS3? _s3;

    public S3MediaObjects(IOptions<MediaOptions> options)
    {
        _options = options.Value;
        if (!_options.Enabled)
            return;
        _s3 = new AmazonS3Client(_options.AccessKey!, _options.SecretKey!, new AmazonS3Config
        {
            ServiceURL = _options.Endpoint,
            AuthenticationRegion = "us-east-1",
            ForcePathStyle = true,
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
            MaxErrorRetry = 0,
            Timeout = TimeSpan.FromSeconds(90)
        });
    }

    private IAmazonS3 Client => _s3 ?? throw new NewsException(NewsError.MediaUnavailable);

    public async Task PutAsync(string key, UploadFile file, CancellationToken ct)
    {
        try
        {
            await Client.PutObjectAsync(new PutObjectRequest
            {
                BucketName = _options.Bucket,
                Key = key,
                InputStream = file.Content,
                ContentType = file.MediaType,
                AutoCloseStream = false,
                UseChunkEncoding = false
            }, ct);
        }
        catch (Exception ex) when (ex is AmazonClientException or AmazonServiceException or HttpRequestException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new NewsException(NewsError.MediaUnavailable);
        }
    }

    public async Task DeleteAsync(string key, CancellationToken ct)
    {
        try
        {
            await Client.DeleteObjectAsync(_options.Bucket, key, ct);
        }
        catch (Exception ex) when (ex is AmazonClientException or AmazonServiceException or HttpRequestException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new NewsException(NewsError.MediaUnavailable);
        }
    }

    public async Task<Uri> SignReadAsync(string key, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        try
        {
            return new Uri(await Client.GetPreSignedURLAsync(new GetPreSignedUrlRequest
            {
                BucketName = _options.Bucket,
                Key = key,
                Verb = HttpVerb.GET,
                Protocol = new Uri(_options.Endpoint!).Scheme == Uri.UriSchemeHttps ? Protocol.HTTPS : Protocol.HTTP,
                Expires = DateTime.UtcNow.AddSeconds(_options.SignSeconds)
            }).WaitAsync(ct));
        }
        catch (Exception ex) when (ex is AmazonClientException or AmazonServiceException or HttpRequestException)
        {
            throw new NewsException(NewsError.MediaUnavailable);
        }
    }

    public async Task ProbeAsync(CancellationToken ct)
    {
        try
        {
            await Client.GetBucketLocationAsync(_options.Bucket, ct);
        }
        catch (Exception ex) when (ex is AmazonClientException or AmazonServiceException or HttpRequestException ||
            ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new NewsException(NewsError.MediaUnavailable);
        }
    }

    public void Dispose() => _s3?.Dispose();
}
