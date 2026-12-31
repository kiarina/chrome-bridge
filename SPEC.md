# chrome-bridge specification

## 1. Product goal

Provide a local MCP server that lets LLM agents operate every tab by explicit tab ID while preserving the login state of an existing Chrome profile. Use accessibility information and strict element references, and avoid taking over the user's foreground tab.

## 2. Scope

### v0.1 (implemented)

- WebSocket connection from a Manifest V3 extension to the local server
- Streamable HTTP MCP endpoint
- Listing, creating, closing, and selecting any tab
- Loopback-only binding and Host/Origin validation
- Connection status in the extension popup and connection settings in Options
- Non-foreground selection of a single target tab, accessibility snapshots, and element operations through strict refs
- Browser-native dialogs as dominant PageState with transparent debugger retention and an exact-ref response action

### Page operations (implemented)

A page operation runs on the tab its optional `tab_id` names, or without one on the single target tab retained by the extension, which every client shares. Change the target with chrome-bridge's `browser_tab_select(tab_id)` tool. This tool does not change Chrome UI's active tab or window focus. The existing `browser_tab_activate(tab_id)` changes the target and explicitly brings it to the foreground only when the user needs to see the page. As an initial-state convenience, the first `browser_tab_open` targets its new tab, and `browser_navigate` creates an inactive target tab when none exists.

Every page-operation tool below, `browser_dialog_respond` and `browser_record_video` included, accepts an optional `tab_id` (left out of the tables). See "Named tabs and concurrency".

| Tool | Main arguments | Result |
| --- | --- | --- |
| `browser_navigate` | `url`, optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_go_back` | optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_go_forward` | optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_wait` | `time`, optional `video_filename` | Completion message, or operation/recording wrapper |
| `browser_wait_for` | `text`, `state`, `timeout`, optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_press_key` | `key`, optional `video_filename` | Completion message, or operation/recording wrapper |
| `browser_snapshot` | None | URL, title, ARIA snapshot |
| `browser_dialog_respond` | `dialog_ref`, `action`, optional `prompt_text` | Fresh document or browser-dialog PageState; resumed recording/download metadata may be attached to the document state |
| `browser_click` | `element`, `ref`, optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_hover` | `element`, `ref`, optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_type` | `element`, `ref`, `text`, `submit`, optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_select_option` | `element`, `ref`, `values`, optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_screenshot` | None | PNG image content |
| `browser_get_console_logs` | None | Console entries |

Add `browser_drag` to operate between two strict refs.

| Tool | Main arguments | Result |
| --- | --- | --- |
| `browser_drag` | `startElement`, `startRef`, `endElement`, `endRef`, optional `video_filename` | Snapshot, or operation/recording wrapper |

As a chrome-bridge-specific extension, assign local files to the file chooser opened by a trusted click on a strict ref, without directly searching for hidden file inputs.

| Tool | Main arguments | Result |
| --- | --- | --- |
| `browser_upload_file` | `element`, `ref`, `paths`, optional `video_filename` | Snapshot, or operation/recording wrapper |
| `browser_download_file` | `element`, `ref`, `timeout` | Sanitized completed-download metadata and snapshot |

### Named tabs and concurrency (implemented)

- With `tab_id`, a page operation acts on that tab. It neither reads nor changes the
  shared target. An unknown or closed tab is an error, never a fallback to the target, and
  `browser_navigate` with `tab_id` never creates a tab.
- Without `tab_id`, nothing depends on named tabs: the operation acts on the shared target,
  in arrival order with the other such operations.
- `browser_tab_open` and `browser_tab_activate` accept `set_target` (default `true`).
  `false` leaves the shared target as it is.
- Operations in different tabs run at the same time. Operations in one tab run one at a
  time in arrival order, whether they name it or it is the shared target. An operation is
  never interleaved with another in its tab, but one may run between two of a client's
  calls.
- An operation that waits for its tab too long fails as busy with nothing sent: after the
  server's operation wait (30 seconds by default) behind another named call, or after 10
  seconds in the extension. The same 10 seconds cover waiting for the shared target there,
  so an operation that its caller gave up on while it waited never runs. The server allows those 10 seconds on top of the command
  timeout whenever an operation may have to wait there.
