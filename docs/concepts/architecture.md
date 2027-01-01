# Architecture

## Components

```mermaid
flowchart LR
    A["MCP client"] -->|"Loopback Streamable HTTP"| S["Python or Dart server"]
    D["Python SDK"] -->|"Direct API v1"| S
    S -->|"Command + UUID"| W["Loopback WebSocket"]
    W --> E["Manifest V3 service worker"]
    E -->|"chrome.tabs API"| C["All Chrome windows and tabs"]
    C --> E
    E -->|"Result + UUID"| W
    W --> S
    S --> A
```

Because an extension cannot open a listening socket inside the browser, it connects outward to the server's loopback WebSocket. The MCP transport and extension protocol are separate, keeping Chrome API implementation details hidden from MCP clients.

Normal server downtime is not a protocol failure. Before creating a WebSocket, the
extension performs a bounded request to the same origin's `/health` endpoint. An
unreachable health endpoint leaves the UI in `disconnected` and schedules exponential
backoff through both a short-lived timer and `chrome.alarms`, so Manifest V3 worker
suspension cannot lose a later retry. A healthy response permits the WebSocket handshake;
configuration and protocol rejection remain `error` states.

## Shared operation coordination

MCP and Direct API adapters invoke the same transport-neutral browser controller. The
coordinator decides which calls may overlap:

| Lane | Calls | Waits for |
| --- | --- | --- |
| Shared | Page tools without `tab_id`, `browser_tab_select`, `browser_tab_close` of any other tab, and `browser_tab_open` / `browser_tab_activate` that may set the target | One process-wide FIFO, and an exclusive session |
| Tab | Page tools with `tab_id`, `browser_tab_activate(set_target=false)`, and `browser_tab_close` of a tab that calls name | Earlier calls in that tab of that browser |
| None | `browser_instances`, `browser_tabs`, `browser_tab_open(set_target=false)` | Nothing |

The shared lane is global because the target is shared extension state: ordinary calls hold
it for one operation, and a Direct API session holds it across calls, including time spent
by an LLM deciding which snapshot ref to use. A named tab needs no such protection, so its
calls run beside the shared lane and beside a session. The choice between a target per
client and a `tab_id` per call fell on the latter because MCP is served statelessly: there
is no client identity to hang a target on, and one embedding app may serve several agents.

`browser_tab_close` always has a tab ID, so the ID does not tell whether the client works
with named tabs. The server remembers per connection which tabs calls have named. Closing
one of those must not wait for a session or for other clients. Closing any other waits its
turn, because a client may send it together with operations on the shared target and expects
their order.

The server does not know which tab is the target, so it cannot order a shared call and a
named call in the same tab. The extension does: every operation enters the queue of its tab
(`lanes.js`) after its page is decided, and operations on the shared target pass a queue of
their own first. Waiting for a tab in the extension is bounded to 10 seconds, after which
the operation fails with `Busy: ` and has sent nothing. Without the bound, an operation
could time out for its caller and still run later. The server adds the 10 seconds to the
command timeout of named calls, of recorded calls, and of shared calls while a named one is
in flight or one that timed out in the last 120 seconds has not answered.

The extension answers a command only on the connection it came from. A server that connects
while an older server's command still runs would not know the ID and close the connection.

A connected extension older than 0.7.0 has one queue and no named tabs: the server refuses
`tab_id` and `set_target=false`, and `browser_tab_close` stays in the shared lane.

Known limits, left on purpose:

- After the extension reconnects, the server does not know that an operation of the
  connection before may still use the shared target's tab. A shared call can then wait up to
  10 seconds within its normal 15, time out, and still run. Always allowing 25 seconds would
  make every client wait longer for a page that hangs.
- Closing a tab leaves the shared order as soon as one call named the tab since it was last
  selected, whoever the caller was. Otherwise a client in its own tab would wait for everyone
  else's operations to close it.
