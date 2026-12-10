namespace News.Application;

public sealed record UploadFile(Stream Content, string DisplayName, string MediaType, long SizeBytes, string Checksum);
