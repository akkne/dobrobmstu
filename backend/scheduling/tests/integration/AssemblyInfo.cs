using Xunit;

// Integration classes share the same disposable database and migrate it on startup.
[assembly: CollectionBehavior(DisableTestParallelization = true)]