- An operation that timed out for its caller while it ran may still finish later. Its tab is
  busy until then.
- `browser_navigate` in a discarded tab loads the old page before the new one.
- A tab that something discards in the middle of an operation, and that keeps its ID, stays
  busy until it is closed. Seen only with an explicit `chrome.tabs.discard`.

## Server modules

- `config.py`: environment configuration and safe defaults
- `security.py`: ASGI guard for loopback Host/Origin
- `bridge.py`: extension connections, request correlation, timeouts, and tab controller
- `app.py`: composition of MCPServer tools, health endpoint, and WebSocket endpoint
- `__main__.py`: Uvicorn entry point

## Two server implementations

The server exists in Python (`packages/mcp`, distributed as `chrome-bridge-mcp`) and in
Dart (`packages/mcp-dart`, for apps that embed it; Spirits Garden's body runs in Dart and
must not require Python). Both serve the same contract: the extension protocol, the
Direct API, MCP (stateless Streamable HTTP with JSON responses), `/health`, the
loopback Host/Origin checks, coordination and exclusive sessions, and the same
messages and error codes. `/api/v1/meta` adds `implementation` (`python` or `dart`).

The Python server is the source of the contract. `scripts/export_dart_contract.py`
copies the protocol schemas, the MCP tool list and handshake, and the Direct API tool
definitions into `packages/mcp-dart/lib/src/generated/contract.g.dart`;
`scripts/validate_static.py` fails when the copy is stale. Behavior is kept equal by
`scripts/check_server_conformance.py` (one scenario through both servers with a fake
extension: MCP, Direct API, sessions, security, protocol errors) and by running the
isolated Chromium E2E against each server (`CHROME_BRIDGE_E2E_SERVER=dart`). A
behavior change lands in both servers in the same change.

An embedding app always uses its own server. If the port is taken it does not start and
does not fall back to whatever answers there: it reports the occupant (from its
`/api/v1/meta`) so the person can stop it. Another port would not help, because the
extension connects only to the port in its own settings: one server per Chrome.

## Connection ownership

The server retains multiple connections in a `BrowserRegistry` keyed by a stable random ID per extension installation.

Because MCP is stateless, there is no server-global selected browser. Every tool except browser-instance discovery accepts optional `browser_id`; it may be omitted with one connection and is required with multiple connections. Unknown IDs and disconnects never fall back to or retry on another connection. Request correlation, pending futures, and send locks are isolated per connection, and only a reconnect with the same ID replaces the old socket with code 1012.

Adding identity to hello is not wire-compatible with the v1 schema, which rejects unknown fields, so identity uses protocol v2. During migration, the server also accepts v1 in a single legacy slot. See [Multiple browser routing](multiple-browser-routing.md) for the canonical ID-generation rules, public contract, health redaction, state transitions, and test matrix.

Automated validation of the production extension/server/MCP path uses two ephemeral persistent contexts in bundled Chromium, never a user profile or default port 8765. [Isolated Chrome E2E](isolated-chrome-e2e.md) is canonical for random loopback ports, temporary extension artifacts with replaced runtime config, process/profile cleanup, failure artifacts, and the boundary with manual branded-Chrome smoke tests.

## Extension protocol validation

Canonical JSON Schemas for protocol v1 commands/runtime and the v2 identity hello live in the server package as `protocol_v1.schema.json` and `protocol_v2.schema.json`. The Python server reads the package resources directly with a Draft 2020-12 validator, and the extension build embeds the same JSON in `dist/protocol.js`. Because schemas are not duplicated for the extension, build/tests can detect drift in the command catalog and parameters.

The server validates outgoing requests and pongs; the extension validates hellos, pings, and success/error responses before sending. Receivers validate with the same schemas. Because command-result shapes differ by tool, the envelope schema allows arbitrary JSON and `BrowserController` response validation remains the second layer.

