# Let several clients work in different tabs of one Chrome at once

**State (2026-12-31): the form is agreed; stage 2 (extension, both servers, SDK) is being
implemented.** See "Decisions" and "Progress".

**Done when:** two clients act in two tabs at the same time with E2E coverage, in both
servers (`scripts/check_server_conformance.py`), clients that never name a tab behave as
today, and SPEC and docs are updated.

## Problem

Page operations act on one target tab per browser. Several users of one Chrome (agents
inside one embedding app, or separate MCP clients) therefore share it:

- User A selects tab 1, user B selects tab 2, and A's next key press, navigation or
  screenshot goes to tab 2. Refs are safe (a ref is refused outside its own tab), but
  operations without a ref are not
- Everything runs one at a time. One user's 10 s wait stops everyone, and an exclusive
  session stops all other clients for as long as it is held

## Proposal

**Every page operation takes an optional `tab_id`. Without it, the operation goes to the
shared target exactly as today. With it, the operation acts on that tab and neither reads
nor changes the shared target.** Operations on different tabs run at the same time;
operations on one tab run one after another.

```text
tab = browser_tab_open(url="https://example.test/", active=false, set_target=false)
browser_snapshot(tab_id=tab.id)
browser_click(tab_id=tab.id, element="Save", ref="s12e7")
browser_press_key(tab_id=tab.id, key="Enter")
```

Details:

- `tab_id` is added to the 17 page tools. `browser_dialog_respond` does not need it: a
  dialog ref is already unique in the browser
- A ref of another tab is refused as stale, as now. A closed or unknown `tab_id` is an
  error; it never falls back to the target, and `browser_navigate` with a `tab_id` never
  creates a tab
- `browser_tab_open` and `browser_tab_activate` get `set_target` (default `true`, as
  today). With `false` they leave the shared target alone. Without this, the first tab a
  `tab_id` client opens would become the target, and a client that names no tab would
  navigate it away

### Why not a target per client

MCP is served statelessly, so the server has no client identity to hang a target on. It
would need an identity, its lifetime and its cleanup, and one embedding app with several
agents would still be one client. `tab_id` needs no state in the server, follows the same
rule as `browser_id` (named per call, no server-side selection), and shows in the call
where it goes. A caller that wants "my last tab" can remember it (see "Embedding app").

## What can run in parallel

The limit is not `chrome.debugger`. Three things in our code serialize everything: the
server's process-wide FIFO, the extension's single `pageOperationQueue`, and the checks
that the global target did not change (`requireUnchangedTarget`, about 30 places).

| Operation | Parallel across tabs | Note |
| --- | --- | --- |
| Snapshot, click, hover, type, select, key, navigate, back/forward, wait, wait-for, screenshot, console, upload, download | yes | |
| Drag | yes in the probe | Headless only. Check with a window before release; if it fails, one drag at a time |
| Recording (`browser_record_video`, `video_filename`) | **one per browser** | There is one offscreen encoder, and starting a second recording resets the first. Others may work in their tabs meanwhile |
| Changing the shared target | one at a time | Also open/navigate when they adopt a target |
| Showing a tab (`browser_tab_activate`) | one at a time, last one wins | Chrome has one foreground for the person |
| List, open, close | yes | Close waits for a running operation on its tab, but not for an open dialog |

Outside our control and still shared: the clipboard, the Downloads folder, permission
prompts, and logins and cookies of the profile.

## Two users in one tab

Allowed, in arrival order, one operation at a time (Chrome refuses a second debugger
attachment to a tab, so this is also a technical need). An operation is never split, but
another user's operation may fall between two of yours:

- An operation with a ref is safe: it acts on that element or is refused as stale
- A key press goes to whatever has focus by then, and a navigation replaces the page for
  both. Chrome Bridge does not prevent this, as it does not when the person uses the tab

If a tab stays busy for 10 seconds (a long download, for example), the waiting operation
fails as `busy` with nothing sent. This limit is needed: today a command's 15 s timeout
starts when it is sent, so an operation queued in the extension could time out for the
caller and still run afterwards.

## Exclusive sessions

An exclusive session (Direct API, SDK) today stops every other client. Proposed: **it
holds the shared target, not the whole Chrome.**

- Calls that name no tab wait for the session, as today
- Calls with a `tab_id` run beside it, from any client
- Calls inside the session with a `tab_id` run in that tab's lane, so one session can also
  work in several tabs at once

What a session user loses: another client that explicitly names the session's own tab can
now act in it. No current client does that, because page operations cannot name a tab today. If it
becomes a real problem, a session could reserve tabs; that is left out for now.

## Changes per component

### Extension (0.7.0)

- Optional `tabId` on the page commands and `setTarget` on `tabs.open` / `tabs.activate`,
  in the canonical protocol schema
