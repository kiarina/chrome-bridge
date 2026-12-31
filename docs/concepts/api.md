# MCP tool API reference

This document is the user-facing reference for the 24 tools exposed by the chrome-bridge MCP server. MCP clients connect to the Streamable HTTP endpoint at `http://127.0.0.1:8765/mcp`.

[`packages/mcp/src/chrome_bridge_mcp/app.py`](../../packages/mcp/src/chrome_bridge_mcp/app.py) is the runtime source of truth for tool names, input JSON Schemas, and tool descriptions; they are available through MCP `tools/list`. The [Specification](../../SPEC.md) is canonical for detailed page-operation semantics and security boundaries, and [Multiple browser routing](multiple-browser-routing.md) is canonical for multi-browser routing rules.

## Common conventions

### Browser routing

Every tool except `browser_instances` accepts `browser_id: string | null` as its final optional argument.

- When one browser is connected, `browser_id` may be omitted.
- When two or more are connected, explicitly pass a `browserId` from `browser_instances` as `browser_id`.
- An unknown or disconnected ID never falls back to another browser.
- Tab IDs, targets, and snapshot refs are independent per browser. Never infer a browser from an ID or ref.

The MCP tool schema uses snake-case `browser_id` for the argument, while result provenance uses camel-case `browserId`. Structured tab/snapshot results from a protocol v2 browser include `browserId`; results from a legacy protocol v1 browser do not.

### Target tab

Page-operation tools without a `tab_id` operate on the single target tab retained for each browser. All clients share it.

1. Open a tab with `browser_tab_open`, which targets the new tab when no target exists; or obtain an existing tab ID with `browser_tabs`.
2. When using an existing tab or changing targets, select it with `browser_tab_select`.
3. Call `browser_snapshot` or another page-operation tool. `browser_navigate` can also bootstrap an inactive target tab when none exists.

`browser_tab_select` does not change Chrome UI's active tab or window focus. Use `browser_tab_activate` only when the user needs to see the target. `browser_tab_open` changes the target only when none exists; opening further tabs preserves the current target regardless of `active`.

Closing the target tab clears the target. Switching the active tab in Chrome UI does not change it. The target belongs to the extension connection, not an MCP session, so clients operating the same browser share it.

### Named tabs

Every page-operation tool also accepts `tab_id: integer | null` (extension 0.7.0 or
newer). The call then acts on that tab, never on the shared target, and does not change it.
Use it when several clients, or several agents in one client, work in one browser.

1. Open your own tab with `browser_tab_open(set_target=false)`, or take one from
   `browser_tabs`.
2. Pass its `id` as `tab_id` to every page tool, dialog answers included.

Calls in different tabs run at the same time. Calls in one tab run one at a time in arrival
order, but another client's call may fall between two of yours: a ref then still acts on its
own element or is refused as stale, while a key press goes to whatever has focus. A tab that
stays in use makes the call fail as `busy` with nothing sent.