Invalid command parameters that can be correlated by ID become extension error responses. Messages whose IDs cannot be trusted, malformed JSON, hello/runtime lifecycle violations, and invalid or unknown response IDs can be uncorrelatable or corrupt state, so the connection closes with code 1002. A server-side detach fails pending futures only for that connection.

The exception is a late answer: when a command times out, the server remembers its ID for 120 seconds. If the extension answers it within that window, the answer is logged and ignored once, and the connection stays usable; the command has already failed as timed out, so nothing changes for the caller. Any other unknown ID still closes the connection.

## Target tab ownership

Chrome's `Tab.active` (the tab visible to the user) and the target tab to which the extension sends page commands are separate state. A page operation without a `tabId` routes to the single `targetTabId` retained by the extension; one with a `tabId` acts on that tab and leaves the target alone.

- `browser_tab_select(tab_id)` / `tabs.select` changes only the target and does not call `chrome.tabs.update(..., {active: true})` or `chrome.windows.update(..., {focused: true})`.
- `browser_tab_activate(tab_id)` / `tabs.activate` changes the target, then explicitly foregrounds the tab and window.
- `browser_tab_open` targets its newly created tab only when no target exists; otherwise it preserves the existing target.
- `browser_navigate` creates an inactive `about:blank` tab as the target when none exists, then runs the ordinary target navigation path without foregrounding Chrome UI.
- Switching tabs in Chrome UI does not move the target.
- Closing the target tab clears the target and never selects an existing replacement automatically.
- The target is shared state owned by the extension connection, not session state per MCP client.

An operation decides its page once, when it starts: the named tab, or the target at that moment. Everything after works on that page. An operation on the target fails when the target changes under it; one on a named tab fails only when that tab is closed.

Chrome can replace a tab's ID (`chrome.tabs.onReplaced`). Discarding a background tab does
it when Chrome's `WebContentsDiscard` feature is off; with the feature on, the ID stays
(both measured with Chromium 158). The extension keeps one `replacedTab:<earlier ID>` key
per earlier ID in `chrome.storage.session`, always pointing at the current ID, moves the
target and the in-use time along, and removes the keys when the tab closes. Commands resolve
the ID they get before anything else, and again when their turn in the tab's queue comes.
The server does not follow IDs: calls that use different IDs of one tab take different
server lanes, and the extension's queue puts them in order. A discarded tab has no page to
attach to, so an operation reloads it first, whichever way its ID went.

To survive service-worker suspend/resume, save `targetTabId`, the extension-wide generation counter, and each tab's current ref epoch in `chrome.storage.session` (one key per tab, `refEpoch:<tabId>`, so clearing one tab never races with storing another). Generation issuance is serialized in the service worker. State need not survive a browser restart; if the stored tab does not exist, clear it at startup. Each `browser_tabs` result returns `targeted` separately from Chrome's `active`.

