using Notifications.Domain;
using Xunit;

namespace Notifications.Tests;

public sealed class PreferenceTests
{
    [Theory]
    [InlineData(-1, false)]
    [InlineData(0, true)]
    [InlineData(1440, true)]
    [InlineData(1441, false)]
    public void Preferences_ValidateEachLead(int minutes, bool valid)
    {
        var prefs = Preferences.Initial;
        prefs.Types["event"] = new Rule(true, minutes);
        Assert.Equal(valid, prefs.IsValid());
        prefs.Types.Remove("grades");
        Assert.False(prefs.IsValid());
    }
}
