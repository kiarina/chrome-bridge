# chrome_bridge_mcp (Dart) changelog

User-visible changes to the Dart server are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Its version follows the Python
server's (`chrome-bridge-mcp`).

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