- One recording runs at a time per browser. A second one waits within the same 10 seconds;
  the other tabs stay usable.
- An exclusive session holds the shared target only. It stops operations without `tab_id`
  and `browser_tab_select`, not named ones, `browser_instances`, `browser_tabs`,
  `browser_tab_open` with `set_target=false`, or closing a tab in use by name. Named calls
  inside the session also wait only for their tab.
- `browser_tab_close` of a tab that a call named, or that was opened with
  `set_target=false`, waits only for the operations in that tab: up to 10 seconds in the
  server and 10 in the extension, then it closes the tab anyway. Closing any other tab
  takes its turn with the operations on the shared target, so a client that never names a
  tab keeps the order of its calls. Selecting a tab as the target makes it such a tab again,
  until the next call that names it. An open browser dialog does not delay either.
- A dialog that is being answered refuses a second answer, and a snapshot of its tab, as
  busy. The first answer keeps its result.
- Chrome may give a tab a new ID, for example when it discards a background tab to save
  memory. The tab stays the same tab: its earlier IDs name it until it is closed, in every
  tool that takes a `tab_id`, and the shared target moves along. After it is closed every
  one of its IDs is an error. `browser_tabs` lists the earlier IDs as `previousIds`, and a
  page result of a call that named its tab carries the current one as `tabId`. The earlier
  IDs are forgotten when the extension is reloaded.
- An operation in a discarded tab loads its page again first, so refs from before are
  stale. When that takes longer than 4 seconds the operation fails as busy with nothing
  sent, and the page goes on loading. When Chrome replaces the tab during an operation, the
  outcome is unknown and the error gives the current ID.
- A browser dialog blocks only its own tab. The target cannot be changed while the target
  itself has one.
- `tab_id` and `set_target=false` require extension 0.7.0. With an older one the server
  refuses the call before sending anything. Servers before 0.7 ignore unknown arguments, so
  a client that adds `tab_id` in code must first find it in the tool's input schema.

### Out of scope for v0.1

- Use from a remote network
- Operations on Chrome internal pages and `file:`, `data:`, or `javascript:` URLs
- Firefox and Safari
- Cloud relay

### Multiple Chrome profiles (implemented and verified in real Chrome)

For multi-profile routing, store a random UUIDv4 `browserId` and a user-editable, non-unique `browserLabel` in `chrome.storage.local` for each extension installation. Do not derive the ID from the profile path, account, or browsing data.

List connected instances with `browser_instances` and add optional `browser_id` to every tool except instance discovery. For backward compatibility, omission is allowed when exactly one browser is connected. Omission with multiple connections, unknown IDs, and disconnected IDs are errors; never fall back to the latest connection or another browser. Do not keep a server-global browser-selection tool or state because it would conflict across stateless MCP clients.

Use protocol v2 for the identity hello. A new server accepts v1 in one legacy slot for migration, while distinct v2 IDs coexist and only a reconnect with the same ID replaces the old connection with code 1012. [Multiple browser routing](docs/concepts/multiple-browser-routing.md) is canonical for the detailed contract and test matrix.

## 3. Architecture

1. The MCP client uses `POST/GET/DELETE /mcp` as Streamable HTTP. The served MCP
   protocol revisions are those of the MCP Python SDK floor (`mcp>=2.2`): with 2.2.0,
   `initialize` negotiates 2024-11-05, 2025-03-26, 2025-06-18, and 2025-11-25, and
   stateless 2026-07-28 requests are served without `initialize`.
2. The Chrome extension service worker connects to `/extension` over WebSocket.
3. The server assigns a UUID to each tool call and converts it into a WebSocket command.
4. The extension executes Chrome APIs and returns success/error with the same UUID.
5. The server converts the extension response into an MCP structured result.

MCP sessions are stateless. Extension connections and pending commands are process-local state.

