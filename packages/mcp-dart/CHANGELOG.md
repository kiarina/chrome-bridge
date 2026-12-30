# chrome_bridge_mcp (Dart) changelog

User-visible changes to the Dart server are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Its version follows the Python
server's (`chrome-bridge-mcp`).

## [Unreleased]

### Changed

- MCP tool results carry compact JSON text (no indentation), and the tool schemas no
  longer include generated `title` fields, as `chrome-bridge-mcp` answers with `mcp` 2.4.

## [0.6.0] - 2026-10-15

### Changed

- Version follows `chrome-bridge-mcp` 0.6.0 (released with extension 0.6.0). No change
  in behavior.

## [0.5.2] - 2026-10-15

### Added

- The Chrome Bridge server in Dart for apps that embed it: the extension endpoint, the
  Direct API, MCP and `/health`, with the same contract as `chrome-bridge-mcp` 0.5.2, and
  in-process calls and exclusive sessions. A taken port is reported (`PortInUseError`,
  naming the server that holds it) instead of starting elsewhere.
- An extension answer that arrives after its command timed out (within 120 seconds) is
  logged and ignored; the extension stays connected (as in `chrome-bridge-mcp`).