Chrome discards tabs that were not used for a while. The next call there loads the page
again, so what was typed into it may be gone and its old refs are stale. If the page loads
slowly, the call fails as `busy` with nothing sent; try again shortly. Some Chrome
versions also give the tab a new ID. The ID you have keeps working until the tab is closed.
To learn the current one, read `tabId` in the result of a call with `tab_id` (snapshots,
dialogs, and the Direct API's key and wait results), or look for your ID in `previousIds`
in `browser_tabs`.

A page that its own `alert` (or another dialog no operation opened) blocks does not answer
until someone closes the dialog: operations there time out, and the tab stays in use
meanwhile. Other tabs are not affected, with one exception: a page opened with `window.open` may run
in one process with its opener. While either has a dialog open, also one that an operation
opened, calls in the other time out. Answer the dialog first.

Only one recording runs at a time per browser. The clipboard, the Downloads folder, logins,
and Chrome's foreground are shared by all tabs.

A server older than 0.7 silently ignores `tab_id` and acts on the shared target. Code that
adds the argument must first check that the tool's input schema has it.

### PageState, snapshots, dialogs, and strict refs

`PageState` is either a document `Snapshot` or a dominant
`BrowserDialogSnapshot`. When `alert`, `confirm`, `prompt`, or `beforeunload` is
open, document input and accessibility inspection are blocked, so chrome-bridge
returns only the synthetic dialog state:

```json
{
  "pageState": "browser-dialog",
  "generation": 13,
  "url": "https://example.test/form",
  "title": "Example form",
  "dialog": {
    "type": "confirm",
    "message": "Save changes?",
    "defaultPrompt": "",
    "ref": "s13d1",
    "actions": ["accept", "dismiss"]
  },
  "browserId": "b9d746c1-e245-4f2d-9e5d-65fddf63c587"
}
```

Opening a dialog invalidates every document ref. While it remains open,
`browser_snapshot` repeats this dialog PageState and ordinary page actions fail
fast. Dialog observation begins transparently before chrome-bridge operations;
there are no public debugger-monitor start/end actions. Dialogs opened wholly
between calls by page timers or user activity are not guaranteed in this version.

A snapshot result has the following form:

```json
{
  "generation": 12,
  "url": "https://example.test/form",
  "title": "Example form",
  "snapshot": "- textbox \"Name\" [ref=s12e4]\n- button \"Save\" [ref=s12e7]",
  "browserId": "b9d746c1-e245-4f2d-9e5d-65fddf63c587"
}
```

`snapshot` is a YAML accessibility tree. Operable elements have refs in the form `s<epoch>e<element-id>`. For element operations, pass the human-readable description shown in the snapshot as `element` and its ref as `ref`. Only the ref identifies the element; `element` is never used as a selector or fallback search.

A ref is scoped to its source browser, tab, and document, and lasts as long as its element. An element keeps its ref in every snapshot of the same document, so refs from one snapshot remain usable after other element operations, waits, and key presses, and several operations can use refs from one snapshot. Each tab keeps its refs while another tab is the target: after selecting tab B and then tab A again, A's refs work with no new snapshot, as long as A's document did not change. A ref is used only in an operation on its own tab: the target, or the tab named by `tab_id`. `<epoch>` is the generation of the first snapshot of the tab's document; it is not the snapshot's own `generation`.

A ref is rejected as stale, and nothing is sent, when:

- it belongs to another tab than the one the operation acts on, its tab was closed, or its tab's top frame navigated, also while another tab was the target (including back/forward, even from the back/forward cache);
- a browser-native dialog opened on its tab;
- its element is no longer on the page;
- its element's role or accessible name changed since the ref was given (a framework reusing the node for other content). The next snapshot gives the element a new ref.

Take a new `browser_snapshot` after a stale-ref error.

### Common result types

#### BrowserInstance

```json
{
  "browserId": "b9d746c1-e245-4f2d-9e5d-65fddf63c587",
  "label": "Work",
  "protocolVersion": 2,
  "extensionVersion": "0.4.0",
  "identityStable": true
}
```

`label` is for display and may not be unique. Use only `browserId` for routing. `identityStable: false` identifies a legacy protocol v1 connection that does not retain the same ID after reconnecting to the server.

#### Tab

```json
{
  "id": 123,
  "windowId": 7,
  "index": 2,
  "active": false,
  "targeted": true,
  "pinned": false,
  "incognito": false,
  "title": "Example",
  "url": "https://example.test/",
  "browserId": "b9d746c1-e245-4f2d-9e5d-65fddf63c587"
}
```

`previousIds: integer[]` is present in `browser_tabs` when Chrome changed the tab's ID; the
earlier IDs still name the tab. `active` indicates whether Chrome UI is displaying the tab; `targeted` indicates whether it is the page-operation target. They are independent.

#### Snapshot

| Field | Type | Description |
| --- | --- | --- |
| `generation` | integer | Extension-wide monotonically increasing snapshot generation |
| `url` | string | Current URL of the target document |
| `title` | string | Document title without the agent-display prefix |
| `snapshot` | string | Accessibility YAML with refs |
| `browserId` | string | Routing provenance attached to structured protocol v2 results |
| `tabId` | integer | Current ID of the tab, when the call named one |

## Browser discovery and tab tools

### `browser_instances`

Lists connected Chrome browser instances.

**Arguments:** None.

**Returns:** `BrowserInstance[]`, sorted by `browserId`; an empty array when none are connected.

### `browser_tabs`

Lists every tab in every window of the specified browser. It answers at once: sent together
with other calls, it does not show what those still have to do.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `browser_id` | string | no | Browser to route to |

**Returns:** `Tab[]`.

### `browser_tab_open`

Opens a new tab. If no target exists, the new tab becomes the target, unless `set_target` is `false`. Otherwise the existing target is preserved.

| Argument | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `url` | string | no | `about:blank` | `http://`, `https://`, or `about:blank` |
| `active` | boolean | no | `true` | Whether to make the new tab active in Chrome UI |
| `set_target` | boolean | no | `true` | Whether the new tab may become the shared target |
| `browser_id` | string | no | — | Browser to route to |

**Returns:** The created `Tab`.

### `browser_tab_close`

Closes a tab by an ID obtained from `browser_tabs`. If it is the target, the target is also cleared. An operation running in the tab gets at least 10 and at most 20 seconds to finish first. A tab that no call named with `tab_id` is closed in turn with the operations on the shared target.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `tab_id` | integer | yes | Tab ID to close |
| `browser_id` | string | no | Browser to route to |

**Returns:**

```json
{
  "closed": true,
  "tabId": 123,
  "browserId": "b9d746c1-e245-4f2d-9e5d-65fddf63c587"
}
```

### `browser_tab_select`

Selects the page-operation target without changing Chrome UI's active tab or window focus.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `tab_id` | integer | yes | Tab ID obtained from `browser_tabs` |
| `browser_id` | string | no | Browser to route to |

**Returns:** The selected `Tab`, with `targeted: true`.

### `browser_tab_activate`

Makes the tab active and brings its window to the foreground. Also selects it as the page-operation target, unless `set_target` is `false`.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `tab_id` | integer | yes | Tab ID obtained from `browser_tabs` |
| `set_target` | boolean | no | Whether to select the tab as the shared target; default `true` |
| `browser_id` | string | no | Browser to route to |

**Returns:** The `Tab`, with `active: true`; `targeted` is `true` when it is the target.

## Snapshot and element tools

All tools in this section and the next two accept the optional `tab_id` of "Named tabs"; it is left out of their tables. Before using the following tools without `tab_id`, other than `browser_navigate`, select an HTTP(S) target with `browser_tab_select` or `browser_tab_activate`. `browser_navigate` creates an inactive target tab when needed. Element operations return a new `Snapshot`; refs stay current as described in Refs above.

### `browser_snapshot`

Returns the target's current document `Snapshot` or dominant
`BrowserDialogSnapshot`.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `browser_id` | string | no | Browser to route to |

**Returns:** `PageState`.

### `browser_dialog_respond`

Responds to the exact browser-native dialog in the latest PageState. The
operation retains its original debugger session until the dialog is answered;
the caller does not manage that lifecycle.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `dialog_ref` | string | yes | Exact `s<generation>d1` ref from the dialog PageState |
| `action` | `accept` or `dismiss` | yes | For `beforeunload`, accept means leave and dismiss means stay |
| `prompt_text` | string | no | Valid only when accepting a `prompt` |
| `browser_id` | string | no | Browser to route to |

**Returns:** A fresh `PageState`. JavaScript resumed by the answer may open
another dialog, which receives a new generation/ref and must be answered
separately. A recorded operation attaches its completed recording metadata to
the returned document snapshot. A resumed download similarly attaches its
sanitized metadata. With a stable browser identity, the document and either
nested metadata object carry the same `browserId`.

### `browser_click`

Clicks the element identified by a snapshot ref using trusted mouse input, without foregrounding the target.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `element` | string | yes | Non-empty human-readable element description |
| `ref` | string | yes | Ref current for the document (see Strict refs) |
| `video_filename` | string | no | Record with 500 ms initial-state pre-roll through the post-operation snapshot and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

**Returns:** Without `video_filename`, a post-operation `Snapshot` exactly as before.
With it, `{ "operation": <post-operation Snapshot>, "recording": <metadata> }` after
the download completes. Capture frames may be dropped while trusted input owns the
shared command-scoped debugger session; the click is never delayed to maintain frame
rate.

### `browser_hover`

Moves the pointer to the element identified by a snapshot ref.

Arguments and conditional recording result are the same as `browser_click`.

### `browser_type`

Clicks and focuses the editable element identified by a snapshot ref, then types text.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `element` | string | yes | Non-empty human-readable element description |
| `ref` | string | yes | Editable-element ref current for the document (see Strict refs) |
| `text` | string | yes | Text to enter; may be empty |
| `submit` | boolean | yes | Whether to send Enter after typing |
| `video_filename` | string | no | Record with 500 ms initial-state pre-roll through the snapshot and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

**Returns:** A post-operation `Snapshot`, or `{operation, recording}` when recorded.

### `browser_select_option`

Selects the specified `option.value` values in the `<select>` identified by a snapshot ref.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `element` | string | yes | Non-empty human-readable element description |
| `ref` | string | yes | `<select>` ref current for the document (see Strict refs) |
| `values` | string[] | yes | One or more exact `option.value` values |
| `video_filename` | string | no | Record with 500 ms initial-state pre-roll through the snapshot and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

Every value is validated before any change. **Returns:** A `Snapshot` after dispatching
`input` and `change`, or `{operation, recording}` when recorded.

### `browser_drag`

Drags between two current refs of the document.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `startElement` | string | yes | Non-empty human-readable source description |
| `startRef` | string | yes | Source ref |
| `endElement` | string | yes | Non-empty human-readable destination description |
| `endRef` | string | yes | Destination ref |
| `video_filename` | string | no | Record with 500 ms initial-state pre-roll, drag milestones, and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

The four drag-specific arguments use camel case in the public schema. The source must be
clickable and the destination visible within the viewport. **Returns:** A post-operation
`Snapshot`, or `{operation, recording}` when recorded.

### `browser_upload_file`

Trusted-clicks a snapshot ref and assigns local files to the chooser opened by that click. It does not search for hidden file inputs with selectors.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `element` | string | yes | Human-readable description of the element that opens the chooser |
| `ref` | string | yes | Ref current for the document (see Strict refs) |
| `paths` | string[] | yes | File paths on the machine running the server and Chrome |
| `video_filename` | string | no | Record with 500 ms initial-state pre-roll, one click milestone, and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

`paths` is limited to 1–20 absolute paths to existing regular files and is resolved to canonical paths by the server. Multiple paths cannot be assigned to a single-file input. Successful results and health responses never include paths.

**Returns:** A `Snapshot` after the file input's `change` event and synchronous handlers
complete, followed by DOM stabilization, or `{operation, recording}` when recorded.
Completion of site-specific asynchronous uploads, thumbnail generation, or media
processing is not guaranteed. If needed, call `browser_snapshot` after `browser_wait`.

### `browser_download_file`

Trusted-clicks a ref and waits for the first download reported by that exact target's
debugger session.

| Argument | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `element` | string | yes | — | Human-readable description of the download control |
| `ref` | string | yes | — | Ref current for the document (see Strict refs) |
| `timeout` | number | no | `10` | One deadline from trusted click through completion, from 0.1 through 60 seconds |
| `browser_id` | string | no | `null` | Browser to route to |

**Returns:** `{download, snapshot}`. `download` contains `suggestedFilename`, the fixed
success state `complete`, `receivedBytes`, `totalBytes`, and `browserId`; `snapshot` is
the fresh post-click accessibility snapshot. The result deliberately omits download
URLs, MIME, Chrome download IDs, absolute paths, and the actual saved filename.

If the click opens a browser-native dialog, the initial result is a dominant
`BrowserDialogSnapshot`. Answer it with `browser_dialog_respond`. An accepted dialog that
starts the download returns a document `PageState` with the same sanitized metadata in
its optional top-level `download` field. The response continues the original deadline
and never retries the click.

The command keeps its debugger session and operation queue entry until completion. A
post-click timeout, cancellation, multiple-download ambiguity, target loss, or snapshot
failure is outcome-unknown and must not be retried automatically. The maximum 60-second
call uses a 65-second extension-response deadline; configure the MCP client's tool
timeout to at least 75 seconds when using that maximum.

## Keyboard, navigation, and timing tools

### `browser_press_key`

Sends a single key or `+`-delimited key chord to the target page.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `key` | string | yes | Key name, single character, or key chord |
| `video_filename` | string | no | Record the key operation with 500 ms initial-state pre-roll and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

Named keys include `Alt`, arrow keys, `Backspace`, `Control`, `Delete`, `End`, `Enter`, `Escape`, `Home`, `Meta`, `PageDown`, `PageUp`, `Shift`, `Space`, and `Tab`. Single characters and chords such as `Control+a`, `Meta+a`, and `Shift+ArrowDown` are also accepted.

**Returns:** Text content `Pressed key <key>`, or `{ "operation": "Pressed key <key>",
"recording": <metadata> }` when recorded. The latest refs are cleared, so call
`browser_snapshot` before the next element operation.

### `browser_navigate`

Navigates the target tab to a URL and captures a snapshot after load completes. The same URL triggers a reload. If no target exists, creates a new inactive tab, makes it the target, and navigates it without foregrounding Chrome UI.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `url` | string | yes | `http://` or `https://` URL |
| `video_filename` | string | no | Record with 500 ms initial-state pre-roll through the destination snapshot and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

**Returns:** A post-navigation `Snapshot`, or `{operation, recording}` when recorded.

### `browser_go_back`

Goes back one entry in the target tab's history.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `video_filename` | string | no | Record through the resulting history snapshot |
| `browser_id` | string | no | Browser to route to |

**Returns:** A post-navigation `Snapshot`, or `{operation, recording}` when recorded.
Returns an error when there is no back history.

### `browser_go_forward`

Goes forward one entry in the target tab's history.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `video_filename` | string | no | Record through the resulting history snapshot |
| `browser_id` | string | no | Browser to route to |

**Returns:** A post-navigation `Snapshot`, or `{operation, recording}` when recorded.
Returns an error when there is no forward history.

### `browser_wait`

Waits for a specified duration while retaining the target. This is a real-time sleep, not a wait for a DOM condition.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `time` | number | yes | Finite number of seconds from 0 through 10 |
| `video_filename` | string | no | Record after a guaranteed initial frame and 500 ms pre-roll, then the wait and 500 ms post-roll |
| `browser_id` | string | no | Browser to route to |

**Returns:** Without `video_filename`, text content `Waited for <time> seconds` exactly as
before. With it, returns `{ "operation": "Waited for <time> seconds", "recording":
<metadata> }` after the download completes. The latest refs are cleared in both cases;
call `browser_snapshot` to read the DOM afterward.

### `browser_wait_for`

Waits for accessible text in the top frame to become visible or hidden and returns a
fresh snapshot.

| Argument | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `text` | string | yes | — | Non-whitespace literal text to match |
| `state` | string | no | `visible` | `visible` when a match exists; `hidden` when none exists |
| `timeout` | number | no | `10` | Finite seconds from 0 through 10 |
| `video_filename` | string | no | `null` | Optional bounded WebM recording |
| `browser_id` | string | no | `null` | Browser to route to |

Matching is case-sensitive against whitespace-normalized names and text from the same
ARIA tree used by snapshots. It is an observation condition, not an element selector;
subsequent actions still require strict refs. Refs of the document stay current.
Success returns a `Snapshot`, or `{operation, recording}` when recorded. Target change,
tab close, top-frame navigation, and timeout return errors without a new snapshot.

## Diagnostic and media tools

### `browser_screenshot`

Captures the target's CSS visual viewport without foregrounding it.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `browser_id` | string | no | Browser to route to |

**Returns:** MCP image content in PNG format. Screenshots and video use the same
orientation-aware Full HD bounds: landscape or square content fits within 1920×1080 and
portrait content fits within 1080×1920. The complete CSS visual viewport is preserved
without cropping, stretching, or upscaling. The agent's virtual cursor is included; the
top-right target/operating status is hidden only during capture.

### `browser_get_console_logs`

Retrieves console calls and uncaught exceptions retained by Chrome Runtime for the target's current document.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `browser_id` | string | no | Browser to route to |

**Returns:** Text content of up to 100 lines. Each line is an independent JSON object.

```json
{"type":"log","timestamp":1750000000000,"message":"ready"}
{"type":"exception","timestamp":1750000000123,"message":"Error: failed"}
```

Each entry contains `type: string`, `timestamp: number`, and `message: string`. This is not an extension-maintained persistent log; it is the buffer Chrome replays for the current document when `Runtime.enable` is called. The same entry may be returned again on a later call.

### `browser_record_video`

Records the current target without performing another page action. The target is not
foregrounded. The command returns only after Chrome reports that the silent WebM download
completed.

| Argument | Type | Required | Description |
| --- | --- | --- | --- |
| `filename` | string | yes | `.webm` basename, at most 200 UTF-8 bytes; paths, control characters, and implicit extension changes are rejected |
| `duration` | number | yes | Recording duration from 0.5 through 10 seconds |
| `browser_id` | string | no | Browser to route to |

Chrome saves below the selected profile's `Downloads/chrome-bridge/` directory and uses
`uniquify`, never overwrite. The result reports the requested name and the actual
Downloads-relative name without exposing an absolute path or Chrome download ID:

```json
{
  "requestedFilename": "checkout.webm",
  "filename": "chrome-bridge/checkout (1).webm",
  "mimeType": "video/webm",
  "durationMs": 1570,
  "width": 1920,
  "height": 1080,
  "frameCount": 15,
  "droppedFrameCount": 0,
  "sizeBytes": 58136,
  "browserId": "b9d746c1-e245-4f2d-9e5d-65fddf63c587"
}
```

Landscape or square recordings fit inside 1920×1080 and portrait recordings inside
1080×1920 without crop, stretch, or upscale. The encoder canvas stays fixed during one
recording. If encoding or download fails, the command returns an MCP error beginning
`Recording failed:` and removes only its own partial download when known.

## Operation-scoped recording API

Wait, click, hover, type, select, key, drag, upload, navigate, back, and forward implement
optional `video_filename`. Tab-management and information
tools do not receive the option. The authoritative ownership constraints, rollout order,
and mixed operation/recording result and error contract are in
[Video recording design](video-recording.md).

The recorded-operation success value is `{ "operation": <existing success
value>, "recording": <metadata> }`; omitting `video_filename` preserves the current
success value and content type exactly. Metadata reports the requested name, actual
Downloads-relative uniquified name, WebM type, elapsed duration, fixed dimensions,
submitted and dropped frame counts, encoded byte size, and stable `browserId` when
available. If the page operation succeeds but saving fails, the tool returns an error
that explicitly warns against automatic retry. If the operation fails, its original
error remains primary even if recording cleanup also fails. If a target changes or closes
after operation entry, the error begins `Operation outcome unknown:`, reports whether a
diagnostic recording was saved, and requires inspecting current page state before retry.

## Errors

Tool errors are returned to the client as MCP error results. There is no published stable set of error codes; humans and agents interpret the message. Common causes follow.

The result text is `Error executing tool <name>: <message>`. The message is shown for
browser/extension errors, relayed extension command errors, the exclusive-session busy
error, and argument validation errors (`ValueError`), which together are the categories
below. Any other exception is an internal error: the client sees only
`Error executing tool <name>` and the server logs the traceback.

| Category | Typical condition | Recovery |
| --- | --- | --- |
| browser unavailable | No extension connection, or specified ID is unknown/disconnected | Check extension settings and `browser_instances` |
| ambiguous browser | `browser_id` omitted with two or more connections | Pass a `browserId` from `browser_instances` explicitly |
| target unavailable | No target selected or target tab closed | Use `browser_tab_open`/`browser_navigate` to create a target, or call `browser_tab_select` after `browser_tabs` |
| content unavailable | Restricted page such as `chrome://` or `about:blank` | Target an HTTP(S) tab or recover with navigate/back |
| stale/invalid ref | Another tab's ref, pre-navigation, an opened dialog, an element that left the page or changed role/name, or a malformed ref | Capture a new `browser_snapshot` |
| element mismatch | Covered, moved away from its click point, non-editable, non-select, or missing option | Choose an appropriate ref/value from a current snapshot |
| navigation failure | No history, load failure, or restricted destination | Check the URL/history and navigate to HTTP(S) if needed |
| upload failure | Invalid path, no chooser, or multiple files for a single input | Correct the paths/ref; interception is cleaned up after failure |
| wait-for timeout | Accessible text did not reach the requested state within 0–10 seconds | Inspect a current snapshot before retrying or changing the condition |
| download outcome unknown | A post-click download timed out, was canceled, became ambiguous, or lost its target/snapshot | Inspect the current page and Downloads; never retry automatically |
| busy | A Direct API exclusive session holds the shared target past the wait timeout, or another operation keeps the tab or the video recorder in use | Nothing was sent; retry later, or work in your own tab with `tab_id` |
| unknown tab | `tab_id` names a closed or unknown tab | Take a current ID from `browser_tabs` |
| extension too old | The connected extension predates the tool's required version | Update the extension |
| timeout/disconnect | Command did not finish within the default 15 seconds (or the download-specific deadline), or disconnected during processing | Check connectivity and obtain current state before deciding whether to retry |
| recorded outcome unknown | Target changed or closed after a recorded operation entered | Inspect current page state and the reported diagnostic recording before deciding whether to retry |

On error, chrome-bridge never implicitly reroutes to another browser/tab or falls back to a similar element.

## Typical workflows

### Single browser: background tab click

```text
browser_tabs()
browser_tab_select(tab_id=123)
browser_snapshot()
browser_click(element="Save button", ref="s12e7")
```

### Multiple browsers

```text
browser_instances()
browser_tabs(browser_id="b9d746c1-e245-4f2d-9e5d-65fddf63c587")
browser_tab_select(tab_id=123, browser_id="b9d746c1-e245-4f2d-9e5d-65fddf63c587")
browser_snapshot(browser_id="b9d746c1-e245-4f2d-9e5d-65fddf63c587")
```

### Several clients in one browser

```text
tab = browser_tab_open(url="https://example.test/", active=false, set_target=false)
browser_snapshot(tab_id=tab.id)
browser_click(tab_id=tab.id, element="Save button", ref="s12e7")
browser_press_key(tab_id=tab.id, key="Enter")
```

### Upload with asynchronous processing

```text
browser_snapshot()
browser_upload_file(
  element="Attach images button",
  ref="s20e9",
  paths=["/absolute/path/image.png"]
)
# Direct result includes synchronous change-handler state.
browser_wait(time=1)
browser_snapshot()
# Observe site-specific asynchronous completion here.
```

## Direct API v1 and Python SDK

Python applications install `chrome-bridge-sdk` and call the same 21 operations without
an MCP client. All operations are methods of an exclusive async session:

```python
from chrome_bridge_sdk import ChromeBridge, SessionStatus

chrome = ChromeBridge(status_callback=lambda status: print(status.value))

async with chrome.session() as session:
    tabs = await session.browser_tabs()
    await session.browser_tab_select(tab_id=tabs[0].id)
    snapshot = await session.browser_snapshot()
```

The 21 high-level methods use Pythonic snake_case arguments and return frozen typed models
such as `Tab`, `Snapshot`, `Screenshot`, `ConsoleEntry`, and `Recording`. Recorded calls
return `RecordedResult[operation type]`; `Screenshot.image_bytes` decodes its base64 data.
`browser_type` defaults `submit=False`, and drag arguments are `start_element`,
`start_ref`, `end_element`, and `end_ref` even though the low-level tool schema retains
its existing wire names.

The SDK exposes `session.call(method, arguments)` for raw JSON results and
`session.tool_definitions()` for framework-neutral LLM integration. It has no public open,
close, restart, or finish method. A session reuses a compatible server or lazily starts a
shared managed server, then holds the process-wide lease on the shared target until the
context exits. Page methods accept `tab_id` as their last argument; such calls wait only
for their tab, also when another client holds the lease. An optional sync or async `status_callback` receives `SessionStatus`
transitions for server, extension, and FIFO lease waits. Callback failures are logged and
do not interrupt browser work.

SDK exceptions expose `code`, `retryable`, and `outcome_unknown`. A nested session in the
same asyncio task raises `NestedSessionError`, including when it uses another
`ChromeBridge` instance. A different task is allowed to request a session and waits in
the server FIFO like another process.

`GET /api/v1/meta` returns `service` (`"chrome-bridge"`), `apiVersion`, `serverVersion`,
`implementation` (`"python"` or `"dart"`), `instanceId`, `mode`, `extensionConnected`, and
`connectedBrowserCount`.

Direct API endpoints are `GET /api/v1/meta`, `GET /api/v1/tools`,
`POST /api/v1/sessions`, session heartbeat/release endpoints, and
`POST /api/v1/call`. Explicit calls send both `Authorization: Bearer <token>` and
`X-Chrome-Bridge-Session: <id>`. A call without both headers is an independently queued
single operation. A call that names a tab needs no session and does not wait for one.

Success uses `{ "ok": true, "result": ... }`. Errors use
`{ "ok": false, "error": { "code", "message", "retryable",
"outcomeUnknown" } }`. The SDK never automatically retries a call whose outcome may be
unknown. Direct screenshots retain base64 data and dimensions, console logs are arrays,
and key/wait results are structured; the MCP representations documented above remain
unchanged.
