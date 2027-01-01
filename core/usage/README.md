# Usage worker

Route `usage.handles(tag)` on a worker. Pass `usage.Paths { claude_projects, codex_sessions, cache, database }` to `usage.answer(tag, payload, paths)`. All fields are trusted absolute paths. Use the projects and sessions directories themselves, a private cache directory under the core data directory, and the main SQLite file. Pass failures through `error.json()`. No credentials or outbound requests are needed.

The cache contains counts, dates, model names, project paths and session and message identifiers. It omits transcript text. A cache hit still reads these summaries to reconcile duplicate messages across files and apply the requested date range, zone and model filter. A growing file gets a 4 KiB boundary check. Unfinished last lines are reconsidered on the next read. A missing or unwritable cache falls back to scanning. Memory scales with matching identifiers and the longest line. Cache generations from removed or rewritten files can be deleted offline.

The frozen usage schema has no project dimension. Each bucket includes an extra `projectPath` for clients that preserve it. Keep `sourcePath` equal to the provider fingerprint path so client-side multi-host merging works. The reference service downloads LiteLLM prices. This package has an offline subset of estimates and preserves reported costs. It does not apply user price overrides, model aliases, or local app-session attribution. The limits UI refreshes via `server.refreshProviders`. Omit provider `usageLimits` and send `usageLimitSources: []` when requested. No separate limits RPC exists.

The process signal helper uses Linux pidfds via isolated `/usr/bin/python3` and refuses requests if unavailable. The database status reads the committed SQLite header, which can lag a live WAL.

## Additional server calls for app routing

These names all have the `server.` prefix. They are outside this worker. Prefer the owning package's real answer where available.

| Calls | Reply when unavailable |
| --- | --- |
| probe | `{"serverTime":"<current ISO UTC>"}` or `{}` |
| reportClientError | `false` when no report was queued |
| discoverSourceControl | Route to hosts. Empty reply is `{"versionControlSystems":[],"sourceControlProviders":[]}` |
| getWrappedHistory | `{"threads":[],"models":[],"prompts":[],"settled":[],"turns":[],"tasks":[]}` |
| checkSecretSource | `{"_tag":"Failed","detail":"Secret resolution unavailable."}` |
| checkOtlpEndpoint | `{"_tag":"Unreachable","timedOut":false}` |
| retryResourceTelemetry | `accepted: false` with a full ResourceTelemetrySnapshot, including unavailable health, empty processes, groups, power and attribution |
| setTelemetryTier | Return ServerTelemetryStatus with the saved configuredTier and effectiveTier off if no telemetry is sent |
| prepareTriage | Fail with `{"_tag":"ServerPrepareTriageError"}` |
| runStorageCleanup | Manual StorageCleanupReport with ISO startedAt and finishedAt, empty entries, zero counts for removed, kept and failed, zero omittedCount and bytesFreed |
| reclaimDatabaseSpace | Fail with DatabaseReclaimError and reason |
| updateProvider | Fail with ServerProviderUpdateError, provider and reason |
| updateServer, updateServerWithProgress, commitDesktopUpdate | Fail with ServerSelfUpdateError and reason, including the stream exit |
| searchAcpRegistry | `{"agents":[]}` |
| listAcpRegistrySessions | `{"sessions":[],"nextCursor":null,"canLoad":false,"canResume":false,"canDelete":false}` |
| listAcpRegistryProviders | `{"providers":[]}` |
| acceptAcpRegistryUrlAuth | `{"accepted":false}` |
| prepareAcpRegistryAgent, uninstallAcpRegistryManagedBinary, importAcpRegistrySession, deleteAcpRegistrySession, setAcpRegistryProvider, disableAcpRegistryProvider, logoutAcpRegistry | Fail with AcpRegistryOperationError, reason registry_unavailable and a message |
