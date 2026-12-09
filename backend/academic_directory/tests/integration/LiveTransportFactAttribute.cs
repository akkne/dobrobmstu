using Xunit;

namespace AcademicDirectory.Tests;

internal sealed class LiveTransportFactAttribute : FactAttribute
{
    public LiveTransportFactAttribute()
    {
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ACADEMIC_DIRECTORY_TEST_KAFKA")) ||
            string.IsNullOrEmpty(Environment.GetEnvironmentVariable("ACADEMIC_DIRECTORY_TEST_REDIS")))
            Skip = "Set ACADEMIC_DIRECTORY_TEST_KAFKA and ACADEMIC_DIRECTORY_TEST_REDIS to isolated test services.";
    }
}