Python applications may use Direct API v1 instead of MCP. MCP tool calls and Direct
API calls on the shared target pass through one process-wide FIFO operation coordinator;
calls that name a tab wait only for that tab. A Direct API client may acquire an exclusive
lease on the shared target across multiple calls; while held, no other transport may
change it or operate on it without naming its tab. Session tokens are process-local and leases are
released explicitly, after two idle minutes without heartbeat, or after the ten-minute
maximum lifetime. An operation already in flight is never interrupted by lease expiry.

The SDK lazily reuses a compatible server or starts `chrome-bridge-mcp --managed`.
Managed servers are shared and exit only after five minutes without an active lease,
executing or queued request, or browser operation. The SDK exposes no server lifecycle
methods and never terminates a server that another process may be using.

## 4. Extension protocol v1 and v2

Server request:

```json
{"id":"uuid","type":"tabs.list","params":{}}
```

Extension response:

```json
{"id":"uuid","ok":true,"result":[{"id":123,"windowId":1,"active":true}]}
```

Error response:

```json
{"id":"uuid","ok":false,"error":"No tab with id: 123"}
```

Connection lifecycle messages are `hello`, `ping`, and `pong`. The current extension sends
`hello.protocolVersion: 2` with its stable browser identity. The server also accepts one
legacy protocol v1 connection for migration.
Commands time out after 15 seconds by default. Extension disconnect fails every in-flight command.

`packages/mcp/src/chrome_bridge_mcp/protocol_v1.schema.json` is canonical for protocol v1
envelopes and command parameters, while `protocol_v2.schema.json` is canonical for the v2
identity hello. Request IDs are lowercase UUIDv4 values, and every object rejects unknown
fields. A success response contains `result`; an error response contains only a non-empty
`error`; the two are never mixed. The server controller continues to validate
command-specific result payloads.

Handling of invalid messages at the boundary:

- For an unknown command, invalid parameters, or extra fields with a valid request ID, the extension returns an `ok: false` error response and keeps the connection open.
- The extension closes with WebSocket code 1002 for malformed JSON, a missing request ID, or an ID that cannot be trusted as UUIDv4.
- The server closes with code 1002 for an invalid hello, a duplicate hello at runtime, an invalid response envelope, an unknown response ID, or malformed JSON.
- On a protocol-error disconnect, the server fails every pending command and never implicitly reroutes to another extension.

Protocol v2 adds required `browserId` and `browserLabel` fields to hello. Because the v1 schema rejects unknown fields, this is not treated as an additive v1 extension. Command/response envelopes retain the v1 shape, and the new server distinguishes v1 and v2 hellos.

### implemented commands

- `tabs.list {}`
- `tabs.open {url: string, active: boolean, setTarget?: boolean}`
- `tabs.close {tabId: integer}`
- `tabs.select {tabId: integer}`: changes only the target tab and does not foreground Chrome UI.
- `tabs.activate {tabId: integer, setTarget?: boolean}`
- `page.snapshot {}`
- `page.dialogRespond {dialogRef: string, action: "accept" | "dismiss", promptText?: string}`
- `page.click {element: string, ref: string, videoFilename?: string}`
- `page.hover {element: string, ref: string, videoFilename?: string}`
- `page.type {element: string, ref: string, text: string, submit: boolean, videoFilename?: string}`
- `page.selectOption {element: string, ref: string, values: string[], videoFilename?: string}`
- `page.pressKey {key: string, videoFilename?: string}`
- `page.navigate {url: string, videoFilename?: string}`
- `page.goBack {videoFilename?: string}`
- `page.goForward {videoFilename?: string}`
- `page.wait {time: number, videoFilename?: string}`
- `page.waitFor {text: string, state: "visible" | "hidden", timeout: number, videoFilename?: string}`
- `page.downloadFile {element: string, ref: string, timeout: number}`
- `page.screenshot {}`
- `page.getConsoleLogs {}`
- `page.recordVideo {filename: string, duration: number}`
- `page.drag {startElement: string, startRef: string, endElement: string, endRef: string, videoFilename?: string}`
- `page.uploadFile {element: string, ref: string, paths: string[], videoFilename?: string}`