Clear a tab's ref epoch when a browser-native dialog opens on it, before a navigation operation on it, when `chrome.webNavigation.onCommitted` reports top-frame navigation on it (whether or not it is the target), and when it closes. Target selection keeps every tab's epoch and content ref state, so a tab selected again accepts its refs with no new snapshot. A snapshot taken with no epoch for the target first clears the content runtime's ref state, so a page restored from the back/forward cache does not accept its old refs again. Run an element operation only when the ref epoch matches the target's own epoch (epochs are unique across tabs, so another tab's ref never matches) and the content runtime resolves the ref. Ordinary navigation retains the target tab ID.

The agent UI shows a tab as `off`, `target`, or `operating`. `chrome.storage.session` holds one `operating:<tabId>` key while a command that left the queue runs in the tab, and one `inUse:<tabId>` time for a tab an operation named. A tab is shown as `target` when it is the target or was named within 5 minutes; an alarm takes the mark off afterwards. Keys per tab let operations in several tabs start and end independently, and one tab has one operation at a time, so no stale cleanup can clear a newer state. At startup the service worker clears leftover `operating:` keys, and the content runtime queries the background for state and restores the title prefix after navigation. This uses internal extension messages and does not change the extension protocol or MCP results.

The content runtime retains the latest page title as the logical title and applies
target/operating prefixes to the Chrome tab. A versioned DOM marker records the logical
title, exact decorated title, and a random runtime owner token. On reinjection, recovery
is allowed only when the marker matches the current title. The newest runtime atomically
claims a document-level owner token; older listeners ignore messages and older title
observers disconnect, preventing multiple extension contexts from stacking prefixes
after Reload. A MutationObserver tracks dynamic title changes, and clearing the target
restores the latest logical title. Snapshot results omit the prefix, including when the
page's own title begins with `◉` or `●`. Target/operating state remains visible in the
extension popup; no badge is injected into the page because it could obscure site
controls and recording content. The virtual cursor uses a Shadow DOM host and is removed
from the old tab when the target changes.

A title left decorated by a pre-marker runtime is intentionally not guessed or stripped:
it is indistinguishable from a legitimate page title beginning with the same glyph. A
normal page navigation/reload restores that one-time upgrade case. After a marker-capable
runtime has claimed the document, repeated extension Reload is ownership-safe.

This separation lets the agent operate background tabs without unnecessarily taking over the user's current work. If a background operation fails because of a focus-dependent site, permission prompt, clipboard, or browser-native UI, do not activate automatically; return an error that lets the caller choose `browser_tab_activate`.

## Page operation design

Page operations place a small content runtime in the top frame as a manifest-declared content script. Document navigation naturally destroys the runtime and Element Map. Only when an eligible HTTP(S) page opened before extension reload lacks the runtime does background `ensureContentRuntime(tabId)` inject the same bundle through `chrome.scripting.executeScript`; initialization is idempotent. The content runtime handles ARIA snapshots, element-ref resolution, clickable-point hit-testing, DOM stabilization, and the virtual-cursor overlay. The background handles tab lifecycle and Chrome debugger/console/screenshot operations. The initial version is top-frame-only; iframe support is a separate task.

The snapshot foundation requires `webNavigation`, `scripting`, and HTTP(S) host permissions in addition to `storage` and `tabs`. Click, hover, type, and key press also require `debugger` permission to send trusted input to background targets.

Extension source lives in `apps/extension/src`, version-pinned Playwright-derived source in `src/vendor`, and the Load-unpacked bundle at `apps/extension/dist/content-runtime.js`. esbuild generates a non-minified IIFE targeting Chrome 116 and leaves a link to the third-party notice at the beginning of the output.

ARIA snapshot tree generation, role/name/state calculation, and YAML rendering are based on Playwright 1.51.1 source published under Apache-2.0. The extension's third-party notice records provenance and local changes.

External refs use `s<epoch>e<element-id>`, with the background issuing extension-wide generations. The epoch is the generation of the first snapshot after the ref state was cleared, so refs never collide across tabs/documents, and they stay the same across snapshots of one document.

The content runtime retains the following for its document until the ref state is cleared:

```text
RefState
├── epoch: integer
├── nextId: integer
├── ids: WeakMap<Element, integer>
└── entries: Map<integer, { element: WeakRef<Element>, role, name }>
```

Each snapshot gives an `Element` already in `ids` the same id when its role and accessible name are unchanged, and a new id otherwise; entries of disconnected Elements are dropped. Identity is the `Element` object itself, so nothing is guessed from paths or values. Ref operations validate the epoch and strictly resolve the `Element` from `entries`, rejecting it as stale when it is disconnected or its current role or accessible name differs from the recorded one. Names are computed as if the element were visible, so an element hidden for a while (a button shown only on hover) is still the same element; whether it can be clicked is checked at its point. Scrolling, coordinate acquisition, and DOM operations stay in the same content runtime wherever possible, avoiding mismatches from re-querying selectors after DOM changes. There is no fallback that guesses similar selectors.

Scrolling a ref into view is instant (`behavior: "instant"`), because `"auto"` follows the page's CSS `scroll-behavior` and a smooth scroll moves the element after its point is taken. After the virtual cursor settles and right before trusted input is sent, the content runtime checks that the point still hits the ref's element (or an element inside it). If it does not, the point is measured once more; if it still does not, the operation fails before any input, so input never lands on another element than the ref.

Do not use `chrome.debugger.attach({tabId}, "1.3")`, because it made the target tab active in this test environment. Obtain the page `targetId` corresponding to the target tab from `chrome.debugger.getTargets()` and attach directly to `{targetId}`. Enabling renderer `Emulation.setFocusEmulationEnabled` only during input allows CDP input without changing Chrome UI's active tab/window focus. Disable focus emulation and detach afterward. If no page target is available, return an error; never fall back to a foregrounding `{tabId}` attachment.

Before an operation that can open a browser-native dialog, enable the Page domain and
observe `Page.javascriptDialogOpening`. If a dialog opens, return a synthetic dominant
PageState immediately while retaining the exact debugger session and pending command.
`page.dialogRespond` bypasses the ordinary page-operation FIFO only to answer that
generation-scoped dialog, found by its ref in whichever tab it is open, then waits for the suspended continuation and returns a fresh
PageState. A chained dialog receives a new generation. Never detach and reattach while a
dialog is open, and never expose debugger monitor start/end actions. See
[Browser dialogs](browser-dialogs.md).

Hover follows the same strict Element resolution, scrolling, hit-test, and virtual-cursor path as click, then sends only CDP `mouseMoved`. Type follows the same path, verifies that the Element is editable, focuses it with a trusted click, and sends `Input.insertText`; `submit=true` then sends an Enter chord. Select does not use the debugger: it validates every `option.value` on the saved `HTMLSelectElement`, changes selected state, and fires bubbling `input` and `change` events. Press key converts a `+`-delimited modifier chord or single key into keyDown/keyUp.

Click, hover, type, and select wait up to three seconds for one second of DOM stability after the operation and return a new snapshot, in which unchanged Elements keep their refs. Press key also waits for stability but returns only a completion message; refs of the document stay current.

Navigate accepts only HTTP(S) URLs, using `chrome.tabs.reload` for the current URL and `chrome.tabs.update` otherwise. Back/forward use `chrome.tabs.goBack` / `goForward`. Before issuing any operation, register listeners for top-frame commits, History API and fragment updates, navigation errors, and tab close, then clear the ref epoch. After navigation begins, wait for target-tab load completion and the content runtime before generating a new snapshot.

If the Chrome tabs API reports no history, return a clear error without entering the navigation wait. If the history destination is restricted, such as `about:blank`, retain the target and return content-unavailable; later back/forward or HTTP(S) navigation can recover. Wait sleeps for 0–10 seconds inside the page-operation queue. It waits for elapsed time, not DOM stability; call `browser_snapshot` to inspect the current DOM afterward.

Wait-for observes a case-sensitive literal substring
in whitespace-normalized accessible names/text from the top-frame ARIA tree. A
MutationObserver plus a 100 ms check covers DOM and CSS-only state changes. Visible or
hidden success produces a fresh snapshot; target changes, tab close, navigation, and
timeout clean up the observer/timers without issuing a generation. Optional recording
uses the existing operation-scoped recorder contract.

Screenshot does not branch on foreground/background. It temporarily attaches to page
`targetId` without focus emulation, captures the CSS visual viewport from
`Page.getLayoutMetrics` through `Page.captureScreenshot`, and selects its bounds with the
same orientation-aware Full HD helper as video. A content-runtime canvas downsizes the
actual image to fit 1920×1080 for landscape/square sources or 1080×1920 for portrait
sources without crop, stretch, or upscale. Because CDP `clip.scale` does not reliably
limit actual pixels on high-DPI displays, metadata width/height alone are not treated as
proof of downscaling. The server validates base64 and the PNG signature, then converts it
to MCP image content. Capture omits a document-coordinate clip and explicitly disables
capture beyond the viewport, so a scrolled target stays at its current visual viewport.

Chrome answers a capture with the next frame it draws, and a still page in a background tab
or a minimized window may not draw one. While a screenshot is taken, the content runtime
therefore keeps one almost transparent pixel changing, in a closed shadow root that it
removes afterwards. Its host is out of the page's layout and style. A page that watches the
children of `html` sees one element added and removed per screenshot. `Page.captureScreenshot` with `fromSurface: false` is refused, and focus
emulation or a screencast did not help (Chrome 159 on Windows).

Console logs have no persistent global collector. Only during a tool call, attach to the same page `targetId` and call `Runtime.enable`; receive for 100 ms the buffered `Runtime.consoleAPICalled` and `Runtime.exceptionThrown` events Chrome replays for the current document, strictly filter by source target ID, and cap at 100. This contract returns current-document entries retained by Chrome Runtime and does not guarantee independent history across calls. Screenshot and console both detach in `finally` and never auto-activate the target.

Drag resolves current start/end refs inside the content runtime. Only the start is scrolled to center; the start requires a clickable hit-test and the end a visible point in the viewport. Attach to page `targetId` with focus emulation, send move/press at start, five movement steps to end, and release. Attempt release even if movement fails, then detach through common `finally`. Ordinary HTML5 drag produces native drag/drop events from this mouse sequence, so do not layer synthetic DOM events or `Input.dispatchDragEvent`. On completion, move the cursor to the end and return a new snapshot after DOM stabilization.

The virtual cursor aligns the arrow tip with viewport coordinates, and the content runtime returns distance-dependent `settleMs`. The background waits for arrival before sending CDP input; click/type/select synchronize a press ripple, while drag synchronizes 180–500 ms interpolated movement and pressed state. The cursor remains at its last position while targeted. For screenshots, hide only the status host for two animation frames, capture the page including the cursor, and restore status in `finally`.

For file upload, the server validates and canonicalizes 1–20 absolute paths to existing regular files, then passes them to `page.uploadFile`. The extension resolves the strict-ref Element to a clickable point and attaches to page `targetId` with focus emulation. Before clicking, it enables `Page.setInterceptFileChooserDialog`; only the `backendNodeId` from `Page.fileChooserOpened` caused by the trusted click is passed to `DOM.setFileInputFiles`. It never searches for hidden or similar inputs by selector, and rejects a ref that opens no chooser after three seconds. Before assignment, it resolves the same `backendNodeId` with `DOM.resolveNode` and installs a temporary `change` barrier on the input. After assignment, the barrier confirms event dispatch and synchronous-listener completion before common DOM stabilization. Site-specific asynchronous uploads and thumbnail generation are not awaited indefinitely; callers observe them with `browser_wait` and a new snapshot. Multiple files for a single chooser are rejected before assignment. In `finally`, release the remote object, disable interception, and detach the debugger. Paths are never returned in results.

For file download, attach to the exact page target and register a command-scoped listener
before enabling Page events and dispatching the strict-ref trusted click. Accept only
`Page.downloadWillBegin` / `Page.downloadProgress` from that `targetId` and the first
reported GUID; never infer ownership from global Downloads history, URL, timing, or
filename. Focus emulation ends immediately after input while the same debugger session
waits for completion. Download progress and post-click DOM stabilization/snapshot run in
parallel under one 0.1–60 second click-to-completion deadline. The connection uses only
this command's timeout plus five seconds rather than changing the normal 15-second
command timeout. Results expose suggested filename and byte counts, not path, URL, MIME,
actual saved name, or Chrome ID. Every post-click failure is outcome-unknown; listeners,
Page domain, generation state, and debugger session are released in `finally`.

If the download click opens a native dialog, reuse this Page-enabled session and promote
it through the common dialog state machine. After response, continue the original
observer/deadline and attach sanitized download metadata to the fresh document
PageState. Client/server disconnect retains the extension-owned session. A minimal
local-storage recovery marker makes external detach, worker replacement, and extension
Reload fail fast; after a manual dialog answer, a bounded content-runtime probe restores
or reinjects the invalidated runtime, restores the marked target, clears the marker, and
regenerates the snapshot. Browser startup
discards the marker because native dialogs cannot survive shutdown. Never detach on an
elapsed lease or choose a dialog outcome implicitly.

```mermaid
sequenceDiagram
    participant M as MCP client
    participant S as Python server
    participant B as Extension background
    participant C as Target tab content runtime
    M->>S: browser_click(element, ref)
    S->>B: page.click(element, ref)
    B->>C: resolve ref in the operation's tab
    C->>C: epoch check + Element lookup + role/name check
    C->>C: scroll + hit-test + virtual cursor
    C-->>B: viewport coordinates
    B->>B: attach by targetId + focus emulation
    B->>B: CDP trusted mouse input + detach
    B->>C: wait for stable DOM + snapshot
    C-->>S: operation result + snapshot
    S-->>M: MCP content
```

## Target video recording

Bounded standalone target-tab recording, the planned operation-scoped recording options,
and their production encoder are implemented. The shared debugger-session module is used by existing debugger operations
and recording while retaining attach/use/detach behavior. It serializes
critical work, can skip opportunistic capture under contention, observes external
detach, and owns an attachment only within one command. There is no global
reference-counted attachment. The only cross-command retention is the narrow
operation-promoted dialog session described above, which remains owned by its original
browser and tab until an exact dialog response or explicit recovery event.

There is one offscreen encoder, so the recorder is a lane of its own: a second recording
waits for the first to end, also while a browser dialog suspends that one, within the same
10 seconds as for a tab.

The production pipeline repeatedly captures the exact background target, sends frames to a
single offscreen document for canvas/MediaRecorder encoding, and downloads a silent WebM
below the Chrome profile's Downloads directory. Screenshot and video share
orientation-aware Full HD bounds without cropping or upscaling. Production permissions are
limited to `offscreen` for encoding and `downloads` for explicit requested output. The
public tool's Full HD landscape and portrait E2E recordings dropped no frames, and a
capture already in flight added 18 ms mean and at most 30 ms queue delay to a real CDP
mouse-move input in the final cold-path run. See
[Video recording design](video-recording.md) for the canonical API, ownership,
dimensions, and validation order.

Scheduled and milestone frames use the same current-viewport capture parameters as
screenshot: no document-coordinate clip and `captureBeyondViewport: false`. This avoids
document-top capture and scroll oscillation when the target is already scrolled.

Recorded wait starts a capture loop before clearing refs and waiting, continues through
the existing wait completion boundary, then records 500 ms of post-roll. Its success
result is wrapped only when requested. An external debugger detach after wait starts
produces the documented operation-completed/recording-failed warning, creates no partial
download, and leaves the target immediately reusable by another debugger command.

## Security decisions

- Validate Host and Origin as DNS-rebinding defenses required by the MCP transport specification.
- Reject binding outside `127.0.0.1` during configuration.
- Trust local processes running as the same user and require no shared token.
- A shared token is not an effective boundary against local-process compromise and adds extension configuration, so it is not used.
- Design authentication, encryption, and privilege separation together if remote binding is added.
- The health endpoint exposes only non-sensitive connection presence/count and, for a single connection, protocol/extension versions. It never returns browser IDs, labels, or tab/page data.
- Add only the minimum browser permissions per milestone. At the click milestone, use `tabs`, `storage`, `scripting`, `webNavigation`, `debugger`, and HTTP(S) host access.
