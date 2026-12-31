# chrome-bridge-mcp changelog

User-visible changes to the `chrome-bridge-mcp` Python distribution are documented
here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.7.0] - 2026-12-31

### Added

- Every page tool accepts an optional `tab_id`: the call acts on that tab instead of the
  shared target, at the same time as calls in other tabs. `browser_tab_open` and
  `browser_tab_activate` accept `set_target=false`. Both need extension 0.7.0; with an
  older one the call is refused before anything is sent. Without the new arguments the
  tools work as before.
- With extension 0.7.0, `browser_tabs` can contain `previousIds`, and page results of calls
  with `tab_id` contain the tab's current `tabId`.

### Changed

- An exclusive session holds the shared target instead of the whole browser. Calls that
  name a tab, `browser_instances`, `browser_tabs`, and closing a tab that calls name no
  longer wait for it.
- An unknown Direct API method or an invalid argument is reported without waiting for a
  turn.

## [0.6.0] - 2026-10-15

### Changed

- Released together with extension 0.6.0, which keeps each tab's element refs when
  another tab is selected as the target. The server's own behavior is unchanged.

## [0.5.2] - 2026-10-15

### Changed

- An extension answer that arrives after its command timed out (within 120 seconds) is
  logged and ignored; the extension stays connected. It used to be treated as an unknown
  response ID, which closed the connection and failed every other pending command.

### Added

- `/api/v1/meta` includes `implementation` (`"python"`), so a client can tell this server
  from the Dart one (`packages/mcp-dart`) that answers the same contract.

## [0.5.1] - 2026-10-15

### Changed

- The server instructions tell clients that refs stay usable across snapshots of the
  same document (with an extension that keeps them; see the extension changelog).

## [0.5.0] - 2026-09-23

### Changed

- Require MCP Python SDK 2.2 or newer (`mcp[cli]>=2.2`, no upper bound). The 1.x line
  only receives security fixes. Tool error text is unchanged: browser, extension,
  busy, and argument errors still read `Error executing tool <name>: <message>`; other
  internal errors now show only `Error executing tool <name>` and are logged by the
  server.
- `/mcp` and `/api/v1/*` reject `chrome-extension://` origins; the Chrome Bridge
  extension only uses `/extension` and `/health`, where they remain accepted. `/mcp`
  now follows the documented Host/Origin rule exactly (for example `Host: localhost`
  without a port is accepted) because one middleware enforces it for every route.

### Removed

- The test-only `testserver` host is no longer accepted as loopback.

## [0.4.1] - 2026-09-05

### Changed

- Remove the upper bounds on `jsonschema`, `uvicorn`, and `websockets`. They had never
  excluded a released version and only restricted which other packages this distribution
  could be installed beside. `websockets` 17 is verified against a live server; later
  releases are now accepted rather than pre-emptively refused. The `mcp[cli]<2` bound
  stays because MCP Python SDK 2.x removes `mcp.server.fastmcp` and replaces
  tool-handler exception text with a generic message.

## [0.4.0] - 2026-07-25

### Added

- Add `browser_dialog_respond` and return browser-native dialogs as a page-state variant
  from snapshots and dialog-opening operations.
- Preserve dialog response routing across MCP client disconnects and complete server
  restarts, including continuation of interrupted recording and download results.

### Changed

- Describe and expose the extension's target bootstrap behavior: tab open selects its
  new tab only when no target exists, and navigation can create an inactive target.

### Fixed

- Attach the stable browser identity consistently to recording and download metadata
  returned after a dialog continuation.

## [0.3.0] - 2026-07-24

### Added

- Add `browser_wait_for` for visible or hidden normalized accessible text with a fresh
  snapshot on success.
- Add `browser_download_file` for strict-ref downloads with sanitized completed-download
  metadata and explicit unknown-outcome errors.
- Gate the new operations on a compatible connected extension version.

## [0.2.0] - 2026-07-22

### Added

- Add loopback Direct API v1 with tool discovery, structured calls, and exclusive
  session acquire, heartbeat, and release endpoints.
- Coordinate MCP and Direct API operations through one process-wide FIFO lease so an SDK
  workflow retains its target and snapshot state across calls.
- Add managed-server mode with compatible-server reuse and idle shutdown for the Python
  SDK.

### Fixed

- Release the exact FIFO session granted to a cancelled waiter instead of leaving an
  orphaned lease or affecting another request.

## [0.1.0] - 2026-07-18

### Added

- Provide a loopback-only FastMCP Streamable HTTP server and WebSocket bridge for the
  Chrome Bridge extension.
- Expose tab management, accessibility snapshots, strict-ref page operations, local file
  upload, screenshots, console logs, and target video recording as MCP tools.
- Route simultaneous Chrome profiles by stable browser ID without implicit fallback or
  foreground tab takeover.
- Validate protocol envelopes and commands against canonical JSON Schemas, with bounded
  command timeouts and fail-closed Host and Origin checks.

[Unreleased]: https://github.com/kiarina/chrome-bridge/compare/v0.4.1...HEAD
[0.4.1]: https://github.com/kiarina/chrome-bridge/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/kiarina/chrome-bridge/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/kiarina/chrome-bridge/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/kiarina/chrome-bridge/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/kiarina/chrome-bridge/releases/tag/v0.1.0