Every `page.*` command also accepts `tabId?: integer` (extension 0.7.0). An error message
that begins with `Busy: ` means the extension sent nothing to the page.

Tab result fields are `id`, `windowId`, `index`, `active`, `targeted`, `pinned`, `incognito`, `title`, and `url`, and in `tabs.list` also `previousIds` for a tab whose ID Chrome changed.

Each tab result from `tabs.list` includes the additive field `targeted: boolean`. When no target exists, `tabs.open` makes its newly created tab the target; otherwise, and with `setTarget: false`, it preserves the existing target regardless of `active`. `tabs.activate` changes the target, then foregrounds the tab and window. If the target tab closes, do not select an existing replacement automatically. A later `tabs.open` may target its new tab, and `page.navigate` creates a new inactive `about:blank` target before navigating. Other page commands return a clear target-unavailable error. Preserve the target tab ID after navigation, but invalidate the preceding snapshot. If the content runtime is unavailable, such as after navigation to a restricted page, do not change the target; return a content-unavailable error.

New commands, optional parameters, and result fields are backward-compatible protocol v1 extensions and do not change the meaning of existing commands. The server sends a new command or parameter only to an extension version that knows it.

`page.screenshot` captures the target's CSS visual viewport as PNG and uses the shared
media sizing helper: landscape or square output fits within 1920×1080 and portrait output
fits within 1080×1920, preserving the complete viewport without crop, stretch, or upscale.
It returns `{data: base64, mimeType: "image/png", width, height}`. It temporarily attaches
the debugger to the page `targetId` without branching on foreground/background and does
not alter Chrome UI's active state. MCP returns image content rather than base64 JSON.
CDP capture must omit a document-coordinate `clip` and set
`captureBeyondViewport: false`; a scrolled target is captured at its current visual
viewport without moving `scrollY` or substituting document-top content.

`page.getConsoleLogs` enables the target's Runtime domain only for the call and returns up to 100 `Runtime.consoleAPICalled` and `Runtime.exceptionThrown` events replayed by Chrome for the current document. Each entry has `type`, `timestamp`, and `message`, and is strictly filtered by page `targetId`. Entries from other tabs are never mixed in; MCP returns one JSON text entry per line.

## 5. Security

- The server binds to `127.0.0.1:8765` by default and rejects `0.0.0.0`.
- `Host` must be loopback. `Origin` may be absent or loopback on every route;
  `chrome-extension://` is accepted only on `/extension` and `/health`, so another
  installed extension cannot call `/mcp` or `/api/v1/*`. One middleware enforces this
  for every route; the MCP SDK's own DNS-rebinding check is disabled so the two cannot
  disagree.
- `/health` returns only connection status, connection count, and—when one browser is connected—protocol/extension versions. It never returns browser IDs, labels, tab data, or page data.
- Tool URLs are restricted to `http:`, `https:`, and `about:blank`.
- Trust local processes running as the same user. Do not authenticate between local processes.
- If remote binding is added in the future, require authentication together with that transport.
- Upload paths are limited to 1–20 absolute paths to existing regular files on the machine running both the server and Chrome. Resolve them to canonical paths on the server before passing them to the extension, and never return paths in results or health.
- Obtain the upload result after the target input's `change` dispatch and synchronous handlers complete, followed by DOM stabilization. Do not guarantee completion of site-specific asynchronous uploads, thumbnail generation, or media processing; when needed, obtain a new snapshot after `browser_wait`.
- A strict-ref download observes only `Page.downloadWillBegin` and `Page.downloadProgress` events from the exact target debugger session. Return the suggested filename, completed state, and byte counts, but never return the URL, absolute path, actual saved name, Chrome download ID, or another tab's download. The 0.1–60 second timeout is one deadline from trusted click through completion.

## 6. UX requirements

- The extension popup exposes `connected`, `connecting`, `disconnected`, and `error` states.
- The toolbar icon is a faceless silhouette with thick white shape-following padding. It is bright pink when `connected` and gray when `connecting`, `disconnected`, or `error`; the tooltip also displays connection status.
- When the server is not running, report normal `disconnected` state and probe `/health`
  with exponential backoff capped at 30 seconds before creating a WebSocket. Persist the
  retry through Manifest V3 worker suspension with `chrome.alarms`; reserve `error` for
  invalid configuration and protocol failures.