- Resolve the tab once at the start of an operation and pass it down. An operation without
  `tabId` keeps the "target did not change" checks; one with `tabId` checks only that its
  tab still exists
- One queue per tab instead of one for the browser. An operation on the shared target
  joins the queue of the tab that is the target when it starts
- Per tab instead of single: the operating token, and the retained dialog with its
  recovery marker. A dialog then blocks only its own tab. Selecting another target stays
  refused while the *target* has a dialog, as today. Read an old single marker once, so an
  update during an open dialog recovers
- A queue for recordings
- Title marks: `● ` while an operation runs, on any tab. `◉ ` on the target, as today, and
  on a tab used by `tab_id` until 5 minutes without an operation, so the person can see
  which tabs are in use. The popup lists them

### Python and Dart servers, SDK (0.7.0)

- `tab_id` and `set_target` on the tools; the Dart contract is regenerated from Python
- The coordinator gets lanes: the shared lane (today's FIFO and sessions) and one lane per
  browser and `tab_id`. If a named tab happens to be the target, the extension's queue for
  that tab puts the two in order
- The SDK gets the same optional arguments. The Dart API gains nothing new: `server.call`
  with a `tab_id` needs no session

### Embedding app

Checked against an app that embeds the Dart server and serves several agents through one
session. **Remembering each agent's last tab works**, because every request already carries
the agent's identity where the browser calls are made:

- Keep `(agent, browser) -> tab` in memory. Opening or selecting sets it, closing or a
  "tab is gone" error clears it, and page calls add it as `tab_id`
- No remembered tab: navigate opens a background tab and remembers it; other operations
  say to open or select a tab. After a restart the agent selects again
- Stop taking the exclusive session. Agents stop waiting for each other and for other
  clients, and other clients no longer wait for the app's 90 s idle release
- The tab list's `targeted` should mean "this agent's tab"
- Not covered: one agent doing two things at once still shares its own last tab. An
  explicit tab argument in the app's own tools would solve that later

**The wrong-tab problem can be fixed before any of this, with the extension that is
already published.** The app sends "select my tab" and the operation as one unit, one unit
at a time, inside its session. Refs survive target switches since extension 0.6.0, so
nothing is lost. In the probe the extra select took 4–13 ms. It does not give
parallelism: one agent's wait still holds the others, and an open dialog blocks everyone.
The same code is the fallback while a browser still has an older extension.

## Version differences

| Server | Extension | Without `tab_id` | With `tab_id` |
| --- | --- | --- | --- |
| new | new | as today | parallel |
| new | old (0.6) | as today, same messages | The server refuses with "requires extension 0.7.0", nothing sent |
| old (0.6) | new | as today, same messages | **Silently ignored: it acts on the shared target** |

- The last case is dangerous and cannot be fixed in servers already released: both ignore
  unknown arguments. A client that adds `tab_id` in code must first see it in the tool's
  schema (`/api/v1/tools`, `tools/list`). A model that reads the tool list does this
  naturally, the SDK only accepts a server of its own minor version, and an embedding app
  ships its own server
- The old extension also rejects the new field by itself (its schema allows no extra
  fields), so the server check is for a clear message
- The protocol version does not change: the fields are optional and gated by the extension
  version, like the tools added in 0.3 and 0.4

## Existing MCP clients

Nothing changes for a client that sends no `tab_id`: same arguments, results, target and
order. Three differences are visible:

- Another client may be working in other tabs at the same time
- `browser_tabs` and `browser_instances` answer at once. Sent together with other calls, the
  list no longer shows their effect
- The tool list grows by one optional argument per page tool, which costs a model some
  tokens. The server instructions gain one sentence on when to use it

## Chrome Web Store

The extension changes, so a new version must be submitted for review. **No new permission
is needed**: `debugger`, `tabs` and the host permissions already cover any tab. The
listing and the `debugger` and `tabs` justifications say "the selected target" and need a
small wording change. The updates 0.5.0 and 0.6.0 were both published on the day of
submission; that is no promise for the next one.

## Stages

1. **Embedding app, no change here:** pair select and operation. Stops the wrong-tab
   operations now
2. **Extension and both servers together** (they share the schema): the tab passed through
   operations, per-tab queues and dialogs, lanes, version check, conformance, SDK. Split
   into commits in this order: extension internals with unchanged behavior, then `tabId`,
   then the server lanes
3. **Docs and release:** SPEC, `api.md`, `architecture.md`, `browser-dialogs.md`,
   changelogs. Submit the extension first (it is safe with old servers), then publish the
   servers and SDK
4. **Embedding app:** use `tab_id`, drop the session, keep stage 1 as the fallback for
   older extensions

## How to verify

- Unit: lanes (different tabs overlap, one tab keeps order, shared lane and session as
  before, `busy` after the limit with nothing sent), version check, dialog state per tab
- Conformance: two overlapping `tab_id` calls and a held session, on both servers
- E2E, two MCP clients, each server:
  - A 3 s wait in tab 1 does not delay a click in tab 2. Must fail when the lanes are
    turned off
  - Interleaved typing, keys, navigation and screenshots land only in their own tab, and
    the shared target and the active tab never change
  - A dialog in tab 1 does not stop tab 2, and each dialog is answered by its own ref
  - Two recordings queue and both files are complete
  - Two clients in one tab: nothing is mixed inside an operation, and a stale ref is
    refused after the other one navigates
  - A tab closed during an operation affects only that operation
  - The existing specs pass unchanged; they are the check that nothing broke
- Compatibility: new server with the released 0.6.0 extension, and the released server
  with the new extension
- Playwright emulates focus on the pages it attaches to, so also run a small check in a
  browser that Playwright does not attach to (as the probe did)
- By hand in branded Chrome with a window: drag in two tabs, downloads in two tabs,
  Chrome's "is debugging this browser" bar, and typing by the person during an operation
- `tasks/e2e-flakes.md` first, or at least a baseline of its failure rate, so new failures
  can be told apart

## What was measured (2026-12-31)

Bundled Chromium 158, headless, a temporary profile, the 0.6.0 extension's own debugger
code called directly for several tabs, no automation client attached to the pages. Two
tabs shared an origin, one was on another host.

| Check | Result |
| --- | --- |
| Type and press keys in 3 background tabs at once, 12 rounds | Input overlapped in every round; all 36 texts correct, all events trusted, every page saw itself focused |
| Same work, one tab after another and at once, 8 alternating rounds | Median 891 ms and 307 ms |
| Screenshots of 3 tabs at once, 5 rounds | Always the right page |
| Drag in 3 tabs at once, and drag in one while typing in two, 4 rounds each | All completed |
| File choosers and downloads in 3 tabs at once | Each reported to its own tab |
| Confirm dialog open in one tab, typing in the others | Both worked, same origin included |
| Two attachments to one tab | Refused by Chrome |
| Recording one tab while typing in two others | 21 frames, none dropped |
| Two recordings at once | **Both failed** |
| Active tab | Never changed |

Through the released server path (0.6.0 server and extension):

| Check | Result |
| --- | --- |
| Tab list from client B during a 3 s wait by client A | Waited 2.8 s |
| Key press with an unknown `tab_id` argument | Accepted, and `tab_id` ignored |
| New fields given to the 0.6.0 extension's schema check | Rejected |
| Two users typing in two tabs through one session | All keys of both users went to one tab |
| The same with select and operation paired | Every key and text in the right tab |

Not checked: a browser with a window, branded Chrome, Windows, more than 3 tabs, sites
with heavy pages, and the proposed code itself.

## Decisions

| Decision | By |
| --- | --- |
| Page operations take an optional `tab_id`; without it nothing changes. An embedding app fills in the last tab each of its agents chose | kiarina, 2026-12-31 |
| Two users in one tab are not refused | kiarina, 2026-12-31 |
| Submitting to the Store needs a separate go-ahead right before it | kiarina, 2026-12-31 |
| An exclusive session does not stop `tab_id` calls. Otherwise one session still stops everyone | agent, 2026-12-31 |
| Stage 1 (select and operation paired in the embedding app) is done as well | agent, 2026-12-31 |
| A tab used by `tab_id` keeps its title mark for 5 minutes, so the person sees which tabs are in use | agent, 2026-12-31 |

Releases and package publication also wait for a go-ahead at stage 3. Stages 1 and 4 are
done in the embedding app's own repository.

## Progress

Stage 2 is implemented on `main` and unreleased (extension 0.7.0; the server and SDK
versions change at the release). SPEC, `api.md`, `architecture.md`, and
`browser-dialogs.md` describe it as built.

Differences from the design above:

- `browser_dialog_respond` also takes `tab_id`. The ref alone still finds the dialog, but
  without `tab_id` the call waits for the shared target like any other
- `browser_tab_close` of a tab that calls name does not wait for an exclusive session, and
  closes the tab even when an operation is stuck in it. Closing any other tab keeps its
  place in the shared order, as today
- `browser_instances` and `browser_tabs` no longer wait for anything
- A tab that Chrome discarded, and maybe gave a new ID, stays the same tab (agent,
  2026-12-31): earlier IDs keep naming it, results tell the current one, and its page is
  loaded again

### Checked (2026-12-31)

- E2E 17 of 17 with the Python and with the Dart server. Turning the lanes into one, or
  removing them, makes the new tests fail
- Conformance: 124 steps, equal. The released server with this extension, and this server
  with the released 0.6.0 extension, pass the existing E2E specs
- Chromium without Playwright attached to the pages, three clients in three tabs (type,
  key, screenshot, drag): 9.9 s at once, 29.9 s one after another, nothing mixed. Chrome's
  background throttling was turned off for this; with it on, see
  `tasks/background-tab-stalls.md`

### Known limits

- An operation that timed out for its caller may still finish later, as before. While it
  runs, its tab is busy

### Reviewed and left as they are

- After the extension reconnects, the server does not know that an operation of the
  connection before may still use the shared target's tab. A shared call then waits up to 10
  seconds within its normal 15, so it can time out and still run. This needs a named
  operation in the target's tab across a reconnect. Always allowing 25 seconds would make
  every client wait longer for a page that hangs
- Closing the shared target keeps its place in the order of calls that name no tab, unless
  a call has named that same tab since it was selected. One such call is enough. Waiting then
  too would make a client that works in its own tab wait for everyone else's operations
- `browser_navigate` in a discarded tab loads the old page before the new one. Skipping it
  would need a second way into an operation, for a page without a document
- When something discards a tab in the middle of an operation and the tab keeps its ID, the
  operation gets no answer: it times out, and the tab stays busy until it is closed. Seen
  only with an explicit `chrome.tabs.discard`. Whether Chrome's own memory saver does this
  to a tab under the debugger was not checked
- `◉` marks the target and the tabs in use alike. The popup tells them apart; a second
  glyph would need explaining in the page title
- Tabs that share a process through `window.open` stop together during a dialog. Chrome
  decides this, and the extension cannot see it in advance

### Checked in branded Chrome with a window (2026-12-31)

Chrome 159 on macOS and on Windows 11, temporary profiles, extension at `f2d8f35`, each with
the Python and the Dart server: every step of `windowed-check.mjs` passes. That covers two
background tabs at work while keys go to the front tab, drags in two tabs, downloads,
recordings, a dialog, the marks and the popup, DevTools on one tab, and a minimized window.
The front tab stays in front and keeps its focus and every key.

- Updating from the released 0.6.0 while a dialog is open recovers after the answer. The
  update was a reload of the unpacked extension, not one by the Store
- The marks go after 5 minutes (macOS)
- Chrome's "is debugging this browser" bar moves the page by about 55 pixels when it first
  appears. It did not flicker between operations
- A type or a key press in a background tab takes about 2 seconds, against 1.3 with
  Playwright: Chrome slows the timers of background tabs. Nothing timed out
- On Windows, screenshots of still background pages often stayed unanswered, with 0.6.0 too.
  Fixed; all 30 captures of the check after it were answered, some after 1 to 4 seconds
- On Windows, a recording of a background tab gets only 1 to 6 frames per second, with 0.6.0
  too. Left: Chrome draws hidden pages rarely there
- The E2E specs pass again on both servers (25 of 25). The released 0.6.0 extension with both
  new servers, and the released server with the new extension, pass the existing specs

### Left for stage 3

#### By a person, about 5 minutes

Only a person can judge typing, above all with an input method, while agents work. In a
checkout with `npm ci` and `uv sync` done:

```bash
MANUAL=120 node apps/extension/e2e/windowed-check.mjs
```

A Chrome window opens with a form in front. For 2 minutes:

1. Type in "Name", also with the Japanese input method. No character may be lost, no
   conversion may end by itself, and the cursor may not leave the field
2. Scroll, and answer some of the questions with the mouse. The pointer may not move by itself
3. Work in another application for a while. Chrome may not come to the front
4. Open the background tabs once: a second pointer moves, and the title begins with `◉` or `●`

At the end the terminal prints what the front page received. `failures` should be empty,
except for moments when a background tab was used by hand.

#### After kiarina's go-ahead, in this order

1. Raise the root, server and SDK to 0.7.0 with the SDK's bound `>=0.7,<0.8`, and the Dart
   package. Date the four changelogs. Run the validation of `release.md`, commit, wait for CI
2. In the Store's developer dashboard, save (not submit) the new `debugger`, `storage` and
   `tabs` justifications from `docs/concepts/chrome-web-store.md`. Permissions stay the same
3. Push the tag `v0.7.0`. The workflow publishes the GitHub Release, then PyPI, then submits
   the extension; approval publishes it without another step
4. Create `waiting/chrome-web-store-v0.7.0-review.md`. After approval, confirm 0.7.0 in the
   everyday Chrome
5. Release the applications that pin the SDK to 0.6, and use `tab_id` in the embedding app
   (stage 4). The new servers refuse `tab_id` until the extension is updated, so stage 4
   needs its fallback

Taking it back: before the tag, nothing is public. During the review, the submission can be
cancelled in the dashboard. After that neither the Store nor PyPI goes back to an older
version: publish a fixed 0.7.1. Until it is approved, clients that never use `tab_id` are
the ones to watch, and the verified 0.6.0 ZIP can be loaded unpacked instead of the Store
copy.