- Send a heartbeat every 20 seconds to keep the service worker alive (Chrome 116+).
- Display a virtual cursor at the operation location during page operations.
- Indicate the target tab, and a tab named by an operation in the last 5 minutes, with a leading `◉ ` in the title and switch to `● ` only while a page command runs in the tab. Track dynamic title changes and restore the latest page title when the target is cleared. Do not inject a target/operating badge into the page; the popup remains the detailed Target/Operating display and the page viewport stays unobstructed.
- Isolate the virtual cursor from page styles with Shadow DOM. Do not render it inside restricted pages.
- The virtual cursor is an arrow whose tip matches the operation coordinates. Synchronize distance-dependent 100–320 ms movement, a click ripple, and drag pressed state with trusted input. Skip animation waits under reduced motion. Keep the cursor at its last position until the target is cleared.
- Screenshots include the virtual cursor and contain no injected target/operating badge.
- The popup displays the target tab separately from Chrome UI's active tab, and lists the other tabs in use.
- Manual user tab switching does not change the target.
- Page commands use the same routing whether the target tab is foreground or background and never foreground it automatically.
- The external snapshot/ref format uses YAML and `s<number>e<number>`.
- Snapshot generations are issued extension-wide and never reused across tab changes, navigation, or snapshot updates.
- A ref is `s<epoch>e<id>`. The epoch is per tab: the generation of the first snapshot of the tab's document, which a top-frame navigation commit or a browser-native dialog on that tab ends. Target selection does not end it, so a tab's refs are current again when it is selected again. Within it, an `Element` keeps its id in every snapshot.
- A ref points to its `Element` while it stays connected and keeps the role and accessible name it had when the id was given; otherwise, for another epoch, and in an operation on another tab, it is rejected as stale before any input.
- Input to a ref is sent only at a point that hits that `Element` (or an element inside it) right before sending; scrolling it into view is instant.

## 7. Acceptance criteria

### v0.1

- `uv sync --all-groups` succeeds.
- `uv run pytest` succeeds.
- Non-loopback binds and invalid Host/Origin values are rejected.
- A tool call with no connected extension produces a clear MCP error.
- Round trips for five tools are confirmed in real Chrome.
- `browser_tab_select` leaves Chrome UI's active tab/window focus unchanged and returns `active` and `targeted` separately.
- `browser_snapshot` returns YAML and `s<number>e<number>` refs from a background target tab.
- `browser_click` never falls back to an element other than the ref and returns a post-operation snapshot without foregrounding the background target tab.
- Refs that are malformed, of a tab that is not the target, from before navigation or a dialog, refer to detached Elements, or whose Element changed role or name are clearly rejected. Refs of the same document stay usable across snapshots, operations, and selecting another target and back.
- Hover, type, select, and key succeed on a background target without changing the active tab/window focus.
- Type accepts only editable refs; select strictly resolves `option.value`.
- Navigate/back/forward return post-operation snapshots on a background target and distinguish no-history from restricted destinations.
- With no target, tab open targets only its newly created tab and navigate creates an inactive target tab before navigation; neither replaces an existing target.
- Wait accepts 0–10 seconds; refs of the document stay current.
- Screenshot returns the background target viewport as orientation-aware Full HD PNG
  image content without changing the active tab.
- Console logs return at most 100 JSON lines containing only console entries/exceptions from the current target.
- Drag strictly resolves current start/end refs and returns a post-operation snapshot without foregrounding the background target.
- Upload intercepts only a file chooser opened by a trusted click on a strict ref, assigns 1–20 validated absolute paths, and returns a snapshot after the input change completes without foregrounding the background target. It rejects refs that open no chooser and multiple files for a single input. Recorded upload borrows the recorder session for interception and takes at most one explicit click milestone frame; every outcome disables interception and releases its change barrier in `finally`.
- Every protocol v1 envelope and all 22 command parameter objects match the canonical JSON Schema, and invalid messages are rejected as specified.
- Wait-for matches a case-sensitive literal substring in normalized accessible name/text from the top-frame ARIA tree, clears old refs at entry, and returns a fresh snapshot after visible/hidden succeeds within 0–10 seconds.
- Download validates one latest strict ref before entry, listens before trusted click, preserves the 15-second default for other commands while allowing its own timeout plus five seconds, and reports every post-click failure as outcome unknown without automatic retry.
- Fixture tests for role/name/form state, Shadow DOM, slots, and `aria-owns` pass.

### Multiple-profile milestone

- Two distinct v2 IDs connect simultaneously, and explicit tool calls to either are never sent to the other.
- With multiple connections, omitting `browser_id` produces an ambiguous error before command transmission.
- A same-ID reconnect, target disconnect, or protocol error does not affect connections or pending commands for other IDs.
- A v1 legacy connection can coexist with v2 connections, and list results identify the legacy identity as unstable.
- `/health` does not expose IDs, labels, or tab/page metadata from multiple profiles.
- Two real Chrome profiles can be operated independently without automatically foregrounding either target tab.

### Isolated E2E milestone (implemented and verified locally on macOS)

- Two ephemeral profiles in bundled Chromium unified headless connect to the production server simultaneously over protocol v2.
- MCP Streamable HTTP verifies ambiguous-routing rejection, per-ID tabs/snapshots/clicks, isolation of identical ref strings, and same-ID restart.
- The harness never uses default port 8765, a user's Chrome profile, or profile-derived data, and deletes every process and temporary directory after success or failure.
- Only on failure, retain server/worker logs, a bounded MCP transcript, trace, and fixture screenshot; never artifact the full storage/profile.

### v0.1 release artifact milestone (implemented and verified locally)

- Generate a ZIP from the extension runtime allowlist with fixed timestamps, permissions, and order, including third-party notices and the full Apache-2.0 text.
- The Python wheel/sdist contain protocol schemas and the console entry point, and exclude test/cache/profile data.
- Install the wheel in a fresh temporary venv and run isolated E2E with the ZIP extension and installed server.
- Independently built extension ZIP, wheel, and sdist artifacts from the same checkout are byte-identical, and SHA-256 checksums are distributed.
- Publish only from the selected public repository under the owner's release authority. The tag workflow must validate the release artifacts before uploading them to GitHub Releases or PyPI.

### Named-tab milestone

- Two clients work in two tabs at the same time: a wait in one does not delay the other or
  the shared target, and text, keys, screenshots, navigation, dialogs, and stale refs stay
  in their own tab. The shared target and Chrome UI's active tab never change.
- Operations in one tab never overlap, and a caller that gives up has sent nothing.
- Clients that never pass `tab_id` pass every earlier criterion unchanged, also while an
  older extension is connected.

### Page-operation milestone

- Snapshot/click/type/navigation/screenshot succeed when the target tab is in the background.
- Manual user tab switching does not alter target routing.
- Page-operation tools never operate on a tab other than the one named, or the target.
- Refs from other tabs, from before navigation, or of Elements that left the page or changed are rejected as stale; refs of the same document survive new snapshots and target switches.
- Click/hover/type/select return URL, title, and ARIA snapshot afterward.
- The virtual cursor is visible during click, hover, and drag.
- An inactive target's title and popup state transition through Target/Operating while Chrome UI's active tab remains unchanged, without injecting a page badge.
- Target changes, tab close, and operation failure leave no stale status/cursor, and the latest dynamic page title is restored when the target is cleared.
- Screenshots include the cursor without a target/operating badge.
- Screenshots and console logs preserve their MCP content types.

### Target video recording milestone (standalone, wait, and trusted/DOM action recording implemented)

- The bounded `browser_record_video(filename, duration, browser_id)` tool is implemented
  for the current target. `browser_wait`, click, hover, type, select, key, and drag accept
  optional `video_filename`.
- Save silent WebM recordings below `Downloads/chrome-bridge/`, reject unsafe relative
  names, never overwrite an existing file, and do not expose recording through
  tab-management or information-only tools initially.
- Preserve every existing success value exactly when `video_filename` is omitted. When
  it is supplied, return `{operation, recording}` with the actual Downloads-relative
  uniquified filename, elapsed duration, dimensions, frame counts, and encoded size;
  the standalone tool returns recording metadata directly and never exposes an absolute
  path or Chrome download ID.
- Validate recording input before the operation. If the operation succeeds but saving
  fails, return an error that warns against automatic retry. If the operation fails,
  preserve that error as primary and report saved recording or cleanup failure only as
  secondary diagnostic context. If target identity is lost after operation entry, mark
  the outcome unknown, report the diagnostic recording result, and require current page
  state inspection before retry; target loss before entry remains a known not-run error.
- Own the debugger attachment within one page-operation queue entry. Pass that session
  explicitly to input and capture helpers, keep focus emulation limited to trusted input,
  and detach in `finally`; never retain or reference-count an attachment across MCP
  commands.
- Draw the first real target frame before starting the encoder, guarantee that submitted
  initial-state frame plus a 500 ms pre-roll before a recorded operation, then retain the
  500 ms post-roll. Prefer operation latency over cadence for
  ordinary trusted input. Recorded drag may take at most four explicit milestone frames
  through its existing debugger session so intermediate positions remain visible; measure
  and bound that added latency. Never reroute or foreground after failure.
- Capture each video and milestone frame from the current visual viewport with no
  document-coordinate clip and `captureBeyondViewport: false`. Recording must never
  scroll to the document origin and restore it between frames.
- An element operation may intentionally scroll its exact target into view once; this is
  operation behavior, not capture behavior. Frame capture must follow that resulting
  viewport without adding further scroll movement.
- Update screenshot and video output together to preserve the entire CSS visual viewport
  without crop, stretch, or upscale. Landscape or square output fits within 1920×1080;
  portrait output fits within 1080×1920.
- Use a fixed video canvas selected at recording start. Contain a resized viewport with
  padding only if the viewport changes during recording; never change encoded dimensions
  mid-stream.
- Validate standalone and non-navigation recording first, then upload, then navigation
  and history after debugger/renderer lifecycle measurements. Pass unit tests, isolated
  two-profile Chromium E2E, and branded-Chrome background-target measurements before
  exposing each stage.

[Video recording design](docs/concepts/video-recording.md) is canonical for the API, debugger
ownership, capture pipeline, dimensions, result/error contract, and rollout record.

## 8. Versioning

- Manage the extension protocol with integer versions and increment for incompatible changes.
- Version the server and Python SDK together within a compatible minor series. Version
  the extension independently when its runtime changes; a server/SDK-only release must
  not trigger a content-free Chrome Web Store update.

## 9. Direct API and SDK milestone

- Direct API v1 exposes metadata, tool schemas, exclusive session acquire/heartbeat/release,
  and structured tool calls on loopback only.
- A session-less Direct call and an MCP tool call on the shared target acquire one FIFO
  operation lease; one that names a tab waits only for that tab.
  MCP and session-less calls wait at most 30 seconds; an explicit Direct session retains
  the lease across calls and is renewed by SDK heartbeat every 30 seconds.
- Direct results remain transport-neutral: screenshots retain base64 plus dimensions,
  console logs remain an array, and wait/key results remain structured. MCP preserves
  its existing image, JSON Lines, and text results.
- The `chrome-bridge-sdk` package uses Direct API only, starts a managed server when
  needed, shares a compatible existing server, never retries an uncertain operation,
  and releases its exclusive session from the async context manager.
- High-level SDK methods use Pythonic arguments and immutable typed result models. The
  low-level `call` method preserves raw Direct API JSON for LLM adapters. SDK errors retain
  `code`, `retryable`, and `outcome_unknown`, and optional session status callbacks expose
  server, extension, and FIFO wait phases without controlling lifecycle.
- Reject session nesting by asyncio task rather than by SDK instance. A different task or
  process may request a session and waits through the server-wide FIFO coordinator.
- Pin the MCP Python SDK to stable v1 with `>=1.27,<2`; treat migration to v2 as a separate task.
