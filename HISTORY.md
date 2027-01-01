# History

## 2027-01-01

### Extension 0.7.0 is published

- The Store approved and published 0.7.0 on the day of submission. The update service serves
  0.7.0, and its package has the same files as the released ZIP apart from Chrome's
  `update_url` and `_metadata`. Status run `53075411868` reports `PUBLISHED`, no warning.
- Checked that package against the older Dart server embedded in an app (`840095c`, which
  reports 0.5.1), with no `tab_id`: the E2E specs for existing behavior pass (6 of 6), and the
  app's own driver, which selects a tab and operates as one unit, works for two users:
  typing, keys, screenshots, a download, a recording, navigation, dialogs, closing, and a
  restart of the server. The restart fails with 0.6.0 when an operation was running.
- One difference for such a server: behind a stuck page, an operation fails after 10 seconds
  with `Busy: ` instead of timing out after 15. That driver took a timeout as "still
  running", so it now passes on the busy message instead of its own. Nothing reached another
  tab.
- Not checked: that the everyday Chrome has updated, and `tab_id` there.

### v0.7.0 released (extension 0.7.0, server and SDK)

- Several clients can work in different tabs of one Chrome at once: page tools take an
  optional `tab_id`, and opening or showing a tab can leave the shared target alone. Each
  tab has its own queue, dialog, and in-use mark. An exclusive session holds the shared
  target only. SPEC and `docs/concepts/` describe it; the full design, its measurements, and
  the review are in `tasks/concurrent-tab-clients.md` at tag `v0.7.0`.
- Released with it: a discarded tab stays the same tab, also when Chrome gives it a new ID;
  screenshots of still background pages no longer stay unanswered (often on Windows, with
  0.6.0 too); an operation its caller gave up on while it waited never runs; a server
  restart no longer fails the next server's operations.
- Decided by kiarina on 2026-12-31: the optional `tab_id`, that two users in one tab are not
  refused, and the release. Decided by the agent: a session does not stop named calls, the
  mark stays for 5 minutes, and a renumbered tab is followed.
- Checked before the release, on macOS and Windows development machines: E2E 26 of 26 with
  the Python and the Dart server, conformance over 128 equal steps, the released 0.6.0
  extension and server against the new ones, and every step of `windowed-check.mjs` in
  branded Chrome 159 with a window. Three clients in three tabs took 9.9 s for what took
  29.9 s one after another (background throttling off). kiarina typed in the front tab with
  the Japanese input method while two agents worked 16 and 15 rounds: no failure, and the
  converted text was kept.
- kiarina saved the new `debugger`, `storage` and `tabs` justifications in the Store
  dashboard. Permissions are unchanged. Tag `v0.7.0` (`0066926`, release workflow
  `53062345396`) passed all four jobs: GitHub Release with six assets, whose checksums equal
  the local build; PyPI has `chrome-bridge-mcp` and `chrome-bridge-sdk` 0.7.0; the Store has
  0.7.0 in `PENDING_REVIEW` (`waiting/chrome-web-store-v0.7.0-review.md`).
- Closed `tasks/concurrent-tab-clients.md`. Slow or sparse work in background tabs stays in
  `tasks/background-tab-stalls.md`.

## 2026-12-31

### Extension 0.6.0 is published

- The Store approved and published 0.6.0 on the day of submission (2026-10-15): the
  listing shows 0.6.0 and the daily status run `38835921014` reports `PUBLISHED` with no
  pending submission. Found on 2026-12-31, well after the check date in `waiting/`.
- `/health` of the server on the macOS development machine reports extension 0.6.0 for
  the connected everyday Chrome. Whether that copy came from the Store was not checked.

## 2026-10-15

### v0.6.0 released (extension 0.6.0, server and SDK)

- Each tab keeps its element refs across target switches: the background stores one
  `refEpoch:<tabId>` key per tab, target selection clears nothing, and a tab's epoch ends
  on its dialog, its navigation (also in the background) and its close. E2E
  `stable-refs.spec.js` covers refusal while another tab is the target, reuse back on the
  tab with no new snapshot, and staleness after a background navigation. Full E2E 9/9
  with the Python and the Dart server; `validate_release.py` 9/9; reproducible build.
- Tag `v0.6.0` (release workflow `38746399299`) passed all four jobs: PyPI has
  `chrome-bridge-mcp` and `chrome-bridge-sdk` 0.6.0 (no server change; versions follow
  the extension's minor), the Dart package follows (0.6.0), and the Store has 0.6.0 in
  `PENDING_REVIEW` (`waiting/chrome-web-store-v0.6.0-review.md`).
- Upgraded the `uv tool` installs on the macOS and Windows development machines to 0.6.0.
  Closed `tasks/refs-across-target-switches.md`.

### v0.5.2 published (server and SDK)

- Tag `v0.5.2` (release workflow `38670723688`) passed all four jobs: PyPI has
  `chrome-bridge-mcp` and `chrome-bridge-sdk` 0.5.2 (a late extension answer no longer
  closes the connection; `/api/v1/meta` reports `implementation`). The Store step skipped
  (`extension-version-already-published`, 0.5.0). The Dart package's version follows (0.5.2).
- Upgraded the `uv tool` installs on the macOS and Windows development machines to 0.5.2.

### Dart server follow-ups decided

- A late extension answer (after its command timed out) no longer closes the connection,
  in both servers: the timed-out ID is remembered for 120 seconds and its answer is
  logged and ignored once; any other unknown ID still closes it. Before, one slow page
  operation failed every pending command and forced a reconnect with backoff.
  `scripts/check_server_conformance.py` now checks that the next call works (88 steps,
  equal).
- The Dart package stays on git (pinned commit), not pub.dev: Spirits Garden is its only
  user and its API is still changing. Publish when another app needs it or a build cannot
  fetch from GitHub (`packages/mcp-dart/README.md`).
- Closed `tasks/dart-server-followups.md`.

### Extension 0.5.0 published

- Chrome Web Store approved 0.5.0 the day it was submitted (status run `38666472480`,
  `publishedState=PUBLISHED`). kiarina updated the three PCs; the branded Chrome on the
  Mac reports 0.5.0 (`browser_instances`). Closed `waiting/chrome-web-store-v0.5.0-review.md`.

### Dart server for apps that embed Chrome Bridge

- Why (decided with kiarina): Chrome Bridge was built for Spirits Garden, whose body was
  going to run in Python. The body now runs in Dart, and a released app cannot ask people
  to install Python and uv. Compared with shipping the Python server as one executable
  (PyInstaller-style), an in-process Dart server avoids a child process, signing a bundled
  binary, and antivirus false positives on Windows.
- `packages/mcp-dart` (`chrome_bridge_mcp`): the extension endpoint (v1/v2 hello), the
  registry, the controller with the same checks, coordination and exclusive sessions, the
  Direct API, MCP (stateless Streamable HTTP with JSON responses, as the Python server
  runs it), `/health`, the Host/Origin checks, in-process `call`/`session`, and
  `PortInUseError` naming the occupant. No Dart SDK (client for an outside server) for now.
- Port policy (kiarina): an embedding app always uses its own server; a taken port is
  reported, never worked around (the extension connects to one port).
- Kept the same: `scripts/export_dart_contract.py` copies the schemas, MCP tools and
  handshake, and Direct API tools from the Python server (checked by `validate_static.py`);
  `scripts/check_server_conformance.py` runs 87 steps through both with a fake extension
  (equal); the isolated E2E runs against either (`CHROME_BRIDGE_E2E_SERVER=dart`). CI has a
  "Dart server" job and runs the E2E against Dart too; all green on `69d3509`.
- `/api/v1/meta` gained `implementation` (`python`/`dart`) in both servers.
- Embedded in the Spirits Garden prototype's body: with no Python server running, the
  Store extension 0.4.1 connected to the app's own server on Mac and Windows and a Google
  search → official site → diagnosis → screenshot → close flow passed (14 and 13 steps).
- Found while comparing: when the extension answers after the command timed out, both
  servers close the extension connection ("Unknown response id"). Left for a decision
  (`tasks/dart-server-followups.md`).

### Stable element refs and ref input that stays on its element; v0.5.1 and extension 0.5.0

- Found while an orchestrator drove the Direct API on the "ぎふりょく診断" form
  (gifuquest.blazeworks.jp): clicks sometimes landed on the option below, and the submit
  button was reported "not clickable". Cause: the page's `scroll-behavior: smooth`, which
  `scrollIntoView({behavior: "auto"})` follows, so the point was taken mid-scroll. A
  fixture reproduced it (10 clicks gave `1,2,-,4,-,-,3,4,-,-` instead of
  `1,2,3,4,1,2,3,4,1,2`, all reported successful). Fixed by instant scrolling and a hit
  check right before input (measured once more, otherwise refused with nothing sent).
- Refs now last as long as their element within a document (ref epoch per document; ids
  kept per `Element`; stale when detached or its role or name changed; names computed as
  if visible so hover-only buttons keep their refs). New epoch on target change,
  navigation (also back/forward cache) and dialogs. Measured with an orchestrator on the
  diagnosis form: gpt-5.6-luna 50 calls / 3.49M input tokens → 19 / 0.67M; Claude Haiku
  4.5 went from never reaching the result to 17 calls / about 0.36M. gpt-6.1-sol and
  Claude Opus 5.5 had already finished in 23 calls with the old refs.
- Decided with kiarina: no fingerprint matching for replaced nodes (step 2). On
  Playwright's React TodoMVC demo every row that stayed on screen kept its refs through
  toggle, filters, delete and clear completed; only a row React rebuilt after a filter got
  a new ref, and its checkbox shared role and name with the others, so a match would have
  been ambiguous anyway.
- Released: tag `v0.5.1` (release workflow `38654165075`) passed all four jobs; PyPI has
  `chrome-bridge-mcp` and `chrome-bridge-sdk` 0.5.1 (only the server's instructions text
  changed); extension 0.5.0 uploaded to Chrome Web Store (`uploadState=SUCCEEDED`,
  `submissionState=PENDING_REVIEW`, `DEFAULT_PUBLISH`, 100%). Follow-up:
  `waiting/chrome-web-store-v0.5.0-review.md`.
- Closed `tasks/chrome-web-store-v0.4.1-rollout.md`: the branded Chrome's Store copy
  reports 0.4.1 (`browser_instances`, 2026-10-15).
- CI on the release commit failed on `npm audit`: a new critical advisory for
  `proxy-addr` (dev dependency through `@modelcontextprotocol/sdk` → `express`, not in the
  extension ZIP); updated to 2.0.8 in `bf36b64`.

## 2026-09-28

### Split external waits into `waiting/`

- Task management now has `waiting/` for items blocked on an outside condition (store
  review, upstream release, a reply, a date), one file each with how and when to check.
  When a task starts waiting, it ends: its results go here and a `waiting/` file replaces it.
  When the condition is met, a new task is created. `AGENTS.md` was updated accordingly.
- The only task, `tasks/chrome-web-store-v0.4.1-rollout.md`, is no longer waiting: the Store
  status run of 2026-09-24 already reported `PUBLISHED` with no pending submission, and the
  public listing showed 0.4.1 on 2026-09-28. The branded-Chrome check remains as the task.

## 2026-09-23

### v0.5.0 and extension 0.4.1 published

- Tag `v0.5.0` (release workflow `35854954896`) passed all four jobs: built and verified
  artifacts, created the GitHub Release with five artifacts and `SHA256SUMS`, published
  `chrome-bridge-mcp` and `chrome-bridge-sdk` 0.5.0 to PyPI, and uploaded extension 0.4.1
  to Chrome Web Store (`uploadState=SUCCEEDED`, `submissionState=PENDING_REVIEW`,
  `DEFAULT_PUBLISH`, 100%). Approval publishes automatically; follow-up is
  `tasks/chrome-web-store-v0.4.1-rollout.md`.
- Clean install from PyPI of `chrome-bridge-sdk==0.5.0` resolved `chrome-bridge-mcp`
  0.5.0 and `mcp` 2.2.0, and the SDK's derived compatible series is `0.5`.

### v0.5.0 (server, SDK) and extension 0.4.1 release preparation

- Server and SDK go to 0.5.0 (minor): the MCP SDK 2.2 requirement changes which
  environments can install them, and `chrome-extension://` origins lose `/api/v1/*`.
  Normal MCP and Direct API use from local processes is unchanged. The extension goes to
  0.4.1 (patch) for the bounded frame capture fix.
- Two more lockstep spots surfaced during the bump. The SDK's runtime `/api/v1/meta`
  check hard-coded `startswith("0.4.")`, so SDK 0.5.0 would have rejected its own
  server; it now derives the series from its installed version. The isolated E2E
  hard-coded `extensionVersion: "0.4.0"` and failed `validate_release.py` after the
  bump; it now reads the version from `manifest.json`. Neither needs editing on future
  bumps.
- Verified before tagging: 181 Python, 8 SDK, 13 scripts, 57 extension tests; ruff;
  lint; static validation; `validate_release.py` with all seven release-artifact E2E
  tests; byte-identical release builds.

### Chrome Web Store v0.4.0 verified in branded Chrome

- The Store copy (`ogmocgobegbjbecakclahodnhhfmccad`) was already the only enabled Chrome
  Bridge in one profile of branded Chrome 153.0.8010.53, so nothing had to be toggled.
  The one connected instance reported 0.4.0 over protocol v2, and its `browserId` was
  found only in that Store item's extension storage, tying the connection to the Store
  copy rather than the unpacked one enabled in another profile.
- Through the SDK against the current `main` server (MCP SDK v2), a dedicated inactive
  loopback tab was auto-targeted, navigated twice with a single title prefix, raised an
  `alert` answered in the background, and immediately returned a PNG screenshot; the
  post-alert DOM change was in the next snapshot. Active tab unchanged, only the test tab
  closed, and no tab was left with a stale prefix, so the pre-marker title case did not
  occur.
- Recorded the published version, status, and the submitted ZIP checksum in
  `docs/concepts/chrome-web-store.md` and the README.
- Note for the next extension release: `main` already carries runtime changes (bounded
  frame capture) while the manifest still says 0.4.0, so a local build no longer matches
  the Store ZIP checksum. Bump the extension version with those changes; the release
  workflow skips Store mutation for an already-published version.

### MCP Python SDK v2

- Moved `packages/mcp` from `mcp[cli]>=1.27,<2` to `mcp[cli]>=2.2` with no upper bound
  (resolved 2.2.0; adds `mcp-types` and `opentelemetry-api`, drops `httpx-sse` and
  `pydantic-settings`, none imported here). `FastMCP` became `MCPServer`, and
  `stateless_http`, `json_response`, and `streamable_http_path` moved to
  `streamable_http_app()`.
- Error contract (decision A of the survey): the `tool` wrapper re-raises
  `ExtensionUnavailableError`, `ExtensionCommandError`, `CoordinatorBusyError`, and
  `ValueError` as `ToolError`. v2 then renders `Error executing tool <name>: <message>`,
  byte-identical to v1, so every api.md category and every E2E text check is unchanged.
  Other exceptions show only `Error executing tool <name>` and are logged. api.md gained
  "busy" and "extension too old" rows. Rejected: mapping every exception (leaks internal
  bug text) and a new common base class (touches ~25 `ValueError` sites and 16 tests).
- Host/Origin: on v1 and v2 alike, the SDK's DNS-rebinding check ran on `/mcp` in
  addition to `LoopbackSecurityMiddleware` and was stricter than SPEC (it rejected
  `chrome-extension://`, `Host: localhost` without a port, and portless loopback
  origins). The SDK check is now disabled and the middleware is the single enforcement
  point. To avoid widening access, `chrome-extension://` is accepted only on
  `/extension` and `/health` (the only routes the extension uses), which also closes
  `/api/v1/*` to other installed extensions. The test-only `testserver` host was removed
  from the production allow-list; tests now address `127.0.0.1:8765` (Starlette's
  TestClient hard-codes `ws://testserver` for WebSockets, so tests pass a full URL).
- `SPEC.md` now states the served MCP revisions (2.2.0: 2024-11-05 through 2025-11-25 via
  `initialize`, plus stateless 2026-07-28), tied to the SDK floor. The recording demo
  example moved to `streamable_http_client` and `is_error`/`structured_content`.
- Verified: 181 Python, 8 SDK, 13 scripts tests; ruff; static and release validation;
  byte-identical release builds; all seven isolated Chromium E2E tests (2.7 minutes).
  Not run: a branded-Chrome smoke, which belongs to the next release's smoke.
- Residual risk: `DirectDispatcher` still reads the SDK's private `_tool_manager`
  (`list_tools()`, `tool.parameters`, `tool.fn_metadata.arg_model`). It works on 2.2.0
  but is unsupported API; the Direct API tests fail first if it moves.

### Ruff 0.16

- Moved the dev toolchain from `ruff<0.16` to `ruff>=0.16,<0.17` (0.16.8). The repository
  had no rule selection, so 0.16's larger default rule set produced 38 diagnostics.
- 29 were mechanical and fixed earlier the same day (I001, UP035, UP037, RUF022, SIM117,
  RUF059), after adding `[tool.ruff] src` so the src-layout packages are first-party.
- BLE001: the four `except Exception` catches in the Direct API handlers stay, with an
  inline `noqa` naming the reason; they are the boundary that guarantees the
  `{ok:false, error}` envelope and a 500 `internal_error` required by
  `docs/concepts/api.md`. The SDK heartbeat's `except BaseException` also stays with a
  `noqa`, keeping the current behavior of re-raising any failure as
  `SessionExpiredError(code="session_heartbeat_failed")`.
- TRY004 is disabled repository-wide, with the reason in `pyproject.toml`: the Direct API
  maps `ValueError` to 400 `invalid_argument` and everything else to 500, so following
  the rule on bad input would silently turn client errors into server errors.

### Playwright 1.63.0 and bounded frame captures

- Upgraded `@playwright/test` from 1.61.1 to 1.63.0 (bundled Chromium 153.0.8010.12).
  All seven isolated E2E tests pass (2.9 minutes), along with 57 extension tests, lint,
  audit (0 vulnerabilities), and the release reproducibility check.
- The one remaining failure under 1.63.0 was not in the profile restart, as the task had
  assumed. The test hung about 100 seconds earlier, in the test-only navigation
  lifecycle probe: a `Page.captureScreenshot` in flight across a cross-document commit
  was never answered until the target closed (156 s later), and it held the debugger
  session's exclusive slot, so sampling and `session.close()` waited forever.
  `--disable-features=RenderDocument` made it pass (2/2) and its absence made it hang
  (3/3), so Chromium 153's RenderDocument is the trigger. With the probe skipped, the
  restart phase passed on 1.63.0, with profile A reconnecting about 110 ms after relaunch
  under the same `browserId`.
- This is also a production risk: the recorder captures a frame every 100 ms through the
  same path while `browser_navigate`, back, and forward switch documents. Fixed in the
  extension rather than the test: `tryCapture` and operation-frame capture are bounded
  to 2 seconds and a timed-out capture is dropped. The probe now keeps sampling after
  each navigation until a capture succeeds (10 s limit) and reports a `timeouts` count;
  no assertion or test timeout was relaxed. Two unit tests cover the dropped capture
  and genuine capture errors. The 2-second bound is a default, not a measured optimum.

### Gate for the SDK's server requirement

- `scripts/validate_static.py` checked only that the server and SDK versions are equal.
  It now also requires the SDK's `chrome-bridge-mcp` requirement (currently `>=0.4,<0.5`)
  to admit the server version being released. Without it, a minor bump that forgot the
  bound would pass every gate, because the workspace always resolves the local server,
  and the published SDK would then resolve an older server or fail to install. v0.4.1
  avoided this only because it was a patch release.
- The check parses the requirement with `packaging`, now declared in the `dev` group
  instead of being relied on transitively. Four unit tests in
  `scripts/tests/test_validate_static.py` cover the passing case, a forgotten minor bump,
  a stale lower bound, and a missing requirement.
- The minor-bump step is written into `docs/runbooks/release.md` and the lockstep entry
  in `AGENTS.md`. Not user-visible, so no component changelog entry.

### Dependabot advisory remediation

- Bumped the development-scope transitive `hono` lockfile entry in
  `apps/extension/package-lock.json` from 4.13.1 to 4.13.8, closing the two open
  Dependabot advisories (both `< 4.13.5`, moderate). `hono` arrives through
  `@modelcontextprotocol/sdk` and `@hono/node-server`, which require `^4.11.4` and
  `^4`, so no declared version in `package.json` changed and no override was needed.
- `fast-uri` and `qs`, which `npm audit` had also flagged, were already resolved by the
  v0.4.1 dependency work; only `hono` remained. `npm audit` now reports zero
  vulnerabilities.
- The extension ZIP does not ship `hono`, so this is not a user-visible change and no
  component changelog entry was added. Verified with a clean `npm ci`, the full
  extension suite (55 passed), and `npm run lint`.

## 2026-09-05

### v0.4.1 release of the server and SDK

- The two changes waiting in `Unreleased` were the dev-only advisory patches and the
  removal of the four unfounded dependency upper bounds. Neither touches the public API,
  the protocol, the error contract, or the extension runtime, and the only user-visible
  difference is wider dependency metadata, so this was released as a patch: 0.4.0 ->
  0.4.1 for both `chrome-bridge-mcp` and `chrome-bridge-sdk`. It is the first patch
  release in the project; 0.1 through 0.4 were all minor bumps carrying features.
- A bump was mandatory rather than optional. `main` had already diverged from the
  artifacts on PyPI, so re-publishing 0.4.0 was impossible; PyPI refuses a filename it
  has already accepted, and the metadata differed in any case.
- **The lockstep bound needed no change.** `chrome-bridge-sdk` declares
  `chrome-bridge-mcp>=0.4,<0.5`, which already admits 0.4.1, so a patch bump kept the
  documented bound and its AGENTS.md entry intact. A 0.5.0 bump would have required
  editing the bound itself in the same commit, because `<0.5` would have excluded the
  server version being released beside it and left the published SDK uninstallable.
  `validate_static.py` only checks that the two versions are identical, not that the
  bound contains them, so that trap is not caught by the gate that exists.
- The extension stayed at 0.4.0. Its ZIP rebuilt to the same
  `0bcab42bf9a207a647937f29fea6ea4fd18e5fce6f8cf4ac1af23c2860e85870` digest already
  published on the Store, so no content-free Store update was created.
- All gates passed locally before tagging: 170 root Python tests plus 8 SDK tests, ruff
  check and format over 31 files, compileall, `validate_static.py`, 55 extension tests,
  extension lint, zero-vulnerability npm audit, and isolated Chromium E2E at 7 passed in
  2.7 minutes on the pinned Playwright 1.61.1. `validate_release.py` passed its clean-venv
  install and two-profile E2E, and `check_release_reproducible.py` confirmed two
  independent builds were byte-identical. CI run `33948411892` was green on all four jobs
  before the tag was pushed.
- Release workflow `33948708599` succeeded on all four jobs from tag `v0.4.1` at commit
  `8f13d5a`. **The Chrome Web Store job took the skip path for the first time**, returning
  `{"skipped":true,"reason":"extension-version-already-published","version":"0.4.0"}`
  without any Store mutation. That path had unit coverage but had never run against the
  live API, because every previous tag carried a new extension version.
- Verified after publication by installing `chrome-bridge-sdk==0.4.1` from PyPI into a
  clean 3.12 venv: it resolved `chrome-bridge-mcp==0.4.1` through the lockstep bound and
  both packages imported. The resolution also picked up the relaxed metadata, landing
  uvicorn 0.52.4 and websockets 17.1. GitHub Release `Chrome Bridge v0.4.1` carries all
  five artifacts plus `SHA256SUMS`.
- Noted while checking preconditions: `submit_release` evaluates `validate_safe_status`
  before the already-published check, so a Python-only tag pushed while a Store review is
  still `PENDING_REVIEW` fails that job instead of skipping. It fails closed without
  uploading, so it cannot cause an accidental resubmission, but it would redden a release
  whose PyPI publication had already succeeded, because the Store job runs last. The
  release runbook now states this precondition.

### Removal of unfounded dependency upper bounds

- The published distributions carried a next-major cap on every dependency, but that
  convention was written down nowhere and contradicted the maintenance policy of not
  restricting user environments without evidence. The decision was to remove every bound
  that could not be justified by an observed failure or an upstream compatibility
  statement, and to record the surviving ones.
- Surveyed all six declared runtime bounds. Four were preventive and were removed:
  `jsonschema<5`, `uvicorn<1`, `websockets<18` in `packages/mcp`, and `httpx2<3` in
  `packages/sdk`. **None of the four had ever excluded a released version**: the newest
  releases on PyPI are jsonschema 4.26.0, uvicorn 0.52.4, websockets 17.1, and
  httpx2 2.12.0, all already below their caps. Re-resolving after the removal produced a
  `uv.lock` whose only change was the specifier text; not one package version moved. The
  caps had therefore never protected anything and only narrowed which other packages the
  distributions could be installed beside.
- Two bounds were kept. `mcp[cli]>=1.27,<2` is founded: 2.x has no `mcp.server.fastmcp`,
  and 2.1.0 replaces tool-handler exception text with `Error executing tool <name>`,
  which is the published error contract in `docs/concepts/api.md`. `chrome-bridge-mcp>=0.4,<0.5`
  in the SDK is not a third-party constraint but the lockstep between two distributions
  released together and checked for identical versions by `scripts/validate_static.py`.
  Both now carry the reason as a comment in their `pyproject.toml`, and AGENTS.md gained
  a "依存の version 制約" section holding the policy and the list of surviving bounds.
- `dependency-groups` were left alone and declared out of scope in the same section:
  they are absent from distribution metadata and never reach users. Only `ruff<0.16`
  actually holds a version back there (0.15.22 against 0.16.6 upstream), and it already
  has its own task.
- Verified websockets on a live uvicorn process rather than the Starlette test client,
  which cannot see transport regressions because the package never imports `websockets`
  itself. Eleven checks passed against websockets 17.1: idle health, bridge attach,
  `extensionConnected`, `connectedBrowserCount` at one and two browsers, absence of IDs
  and labels from unauthenticated health, single-connection release, forbidden-origin
  rejection as HTTP 403 with no browser registered, full release on last disconnect, and
  a clean reattach afterwards.
- Passed 178 Python tests, all Python lint/format/compile/static gates, 55 extension
  tests, extension lint, and a zero-vulnerability npm audit. The isolated Chromium E2E
  ran on the pinned Playwright 1.61.1 and passed all seven tests in 2.8 minutes,
  including the multi-profile restart identity that fails on 1.63.0. Two independent release
  builds were byte-identical and the extension ZIP kept its
  `0bcab42bf9a207a647937f29fea6ea4fd18e5fce6f8cf4ac1af23c2860e85870` digest. The four
  Python artifacts changed digests, which is the expected consequence of editing
  dependency metadata; `release/` is gitignored, so there is no committed `SHA256SUMS`
  baseline and the reproducibility gate is `check_release_reproducible.py` comparing two
  fresh builds.
- The relaxed bounds are recorded under `Unreleased` in both changelogs and reach users
  only with the next release; the v0.4.0 artifacts already on PyPI keep the old caps.

### Dependency advisory remediation and upstream survey

- Resolved the four high-severity `fast-uri` advisories by taking 3.1.7 through `ajv`,
  and the two moderate `qs` advisories Dependabot did not raise by taking 6.16.0 through
  `express`. Both are development-only and neither is part of the extension ZIP.
  `npm audit` reports zero vulnerabilities and all six repository alerts are now fixed.
  Dependabot PR #4 proposed only the `fast-uri` half, so it was closed in favour of the
  direct commit that carries both.
- Raised ESLint to 10.10.0 and widened the extension WebSocket transport to
  `websockets>=15,<18`, resolving 17.1. The package never imports `websockets` directly;
  it is uvicorn's WebSocket implementation for `/extension`. Unit tests use Starlette's
  test client and would not have caught a transport regression, so the upgrade was
  checked against a live uvicorn server: bridge attach, `extensionConnected` and
  `connectedBrowserCount` reporting, forbidden-origin rejection, and connection release
  on disconnect all behaved as before. websockets 17.0 requires Python 3.11, which this
  package already does.
- Playwright 1.63.0 bundles Chromium 153 rather than the 151 that failed three E2E tests
  on 2026-08-27. Six of the seven now pass; only the multi-profile restart-identity test
  fails, on its 180-second timeout, after reaching all four recording-metric stages.
  Kept the verified 1.61.1 pin and narrowed the tracked investigation to that one test.
- Ruff 0.16.6 still reports exactly the same 38 diagnostics as 0.16.4, so the `ruff<0.16`
  constraint and the review it waits on are unchanged.
- Surveyed the MCP Python SDK, whose 1.x line is now maintenance-only while the pinned
  bound is `mcp[cli]>=1.27,<2`. `mcp.server.fastmcp` does not exist in 2.x; `MCPServer`
  keeps `tool(name=...)`, and the transport options move from the constructor to
  `streamable_http_app()`. The blocking part is that 2.1.0 replaces tool-handler
  exception text with a generic message, which is the documented tool error contract
  here, so the migration was recorded as its own task rather than folded into this sweep.
- Passed 178 Python tests, all Python lint/format/compile/static gates, 55 extension
  tests, extension lint, and the zero-vulnerability npm audit. The release build
  reproduced every artifact, including the extension ZIP, byte-identically against the
  committed `SHA256SUMS`. The isolated Chromium E2E was exercised only through the
  Playwright 1.63.0 experiment described above, not against the pinned 1.61.1.

## 2026-09-01

### Documentation structure reorganization

- Split `docs/` into `concepts/`, `playbooks/`, and `runbooks/` to match the structure
  used by the other repositories. `architecture.md`, `api.md`,
  `multiple-browser-routing.md`, `browser-dialogs.md`, `video-recording.md`,
  `isolated-chrome-e2e.md`, and `chrome-web-store.md` moved to `concepts/`;
  `development.md`, `operations.md`, and `release.md` moved to `runbooks/`. Added
  `docs/README.md` and one `README.md` per subdirectory as the category definitions and
  file indexes. `docs/assets/` stayed at the `docs/` root.
- Moved the judgment-bearing part of the development guide — page-operation
  implementation order, target-tab validation, snapshot/ref validation, and the
  end-to-end steps for adding a tool — into
  `docs/playbooks/adding-tools-and-page-operations.md`, leaving `runbooks/development.md`
  as setup and the validation command set.
- Replaced `NEXT_TASK.md` with `tasks/`, one file per unfinished task with background,
  steps, status, and handoff: `ruff-0.16-migration.md`, `playwright-upgrade.md`, and
  `chrome-web-store-v0.4.0-rollout.md`. No task content was dropped.
- Rewrote `AGENTS.md` around the same convention: task management rules, the
  documentation-consistency rule, file-level docs routing under the three category
  headings, and a task index that points at `tasks/` files.
- Updated every relative link affected by the moves in `README.md`, `SPEC.md`,
  `PRIVACY.md`, `packages/mcp/README.md`, and the moved documents themselves. Verified
  that all relative Markdown links in tracked files resolve, and passed
  `scripts/validate_static.py`. Earlier `HISTORY.md` entries keep the pre-move paths as
  the record of what was true at that time.

## 2026-08-27

### Initial CodeQL finding remediation

- Reviewed the initial CodeQL data flows rather than suppressing them. The reflected-XSS
  finding reached the E2E fixture response through `request.url`, but the fixture had
  already restricted the value to `/a` or `/b` and listened only on an ephemeral
  loopback port. Rewrote the route selection as constant assignments in an exhaustive
  switch so untrusted request text no longer reaches the HTML response.
- The vendored Playwright 1.51.1 backtick branch replaced a backtick with itself. The
  upstream 1.51.1 source has the same defect, while the installed Playwright 1.61.1 code
  escapes it. Backported that one-character correction and added a regression test for
  backtick-quoted strings. No alert dismissal or CodeQL exclusion was used.
- Passed extension lint, all 55 extension tests, and the zero-vulnerability npm audit.
  All seven isolated Chromium E2E tests passed from both the source tree and clean
  release artifacts; clean wheel installation and two byte-identical release builds
  also passed.

### Security scanning and pytest advisory remediation

- Enabled Dependabot vulnerability alerts, automated security fixes, and CodeQL default
  setup. The initial CodeQL scan succeeded; its two findings remain tracked in
  `NEXT_TASK.md` for source-context review.
- Dependabot identified GHSA-6w46-j5rx-g56g in pytest 8.4.2. Raised the root, MCP, and
  SDK development constraints to `pytest>=9.0.3,<10` and refreshed the lockfile to
  pytest 9.1.1, clearing the vulnerable dependency range.
- Passed 178 Python tests and all lint, format, compile, and static validation gates with
  pytest 9.1.1. Extension lint, all 54 extension tests, and the zero-vulnerability npm
  audit passed. All seven isolated Chromium E2E tests passed from both the source tree
  and clean release artifacts; clean wheel installation and two byte-identical release
  builds also passed.

### Dependency and CI maintenance

- Refreshed 21 compatible Python lockfile dependencies and added the new
  `httpx2-jsfetch` transitive package. Updated the extension's build and lint tooling to
  esbuild 0.28.2 and ESLint 10.9.1; `npm audit` remained at zero vulnerabilities.
- Updated setup-python to 7.0.0, setup-node to 7.0.0, setup-uv to 10.0.1, and the PyPI
  publish action to 1.14.2 using immutable commit SHAs. Added a manual CI dispatch entry
  so the complete matrix can be rerun when a push event does not create an Actions run.
- Ruff 0.16.4 introduced 38 new diagnostics that include non-mechanical exception and
  error-type decisions, so the development dependency is temporarily constrained to
  `ruff<0.16` and the migration is tracked in `NEXT_TASK.md`.
- Playwright 1.62.1 with Chromium 151 failed three isolated E2E tests involving extension
  connection startup and debugger reattachment. Restored the verified 1.61.1 pin and
  recorded the upgrade investigation in `NEXT_TASK.md`.
- Passed 178 Python tests, all Python lint/format/static/compile gates, 54 extension tests,
  extension lint, and the zero-vulnerability npm audit. All seven isolated Chromium E2E
  tests passed both from the source tree and the release artifact; clean wheel install
  and two byte-identical release builds also passed.

## 2026-08-10

### Dependabot advisory remediation

- Updated the extension's E2E-only `@modelcontextprotocol/sdk` development dependency
  from 1.29.0 to 1.30.0 after the upstream SDK allowed `@hono/node-server>=2.0.5`.
- Refreshed the compatible transitive lockfile entries for `@hono/node-server`, `hono`,
  `brace-expansion`, `fast-uri`, and `ip-address`. `npm audit` now reports zero
  vulnerabilities, closing the previously documented upstream wait without a forced
  major override. A clean `npm ci`, all 54 extension tests, extension lint, and static
  validation passed.

## 2026-07-25

### v0.4.0 release preparation

- Bumped the extension, MCP server, Python SDK, and workspace to 0.4.0; advanced the
  SDK's managed-server dependency and runtime compatibility check to the 0.4 series.
- Added an explicit extension 0.4.0 compatibility gate for dialog responses while
  retaining the existing extension 0.3.0 gate for wait/download operations. Finalized
  all three component changelogs and aligned release and Store reviewer documentation.
- Full local validation passed 170 Python tests, 54 extension unit/DOM tests, lint,
  formatting, static validation, and seven artifact-based isolated Chromium E2E tests.
  Clean wheel installation passed, and two independent builds produced byte-identical
  artifacts. The extension ZIP SHA-256 is
  `0bcab42bf9a207a647937f29fea6ea4fd18e5fce6f8cf4ac1af23c2860e85870`.
- The exact 0.3.0 Store copy baseline could not be enabled through the available Chrome
  control surface because Chrome internal extension-manager tabs are intentionally not
  claimable. No profile configuration was read or modified through an alternate path;
  retain Store-only 0.4.0 branded validation after review.

### v0.4.0 publication

- Pushed annotated tag `v0.4.0` at release commit `9d5c7d3` only after main CI run
  `30121226932` passed Python 3.11/3.12, extension, isolated Chromium, artifact E2E,
  clean-install, and reproducibility jobs.
- Release workflow `30121554355` passed every job. It published the non-draft GitHub
  Release with all five artifacts and `SHA256SUMS`, then published
  `chrome-bridge-mcp==0.4.0` and `chrome-bridge-sdk==0.4.0` to PyPI through trusted
  publishing.
- The same verified extension ZIP was uploaded through the keyless Chrome Web Store API
  v2 path. The API reported `uploadState=SUCCEEDED`, version 0.4.0,
  `submissionState=PENDING_REVIEW`, `publishType=DEFAULT_PUBLISH`, and 100% deployment.
  Store approval/publication and Store-copy branded validation remain external follow-up.

### Initial target bootstrap for agent workflows

- Changed tab open to target its newly created tab only when the browser has no target;
  later opens preserve the existing shared target.
- Changed navigation with no target to create an inactive `about:blank` target before
  using the normal navigation and optional-recording pipeline, without foregrounding the
  user's Chrome UI.
- Added isolated two-profile coverage for conditional open targeting, non-retargeting,
  and recorded navigation from an empty target state, and aligned public API, architecture,
  development, Store-review, and component changelog documentation.

### Component changelog policy and initial histories

- Defined component changelog ownership and release procedure in the release guide.
  Extension, MCP server, and Python SDK changes are recorded separately from the
  detailed engineering and validation history in this file.
- Added user-facing changelogs for all three distributions, backfilled only the versions
  each component actually released, and recorded post-0.3 browser-dialog work under
  `Unreleased` from each component's user perspective.
- Linked the changelogs from the root and package READMEs and exposed the MCP and SDK
  changelog URLs through Python package metadata. The extension changelog remains outside
  the runtime ZIP allowlist.

### Public Store search discoverability recheck

- The public Chrome Web Store search page for `Chrome Bridge` now includes the exact
  item ID and canonical detail link as a search result. The direct listing also returned
  HTTP 200 with `Chrome Bridge`, version 0.3.0, and `Add to Chrome`, closing the
  post-publication indexing wait.
- A narrow read-only check found the exact 0.3.0 Store installation present but disabled
  in Chrome configuration. The two developer-validation connections therefore do not by
  themselves prove that the Store-ID runtime reconnects after Public visibility; retain
  that check until the Store copy is enabled without a duplicate unpacked copy.

### Branded-Chrome recorded-dialog and profile-isolation validation

- A background branded-Chrome fixture opened an alert from a recorded strict-ref click,
  returned the dominant `BrowserDialogSnapshot`, and finalized the retained recording
  only after `browser_dialog_respond(accept)` returned the fresh document snapshot. The
  successful rerun produced a 2,461 ms, 22-frame, 37,183-byte VP9/WebM at 1080×1088,
  preserved the original active tab, and allowed an immediate debugger-backed screenshot.
- The first run exposed missing stable-browser provenance on continuation metadata:
  the PageState had `browserId`, but its nested `recording.browserId` was null. The MCP
  bridge now validates and enriches retained recording and download results returned by
  `page.dialogRespond`. Full MCP/script regression passed 169 tests, and the branded
  rerun returned the expected stable browser ID on both the PageState and recording.
- Both generated validation recordings were checked as WebM files and moved individually
  from Downloads to Trash; the two temporary fixture tabs were closed.
- Two stable 0.3.0 profile connections then passed simultaneous retained-session
  isolation. While profile A held a confirm with an unchanged generation/ref, profile B
  completed a strict-ref click, PNG screenshot, and an independent alert/accept cycle.
  Profile A remained dominant until its own dismiss, profile B retained `Updated B`
  afterward, both original active tabs stayed unchanged, and both temporary tabs closed.

### Reload-safe agent UI title ownership

- Added a versioned DOM ownership marker containing the logical page title, the exact
  decorated title, and a random runtime owner token. A newly injected content runtime
  recovers the logical title only when the marker matches the current document title;
  stale markers and page-owned titles beginning with `◉` or `●` remain page data.
- Added a document-level runtime owner token in addition to the existing isolated-world
  singleton. After extension Reload, the newest context atomically claims ownership;
  older message listeners ignore commands and older title observers disconnect instead
  of reapplying their state.
- DOM tests passed repeated reinjection, target/operating transitions, dynamic page title
  changes, `off` cleanup, page-owned glyphs, and stale ownership rejection. In branded
  Chrome, two consecutive extensions-page Reloads retained exactly one `◉` in the tab
  title while both returned snapshots kept the undecorated `Chrome Bridge E2E` title.
- Full regression passed 54 extension tests, lint/static validation, and all seven
  isolated E2E tests including dialog lifecycle, two-profile routing, and recording.

### Browser-dialog continuation and interrupted-session recovery

- Extended transparent dialog promotion to `browser_download_file`. A confirm or other
  native dialog now returns `BrowserDialogSnapshot`; accepting it resumes the original
  bounded download observer and returns the fresh document snapshot with sanitized
  download metadata. The MCP response allowance now covers the original 60-second
  download continuation, and the SDK models the dialog branch and optional completed
  download without adding a second action.
- Defined disconnect ownership explicitly: MCP client loss and complete server restart
  neither answer nor detach the dialog. The extension retains the debugger session and
  accepts the generation-scoped response after reconnect. There is deliberately no
  elapsed lease, because detaching on expiry destroys the only reliable opening event
  and can strand a destructive confirm or `beforeunload` dialog.
- Added a minimal `chrome.storage.local` interruption marker for external debugger
  detach, service-worker replacement, or extension Reload. Ordinary actions then fail
  fast, and `browser_snapshot`
  uses a 500 ms content-runtime probe. It asks for manual response or target close while
  the native dialog is still blocking; after manual response it clears the marker and
  restores the marked target and returns a fresh document snapshot. It never silently
  accepts or dismisses a dialog. Browser startup clears the marker because native
  dialogs cannot survive a complete browser shutdown.
- Isolated production E2E passed MCP-client reconnect, server restart on the same port,
  external detach, orphaned in-memory session, manual-response recovery, and dialog-
  interrupted download continuation. Full regression passed 164 Python tests, 52
  extension tests, and all seven isolated E2E tests in 2.6 minutes.
- An automated isolated `chrome.runtime.reload()` experiment disconnected the server
  but did not produce a replacement service worker even after manual dialog response,
  so it was removed as an unreliable proxy. A branded-Chrome extensions-page Reload
  then established that `chrome.storage.session` is cleared while the native dialog
  survives; the recovery marker was therefore moved to local storage and target
  restoration was added. The corrected run failed safely while the dialog remained,
  then reinjected the invalidated content runtime after manual accept, cleared the
  marker, restored the original target, and returned `Confirm result: true` in a fresh
  snapshot.
- Branded Chrome allowed DevTools to open docked while a chrome-bridge dialog session
  was retained. The original response action still accepted the dialog. With DevTools
  already open, chrome-bridge also attached, detected a second confirm, dismissed it,
  and returned a fresh snapshot. No debugger replacement or conflict warning occurred.
- Quitting Chrome with a retained confirm and restarting preserved the stable browser
  identity. With tab restoration initially disabled, the extension listed only the new
  ChatGPT tab, no target, and returned the normal target-not-selected error rather than
  a stale interrupted-dialog error. After enabling `Continue where you left off`, a
  second run restored the fixture under a new tab ID without its native dialog. Startup
  again cleared the target and recovery marker; explicitly selecting the restored tab
  produced a normal generation-1 snapshot with unchanged `Ready` page state.
- Repeated extensions-page Reload exposed an agent-UI title ownership issue, which the
  reload-safe runtime ownership work above subsequently resolved.

### Browser dialogs as dominant PageState

- Implemented transparent Page-domain observation before dialog-capable operations.
  An opening `alert`, `confirm`, `prompt`, or `beforeunload` promotes the exact debugger
  session and pending command across calls; no public monitor start/end actions exist.
- Added synthetic `BrowserDialogSnapshot`, generation-scoped `s<generation>d1` refs,
  `page.dialogRespond`, MCP/Direct API `browser_dialog_respond`, and SDK `PageState` /
  `BrowserDialogSnapshot` models. Ordinary page actions fail fast while dialog state is
  dominant, while `browser_snapshot` repeats the stored state without touching the
  blocked content runtime.
- Response validation restricts alert to accept, prompt text to accepted prompts, and
  gives chained dialogs fresh refs. Recorded operations retain the recorder's debugger
  session and return completed recording metadata with the post-response document state.
- Production isolated E2E passed alert, confirm dismiss, prompt text, accepted
  beforeunload navigation, stale refs, blocked actions, chained confirm→prompt, and a
  recorded alert. Full regression passed 162 Python tests, 52 extension tests, and six
  isolated E2E tests including two-profile routing in 2.5 minutes.
- Branded stable Chrome with a user-loaded unpacked build passed alert, confirm dismiss,
  prompt text, chained confirm→prompt, accepted beforeunload navigation, repeated
  dominant snapshots, and blocked ordinary actions. Manual cancellation of a retained
  confirm resumed the pending click, produced `Confirm result: false`, returned a fresh
  document generation, and allowed immediate debugger-backed key input. Closing a target
  with a retained alert cleaned up correctly and a new target was immediately usable;
  all validation tabs were closed.
- Playwright's automated branded-Chrome launch did not load the unpacked extension in
  either headless or headed mode, so the branded run used the ordinary developer-mode
  load path. DevTools/external detach, extension reload/shutdown, and failure recovery
  remain follow-up validation.

## 2026-07-24

### Browser-dialog CDP lifecycle probe

- Added a test-only isolated Chromium probe for `alert`, `confirm`, `prompt`, and
  `beforeunload` without changing the production extension or public protocol.
- Confirmed that a pre-attached, Page-enabled debugger observes opening/closing events,
  can retain a pending trusted-input command across worker calls, and can later accept or
  dismiss it with exact prompt text. A 35-second explicit monitor retained its worker,
  debugger, and listener while the target stayed in the background.
- Confirmed the recovery boundary: detach fails the pending input; reattach succeeds but
  `Page.enable` stalls and does not replay the opening event. A dialog opened while
  detached behaves the same, and an immediately queued handler reports no dialog.
- Both content-script ping and `Accessibility.getFullAXTree` remained pending during the
  dialog and recovered after response. This supports a dominant synthetic dialog-only
  PageState. A continuous internal observer remains technically possible, but public
  monitor start/end actions were rejected in favor of transparent operation ownership;
  between-command dialogs are outside the initial guarantee. Recorded the remaining branded-Chrome matrix in
  `docs/browser-dialogs.md`.

### Public Chrome Web Store publication

- Chrome Web Store approved the visibility-only change for version 0.3.0, and the user
  manually published it as Public. The authoritative dashboard row reports
  `公開済み - 一般公開` for item `ogmocgobegbjbecakclahodnhhfmccad`; no ZIP, version,
  payment setting, or runtime changed.
- An unauthenticated direct-listing fetch returned `Add to Chrome`, the canonical item
  ID, and version 0.3.0. The exact item did not yet appear in a Store web-search check
  immediately afterward, so search discoverability remains an indexing follow-up and
  must not trigger resubmission.
- The local server was not running during the immediate post-publication check, so the
  installed Store copy's connection remains to be reconfirmed. Its 0.3.0 runtime already
  passed the pre-visibility Store background wait/download smoke.
- This completes the one-time manual Public prerequisite for later Chrome Web Store API
  v2 publication. The next changed extension release may use the automated fail-closed
  path; no content-free test upload is needed.

### Chrome Web Store API v2 automation implementation

- Added a standard-library API v2 client for status preflight, exact release-ZIP upload,
  bounded asynchronous-upload polling, and publish submission. It blocks on warnings,
  active review, takedown, rejection/cancellation, response identity mismatch, and
  version regression without retrying ambiguous mutations.
- Extended the tag release workflow to authenticate through GitHub OIDC and Google
  Workload Identity Federation, reuse the checksum-verified release artifact, and submit
  changed extension versions with `DEFAULT_PUBLISH` at 100%. Python-only tags detect an
  already-published extension version and perform no Store mutation.
- Added a daily/manual Store status workflow that fails on policy or submission states
  requiring attention. Repository-side tests cover automatic publication payloads,
  asynchronous upload, existing-version skip, active-review/warning refusal, version
  mismatch, and rejection monitoring.
- Kept the first API upload gated on approval and one manual publication of the pending
  Public visibility; the read-only status check is safe during that review.
- Created dedicated Google Cloud project `chrome-bridge` (project number
  `1091874734794`), enabled the Store, IAM Credentials, and STS APIs, and created
  `chrome-web-store@chrome-bridge.iam.gserviceaccount.com` without a user-managed key.
  The active GitHub OIDC provider admits only `kiarina/chrome-bridge`, and only that
  repository principal set has `roles/iam.workloadIdentityUser` on the service account.
- Created the unprotected `chrome-web-store` GitHub environment and set its provider and
  service-account variables. Registered the service account email in the Chrome Web Store
  publisher account. A local read-only impersonation probe was not used as acceptance
  because newly granted IAM token-creation permission had not propagated; its temporary
  bindings were removed, leaving only the repository-bound WIF principal on the service
  account. The checked-in status workflow is the canonical end-to-end authentication
  probe.
- Committed and pushed the automation as `530149b`, then completed GitHub Actions run
  `30068205181` through the repository-bound WIF path. API v2 reported the canonical item
  as `publishedState=PUBLISHED`, `submittedState=STAGED`, `warned=false`, and
  `takenDown=false`, confirming keyless authentication and the expected pending Public
  transition without mutating the Store item.

### Public visibility review submitted

- Changed the existing Chrome Web Store item's distribution from Unlisted to Public
  while retaining free distribution and all existing regions.
- Submitted the visibility change for review with automatic publication disabled. The
  authoritative item row returned to `審査待ち` for version 0.3.0; no new extension ZIP
  or runtime change was involved.
- The currently published 0.3.0 Unlisted item remains available during review. After
  approval, manually publish the Public visibility once before relying on API v2 for
  later Store submissions.

### v0.3.0 Chrome Web Store publication and validation

- Chrome Web Store approved the staged 0.3.0 update for existing Unlisted item
  `ogmocgobegbjbecakclahodnhhfmccad`, and it was manually published with automatic
  publication still disabled.
- Disabled the fixed unpacked 0.3.0 copy and enabled only the updated Store copy. It
  connected as the single protocol v2 browser with extension version 0.3.0, browser ID
  `44a25852-87a1-4165-9876-b7735888d339`, label `Browser 44a25852`, and the existing
  default loopback endpoint. This was distinct from the unpacked copy's browser ID.
- Ran the branded-Chrome 0.3 smoke against the Store copy. Background selection
  preserved the original active tab; visible/hidden accessible waits, stale-ref
  rejection, immediate and delayed strict-ref downloads including `timeout=60`, the
  0.1-second outcome-unknown contract, and immediate post-timeout debugger reuse all
  passed. The test closed only its temporary fixture tab and deleted exactly its two
  completed CSV downloads with no cleanup remaining.
- The user accepted the already-established fallback guidance and chose not to repeat
  the old-ZIP fallback exercise after this update. P1.12 is otherwise complete.

### Colocated Python workspace packages

- Moved the `chrome-bridge-mcp` subproject from `apps/server` to `packages/mcp`, placing
  both published Python distributions under one workspace package boundary while keeping
  the Chrome extension under `apps`.
- Updated uv workspace metadata, extension schema imports and E2E startup paths, CI and
  release workflows, validation scripts, generated protocol output, and canonical docs.
  Public distribution, import, and CLI names remain unchanged.
- Passed 147 MCP tests, 7 SDK tests, 52 extension tests, two-profile isolated Chromium
  E2E, lint/format/static validation, release artifact builds, and clean-install artifact
  validation from the new layout.

### v0.3.0 staged Chrome Web Store submission

- Uploaded the verified GitHub Release ZIP with SHA-256
  `32d79d0d93be55ac5dbb9c50fbcc79e7e5f680347304486e7ecd0ee8da2b0d04` to existing
  Unlisted Store item `ogmocgobegbjbecakclahodnhhfmccad` as version 0.3.0.
- Added the new `alarms` justification: it wakes the Manifest V3 worker only for bounded,
  backoff-based reachability checks of the user-configured server and neither collects
  browsing data nor initiates page operations.
- Disabled automatic publication in the review confirmation and submitted the update.
  The submission UI displayed a transient error toast after returning to the item list,
  but the authoritative row showed version 0.3.0 and `審査待ち`; no retry was performed.

### v0.3.0 GitHub and PyPI publication

- Pushed final commit `b28be3f` to `main`, created annotated tag `v0.3.0` at that exact
  commit, and completed release workflow run `30018897326`. Static validation,
  clean-installed artifact E2E, reproducibility, generated-file checks, GitHub Release
  creation, and trusted publishing of both Python distributions all passed.
- Downloaded the six public GitHub Release assets and verified all five build artifacts
  against `SHA256SUMS`. The extension ZIP SHA-256 is
  `32d79d0d93be55ac5dbb9c50fbcc79e7e5f680347304486e7ecd0ee8da2b0d04`.
- Confirmed the four PyPI wheel/sdist SHA-256 values exactly match the GitHub assets. A
  no-cache public-index install of `chrome-bridge-sdk==0.3.0` installed and imported SDK
  0.3.0, its `chrome-bridge-mcp==0.3.0` dependency, and the new immutable download result
  types. The Chrome Web Store 0.3.0 staged update remains the next task.

## 2026-07-23

### Branded-Chrome 0.3 wait/download release smoke

- Added a self-contained branded-Chrome SDK smoke with a random loopback fixture and one
  inactive temporary tab. It validates visible/hidden accessible waits, stale-ref
  rejection, immediate strict-ref download, delayed download with `timeout=60`, the
  minimal public download fields, a 0.1-second outcome-unknown timeout, and immediate
  debugger reuse while preserving the original active tab.
- Ran the smoke against the fixed unpacked 0.3.0 artifact and browser ID
  `8397f14f-ea11-4e15-b79b-10091d5c027b`. Both UUID-named CSV downloads completed and
  were deleted exactly; no cleanup remained, and the intentionally stalled request
  created no reported successful download.

### Quiet optional-server reconnect

- Changed normal local-server downtime from `error` to `disconnected`. The extension now
  probes the configured origin's `/health` endpoint before creating a WebSocket, retains
  the existing exponential backoff, and uses `chrome.alarms` so a suspended Manifest V3
  worker still retries after the server is started later.
- Added reachability unit coverage and an isolated-Chromium offline-start E2E that checks
  for no worker WebSocket error, confirms the reconnect alarm, starts the server on the
  same port, and observes automatic protocol v2 connection without Reload.
- Reloaded the fixed unpacked 0.3.0 artifact in branded Chrome, stopped the server, and
  confirmed `disconnected` plus no new `ERR_CONNECTION_REFUSED` entry after clearing the
  error list and waiting 35 seconds. Starting the server again restored the single 0.3.0
  protocol v2 connection without extension Reload in approximately 16 seconds.

### Fixed unpacked-extension preparation

- Added `scripts/prepare_unpacked_extension.py` and the visible, gitignored repository
  path `unpacked-extension/` for repeatable branded-Chrome artifact testing. Preparation
  verifies the current release ZIP against `SHA256SUMS`, checks the canonical file set
  and manifest version, replaces stale contents, and keeps one path across Reloads so an
  unpacked extension ID and browser-local identity can remain stable between versions.

### Conditional wait and strict-ref download for v0.3.0

- Added `browser_wait_for` across the content runtime, extension protocol, MCP, Direct
  API, and immutable SDK models. It matches normalized top-frame ARIA text literally and
  case-sensitively, supports visible/hidden plus optional recording, invalidates the old
  generation on entry, and returns a fresh snapshot only on success.
- Added `browser_download_file` with one latest strict ref, listener-before-click
  target-scoped `Page.downloadWillBegin`/`Page.downloadProgress`, a single 0.1–60 second
  click-to-completion deadline, sanitized metadata, concurrent post-click snapshotting,
  and explicit no-retry outcome-unknown failures. Normal server commands retain their
  15-second deadline; download requests receive only the requested timeout plus five
  seconds of transport allowance.
- Synchronized server, SDK, workspace, and extension at 0.3.0; retained protocol v2
  identity, expanded protocol v1 to 22 commands and MCP to 23 tools, and gated both new
  commands on the selected extension being 0.3.0 or newer without cross-profile reroute.
- Passed 147 Python tests, 49 extension tests, lint/static validation, source and
  clean-installed-artifact two-profile isolated Chromium E2E, and byte-identical
  five-artifact rebuilds. E2E exercised background visible/hidden wait, recorded wait,
  stale-ref invalidation, immediate/delayed target-CDP downloads, outcome-unknown timeout
  cleanup, profile isolation, and successful operation reuse. Release publication and
  the first real Store update remain the handoff in `NEXT_TASK.md`.

### Node 24-native artifact actions

- Updated every CI and release use of `actions/upload-artifact` from v4 to the pinned
  v7.0.1 commit and `actions/download-artifact` from v4 to the pinned v8.0.1 commit.
  Both actions now declare the Node 24 runtime, removing the release workflow's Node 20
  deprecation warning while preserving the existing artifact names, paths, and failure
  behavior.

## 2026-07-22

### Direct API SDK and shared managed server

- Added Direct API v1 with metadata/tool discovery, structured calls, and exclusive
  session acquire, heartbeat, release, idle TTL, and maximum lifetime.
- Added one server-wide FIFO operation coordinator shared by MCP and Direct API so an SDK
  session preserves target and snapshot/ref state across multiple LLM-driven calls.
- Added the `chrome-bridge-sdk` Python distribution. Its only lifecycle surface is
  `ChromeBridge.session()`; it reuses a compatible server or starts an autonomous managed
  server and never automatically retries an uncertain operation.
- Added managed idle shutdown, server/SDK 0.2 versioning independent of the unchanged
  extension 0.1.0, five-artifact reproducible build support, clean-install validation,
  coordinator/API/SDK tests, two-process managed-server coverage, and an artifact-installed
  SDK probe against two isolated Chromium profiles while preserving existing MCP and
  extension results.
- Registered the pending PyPI trusted publisher for `chrome-bridge-sdk` against repository
  `kiarina/chrome-bridge`, workflow `release-pypi.yml`, and GitHub environment `pypi`,
  matching the release workflow that publishes both Python distributions.
- Polished the unreleased SDK with immutable typed operation results, Pythonic drag
  arguments and type defaults, sync/async session status callbacks, structured exception
  attributes, and correct same-task nested-session detection while preserving raw JSON
  `call()` for LLM integrations.
- Opened draft PR #2 and completed its Linux CI on Python 3.11/3.12. Extension tests and
  high-severity audit, source and clean-installed artifact Chromium E2E, and reproducible
  five-artifact builds all passed. Updated transitive `fast-uri` from 3.1.3 to 3.1.4 after
  a newly reported high-severity advisory; the remaining upstream `@hono/node-server`
  advisory is moderate and has no non-breaking v1 fix.
- Added and passed a repeatable SDK smoke against the published Chrome Web Store extension
  in normal branded Chrome. It preserved the active tab while selecting a dedicated
  background fixture, then verified typed tab discovery, snapshot, strict-ref click, and
  a 1632×1009 PNG screenshot without closing any pre-existing tab.
- During the final PR review, fixed a cancellation race after a queued session had been
  granted but before its waiting task resumed. The coordinator now releases only the
  lease granted to that cancelled waiter, avoiding a two-minute orphaned lock while also
  preventing cancellation from releasing an unrelated single request.
- Merged PR #2 after the cancellation regression and every PR gate passed, then confirmed
  the merge commit on `main` with Python 3.11/3.12, extension audit/tests, isolated Chrome
  source and artifact E2E, and reproducible release builds all green.
- Tagged handoff commit `70f2837` as `v0.2.0`. The release workflow rebuilt and validated
  all five artifacts, passed clean-install isolated Chrome E2E and reproducibility, then
  published the GitHub Release plus `chrome-bridge-mcp` and `chrome-bridge-sdk` 0.2.0 to
  PyPI through trusted publishing.
- Downloaded the public release assets and verified every entry against `SHA256SUMS`.
  The four PyPI wheel/sdist SHA-256 values matched the corresponding GitHub assets, and a
  no-cache public-index install of `chrome-bridge-sdk==0.2.0` installed/imported both SDK
  and server 0.2.0 with the server CLI available.

## 2026-07-21

### Chrome Web Store v0.1 publication and rollback validation

- Chrome Web Store approved item `ogmocgobegbjbecakclahodnhhfmccad`, version `0.1.0`.
  The dashboard staged it for manual publication through 2026-08-19, and it was manually
  published as Unlisted on 2026-07-21. The direct listing became available immediately.
- Disabled and removed the prior unpacked development copy before installing the Store
  copy. The Store extension ID, packaged version, permission display, Options endpoint,
  generated browser identity, and enabled/pinned state matched the submitted release.
- Started the v0.1.0 server and observed ten consecutive healthy checks with exactly one
  protocol v2 extension connection. Controlled inactive fixture tabs passed selection,
  snapshot, strict-ref click, and cleanup. One initial aggregate run observed an active
  tab change; two immediate operation-boundary reruns preserved the original active tab
  throughout and did not reproduce it.
- Verified the emergency fallback by disabling the Store copy, loading the submitted ZIP
  from a fixed directory outside the repository, and repeating the inactive
  snapshot/click smoke successfully. The fallback was left installed but disabled.
- Re-enabled the Store copy only after disabling the fallback. The Store browser ID,
  label, WebSocket endpoint, protocol version, and extension version survived the
  disable/re-enable cycle, and the server returned to exactly one healthy connection.
  Identity preservation across an actual Store version update remains for the first real
  update rather than an artificial content-free release.

## 2026-07-18

### Protocol and tool-count documentation consistency

- Corrected the normative specification to state that the current extension sends a
  protocol v2 identity hello while the server retains one protocol v1 legacy slot, and
  identified the separate canonical v2 hello schema.
- Updated the contributor and multiple-browser-routing guides for the current 21-tool
  MCP surface while preserving the historical fact that multi-browser routing was first
  added to the then-existing 18 routed tools.

### GitHub and PyPI publication setup

- Created the public `kiarina/chrome-bridge` GitHub repository and established its owner as the tag and release authority.
- Configured the `pypi` GitHub environment to match the pending PyPI trusted publisher for project `chrome-bridge-mcp` and workflow `release-pypi.yml`.
- Added a tag-triggered release workflow that rebuilds the artifacts, performs clean-install artifact E2E and reproducibility checks, verifies checksums, publishes a GitHub Release, and sends only the wheel and sdist to PyPI through OIDC trusted publishing.
- Registered the Chrome Web Store publisher account and declared it Non-Trader for the current personal, non-commercial open-source distribution, with an explicit handoff to reclassify and verify it if the activity later becomes related to a trade, business, craft, or profession.
- Rebuilt the v0.1.0 release artifacts immediately before the first Store upload. Clean-wheel install, artifact-based two-profile Chromium E2E, and two independent byte-identical builds passed; the extension ZIP SHA-256 is `029fc7284a29d1b22aaa0f4c4410043b55f891a2ca3c8c3583450a00e8139301`.
- Uploaded that verified extension ZIP as the initial draft Store item, then prepared the required 1280×800 screenshot and 440×280 small promotional image from controlled fixture data and the packaged icon. No review submission was made.
- Added the Chrome Web Store Limited Use affirmation to the public privacy policy so the dashboard certification, Store disclosure, and published policy state the same handling boundary.
- The first `v0.1.0` workflow execution stopped before creating a GitHub Release or
  publishing to PyPI because an artifact E2E assertion required one Chromium-specific
  recording failure message. Relaxed the assertion to verify the public error contract
  (a non-empty `Recording also failed` detail) while retaining the no-download check.
  Removed environment-dependent dropped-frame ceilings from the same E2E because the
  recording contract explicitly prioritizes input and does not fix a frame-rate ceiling;
  duration, minimum frames, dimensions, encoding, and downloaded bytes remain verified.
  Replaced fixed delays in recorded-navigation interruption cases with an explicit
  loading-state/pending-URL barrier so the tests distinguish pre-entry cancellation from
  the intended post-entry unknown-outcome contract without relying on runner speed. The
  general recording assertion now requires a positive frame count rather than treating
  an approximate frame-rate target as a release contract; duration, dimensions, WebM
  bytes, and operation-specific final states remain enforced. Removed the historical
  24-frame drag benchmark for the same reason; bounded explicit drag milestones remain
  covered by focused tests instead of runner-dependent total-frame output. Increased
  only the complete artifact-E2E suite timeout from 120 to 180 seconds so slower hosts
  can finish the many sequential recording scenarios; per-command deadlines are unchanged.
- Repointed the unpublished `v0.1.0` tag to the E2E-fix commit and completed the release
  workflow. GitHub Release and PyPI trusted publishing both succeeded after artifact E2E,
  reproducibility, generated-file, and checksum validation. PyPI published wheel/sdist
  hashes match the local and GitHub Release values; a no-cache public-index install of
  `chrome-bridge-mcp==0.1.0` started successfully and returned `status: ok` from `/health`.
- Completed the initial Chrome Web Store listing, privacy declarations, permission
  justifications, reviewer instructions, Unlisted distribution, publisher contact-email
  verification, and submission for item `ogmocgobegbjbecakclahodnhhfmccad`, version
  `0.1.0`. The dashboard warned that broad host access could lengthen review, as expected,
  and accepted the submission; its status became pending review. Neither the submission
  flow nor the item menu exposed an automatic-publishing or `Defer publish` control, so
  review remains active and the post-approval procedure handles either staged or automatic
  Unlisted publication without cancelling and resubmitting solely to obtain that control.

### Publish the operation-recording showcase

- Re-recorded the deterministic twelve-clip Kiteframe journey after removal of the
  legacy in-page operating badge, then joined it into a 26.5-second 1366×818 WebM and
  H.264 MP4. The current landing, operation, and completion frames contain only
  controlled fixture data and no injected status badge.
- Published the current MP4 to the `@kiarina` YouTube channel as an Unlisted video at
  `https://youtu.be/pwjgqNSmTsI`, with a synthetic-data disclosure, not-made-for-kids
  setting, and a completed copyright check with no issue detected. The first superseded
  Unlisted upload remains available and was not deleted.
- Generated `docs/assets/operation-recording-showcase.png` from the current before,
  operation, and after frames. YouTube rejected the custom-thumbnail upload until the
  channel completes phone verification, so the dedicated poster is used directly in
  the README and YouTube retains an automatically generated thumbnail.
- Added the recording feature and minimal `video_filename` example before the complete
  tool inventory, linking the poster to the showcase. Rechecked Browser MCP and
  mcp-chrome public documentation as of 2026-07-18 and added a narrowly worded
  operation-recording comparison row without claiming exclusivity.
- Python tests (127), Ruff lint/format, static manifest/protocol validation, extension
  lint, and all 44 extension tests passed after the README and formatting updates.

## 2026-07-17

### Unobstructed agent state and recorded-navigation timeout recovery

- Removed the in-page `Agent target` / `Agent operating` badge after showcase work
  showed that a fixed top-right overlay could obscure site controls and recording
  content. Target and operating state remain visible through the `◉ ` / `● ` tab-title
  prefixes and extension popup; the virtual cursor remains the only page overlay. The
  replacement runtime also removes a legacy badge left in an already-open document.
- Added one seven-second deadline across recorded navigate/back/forward navigation,
  load readiness, and post-navigation snapshot capture. On expiry, the extension stops
  the pending tab load best-effort, reports the operation outcome as unknown, finalizes
  or aborts recording, detaches the debugger, and releases the serialized operation
  queue before the server's default 15-second timeout.
- Added an isolated delayed-navigation regression. The timed-out recorded navigation
  returned before the server deadline, and a recording started immediately afterward
  on the same tab without closing it. Two full E2E runs produced 16-frame recovery
  recordings over 1,556–1,575 ms with no drops.
- After reloading the unpacked extension, a branded-Chrome smoke test recorded a normal
  navigation in 1,296 ms and immediately recorded the same tab again in 558 ms. A
  1365×817 screenshot showed the complete controlled signup viewport with no injected
  badge, including the formerly contested top-right area; only the created test tab was
  closed afterward, while both requested WebMs were retained in Downloads for review.

### Kiteframe operation-recording showcase foundation

- Added a self-contained fictional SaaS journey under `examples/recording-demo`: a
  polished long-form LP, vertically scrolling signup form, and deterministic completion
  page. All names, claims, testimonials, and form values are synthetic, and the fixture
  makes no runtime network requests.
- Added a reusable MCP client that opens an inactive controlled tab and records twelve
  ordered clips covering the LP, signup arrival, typing, select controls, PageDown,
  checkbox clicks, and completion. Failed runs close only the tab they created; successful
  runs leave the completed fixture available for review and write actual uniquified
  download names to a temporary manifest.
- Added `ffprobe` validation and `ffmpeg` concatenation with compatible-stream copy or a
  normalized VP9 fallback, plus optional H.264 MP4 generation. Odd 1365×817 source frames
  are reduced by at most one pixel and padded to an encoder-safe 1366×818 canvas without
  stretching or cropping.
- A branded-Chrome run produced and visually reviewed all twelve clips and a 25.6-second
  combined showcase. The virtual cursor, synthetic input, current scrolled viewport,
  intended goal/acknowledgement selections, and final completion screen were present;
  raw and joined media remain ignored from Git.
- Python tests (127), static validation, JavaScript syntax, extension lint, and formatting
  for the new scripts passed. Two early-run observations remain explicitly open in
  `NEXT_TASK.md`: the operating badge can cover a top-right control, and one recorded
  navigation timeout affected the following recording until controlled tabs were closed.

### Fix document-top capture on scrolled pages

- A user report exposed that recording a vertically scrolled page repeatedly jumped to
  the document top and back, while the WebM kept showing top-of-page content instead of
  the viewport containing the virtual cursor.
- Root cause was the shared CDP screenshot request: every frame set
  `captureBeyondViewport: true` with a document-origin `(0, 0)` clip. CDP defines `clip`
  as a specific region and `captureBeyondViewport` as viewport-external capture, so the
  request explicitly selected the document top rather than the current viewport.
- Added one shared current-viewport parameter helper for recording frames, drag
  milestones, screenshot, and the test-only contention probe. It strips any clip and
  forces `captureBeyondViewport: false` while retaining surface capture and format/quality.
- A new isolated regression scrolled to 2800 px, monitored every animation frame and
  scroll event, called normal screenshot, then recorded wait. `min`, `max`, and final
  `scrollY` all remained 2800 with zero events; the PNG center pixel matched the lower
  blue/green fixture rather than the white document top. The WebM contained 16 frames
  over about 1.58 seconds without drops.
- All 44 extension tests and lint passed, and the complete two-profile E2E passed in
  1.2 minutes.
- After extension reload, branded Chrome recorded a click from a controlled page initially
  scrolled to 2800 px. Normal screenshot and all 21 WebM frames showed only the lower
  blue/green viewport; the red document top never appeared. The first frame retained
  `State: before`, the last retained the virtual cursor and `State: after`, and the
  2,371 ms timeline kept both operation margins.
- Click produced one intentional element-centering scroll from 2800 to 2534 px. The page
  observed no oscillation and never approached zero. The original active tab was
  unchanged, immediate screenshot reuse succeeded, and only the controlled tab was
  closed. This completes the branded regression gate.

### Shared Full HD screenshot sizing

- Replaced the screenshot-only 1024×768 constants with the same orientation-aware sizing
  helper used by recording. Landscape/square viewports fit within 1920×1080 and portrait
  viewports within 1080×1920, preserving the full viewport without crop, stretch, or
  upscale; the content canvas still enforces the actual PNG pixel bound for high-DPI
  captures.
- Added E2E PNG signature and IHDR decoding rather than trusting extension metadata. The
  isolated landscape path returned 1920×1080 at 92,259 bytes / 123,012 base64 characters
  in 108 ms, while portrait returned 1080×1920 at 87,221 bytes / 116,296 characters in
  125 ms. The complete two-profile E2E passed in 1.2 minutes.
- All 43 extension tests and lint passed. No public argument, PNG response type,
  permission, runtime file, release allowlist, or retained-data disclosure changed.
- After extension reload, branded Chrome at DPR 2 returned the 1365×817 CSS viewport as
  an exact 1365×817 PNG rather than a 2× physical-pixel image, confirming the canvas
  enforces the no-upscale contract on high-DPI output. A controlled high-entropy page
  produced identical 1,097,472-byte PNGs across five calls in 1,952–2,137 ms, preserved
  the complete frame and bottom-right marker, kept the active tab unchanged, and released
  each debugger session for immediate reuse.
- During three more heavy-page calls, coarse process sampling observed aggregate Chrome
  RSS rise from 1,948,960 to 2,083,760 KiB and server RSS from 110,560 to 114,368 KiB.
  These totals include all existing Chrome processes and are a conservative observation,
  not per-command retained-memory attribution.
- A temporary Chrome-control viewport provided a controlled 1080×1920 portrait tab
  without resizing the user's normal window. chrome-bridge discovered that inactive tab
  and returned three exact 1080×1920 PNGs in 1,329–1,402 ms at about 1.31 MB / 1.74 M
  base64 characters. Visual inspection confirmed the complete frame and bottom-right
  marker, the original active tab remained unchanged, and consecutive calls reused the
  debugger cleanly. The viewport override was reset and the temporary tab was closed.
- Landscape, high-DPI/no-upscale, portrait, full framing, transfer size/duration,
  repeated debugger reuse, and coarse resource observations are now complete. The P2
  recording and shared media-sizing milestone is closed; remaining work is release and
  publication setup.

### Branded upload and navigation timeline acceptance

- Reloaded the unpacked extension and restarted the local server so branded Chrome used
  the current upload/navigation tool signatures. A controlled inactive fixture tab
  recorded upload, navigate, back, and forward without changing the active tab.
- The 1365×817 WebMs produced 23, 12, 11, and 11 frames over 2,570, 1,184, 1,073, and
  1,104 ms. Upload intentionally dropped four scheduled captures while its critical
  input work had priority; all navigation captures completed without drops.
- First/last-frame and full contact-sheet inspection found no black lead-in and confirmed
  `Files: none → README.md`, `/a → /b`, `/b → /a`, and `/a → /b`, including the
  initial-state and final-state margins. The fixture now renders its route so document
  transitions are visually distinguishable.
- The immediate post-recording screenshot succeeded, the original active tab was
  preserved, and the disposable target tab was closed after validation.

### Recorded-navigation lifecycle failure matrix

- Added controlled `/slow-a` and connection-reset `/fail` fixture routes, then injected
  load failure, target change, external debugger detach, and tab close through the actual
  recorded navigation path after first-frame startup and pre-roll.
- `net::ERR_EMPTY_RESPONSE` preserves the navigation error. Depending on whether Chrome
  keeps the error document capturable through finalization, it saves one valid diagnostic
  WebM or reports the secondary capture failure; neither path leaves a partial download.
- Target change during the delayed load returned an unknown outcome plus one valid
  diagnostic WebM, did not reroute, and immediately reused the replacement target.
- External detach let navigation and its destination snapshot complete, returned the
  operation-completed/recording-failed retry warning, created no download, and immediately
  reattached for screenshot.
- Tab close returned an unknown outcome, finalized or discarded only its own diagnostic,
  cleared the dead target, preserved the other profile, and immediately reused the
  original background fixture. The complete two-profile E2E passed in 1.2 minutes.

### First recorded navigation and history operations

- Added optional `video_filename` to navigate, back, and forward across MCP schemas,
  server response validation, extension protocol/handlers, tests, and documentation.
- The operations retain their existing webNavigation commit/history/fragment monitoring
  and post-load snapshot boundary while the common recorded-operation wrapper owns one
  debugger session; navigation itself does not open a second debugger.
- Added a controlled history link to the isolated fixture. Recorded cross-document
  navigate, back, and forward each returned the expected destination snapshot as 13-frame
  recordings over 1,231–1,239 ms with zero dropped captures.
- The original active tab remained unchanged and all later recorded input/upload and
  lifecycle tests continued successfully. All 127 Python and 43 extension tests, static
  validation, and the full 1.0-minute two-profile E2E passed.
- Load failure, target change, tab close, and external detach remain to be injected through
  the actual navigation recording path before branded-Chrome playback acceptance.

### Navigation recording lifecycle measurement

- Added a test-only isolated probe that keeps one command-scoped debugger session open
  while performing same-document `pushState`, cross-document `/a` to `/b`, back, forward,
  and reset navigation on an inactive target.
- Page target ID and top-frame ID remained identical across every transition; same-
  document navigation retained its loader ID, while each cross-document/back/forward
  renderer load produced a new loader ID.
- No debugger detach event occurred. Continuous `Page.captureScreenshot` sampling
  succeeded for every sample with no transient errors: maxima were 38 ms same-document,
  56 ms cross-document, 53 ms back, and 52 ms forward.
- The original active tab remained unchanged, the session closed normally, and the full
  two-profile E2E passed in 56.7 seconds. These measurements support reusing the recorder
  session for navigate/back/forward; load failure and lifecycle injection remain required
  with the actual public recording path.

### Recorded-upload lifecycle cleanup matrix

- Extended isolated E2E to hold file-chooser interception open on a strict non-chooser
  button, then inject target change, tab close, and external debugger detach after the
  first frame and pre-roll.
- Target change produced an unknown outcome plus one valid diagnostic WebM, did not
  reroute the upload, and immediately reused the replacement target for screenshot.
- Tab close produced the unknown-outcome contract, cleared the dead target, finalized or
  discarded only the command's diagnostic, preserved the other profile, and immediately
  attached on a newly selected tab.
- External detach failed immediately on the next CDP cleanup call, reported both the
  primary debugger loss and secondary recording failure, created no partial download,
  and immediately reattached for screenshot.
- Chrome's detach cleared interception automatically; all extension-owned chooser
  listeners, change barriers, Runtime objects, and best-effort interception disable paths
  completed. Lint and the full two-profile E2E passed in 56.6 seconds.

### First recorded file uploads

- Added optional `video_filename` to `browser_upload_file` / `page.uploadFile` across the
  MCP schema, server validation, protocol, extension, tests, and API documentation.
- Recorded upload borrows the command-scoped debugger session for file-chooser
  interception instead of attaching twice. Cursor preparation runs before the critical
  interval, and one bounded click milestone frame is captured through the owned session.
- The existing chooser listener, change barrier, interception disable, Runtime object
  release, and debugger cleanup remain in their original `finally` paths.
- Isolated two-profile E2E recorded a successful upload as 22 frames over 2,372 ms with
  three skipped scheduled captures, then verified a single-file rejection saved one valid
  diagnostic WebM and left subsequent upload/screenshot operations working.
- All 124 Python and 43 extension tests passed; the complete E2E passed in 52.8 seconds.
  Upload-specific target-change, tab-close, and external-detach injection remain next.

### Recorded-operation tab-close outcome contract

- Added an isolated E2E case that closes the target after a recorded wait's first frame
  and pre-roll, while the operation is running.
- The first run exposed that lifecycle loss was reported as an ordinary target-change
  failure even though a general operation could already have side effects.
- Added an explicit internal unknown-outcome marker. A target change before operation
  entry remains a known not-run failure; target replacement or tab loss after entry now
  returns `Operation outcome unknown`, reports whether the diagnostic WebM was saved or
  recording also failed, and requires page-state inspection before retry.
- The tab-close E2E saved one valid diagnostic WebM, cleared the closed target, preserved
  the other Chrome profile, and immediately reused a newly selected tab for screenshot.
  All 43 extension tests, lint, and the 50.5-second two-profile E2E passed.

### Recorded-action target-change isolation

- Added an isolated E2E case that starts a recorded `Escape` key operation and switches
  only that Chrome profile's target during the 500 ms pre-roll.
- The operation failed before dispatching the key, retained `Key: Enter` on the original
  tab, did not reroute input to the replacement target, and saved one valid diagnostic
  WebM under the documented operation-error contract.
- The other Chrome profile retained its own target. An immediate screenshot on the new
  target succeeded, proving command-scoped debugger cleanup, and reselecting the original
  required a fresh snapshot as expected.
- The full isolated two-profile E2E passed in 48.1 seconds. Tab-close interruption remains
  the next lifecycle case.

### Remove the recording black lead-in

- Identified that the offscreen canvas was filled black and its `MediaRecorder` started
  before the first captured Chrome frame was decoded and drawn.
- Deferred creation of the canvas stream and encoder until after the first real target
  frame is drawn. The first encoder-visible canvas state is therefore a page frame while
  the existing initial-state pre-roll remains unchanged.
- All 42 extension tests and static validation passed. The complete isolated two-profile
  E2E also passed in 47.1 seconds, including its operation/standalone recording paths and
  cleanup/failure checks.
- A retained isolated 1365×817 probe decoded its frame at timestamp 0.000 seconds as the
  fixture's initial page state, and its full contact sheet contained no black lead-in.
- After extension reload, branded Chrome recorded a 1365×817 drag as 24 submitted frames
  over 2,766 ms. Its decoded timestamp 0.000 was the initial fixture page, the full
  contact sheet had no black lead-in, and the pre-roll, intermediate cursor positions,
  final state, post-roll, and unchanged active tab all remained visible.

### Correct operation-video temporal semantics

- Manual playback revealed that the initial branded acceptance was inadequate: videos
  contained multiple hashes and correct final state, but the first non-black frame was
  already post-operation and drag showed no intermediate position. The old drag timeline
  jumped from 0 to 783 ms while seven scheduled captures were skipped during input.
- Changed recorder startup to wait for the first submitted frame and added a fixed 500 ms
  operation pre-roll. Recorded cursor preparation now runs outside the critical debugger
  interval so normal scheduled capture can observe its movement.
- Added at most four explicit drag milestone captures through the already-owned debugger
  session. This intentionally adds bounded capture time to drag without reordering input,
  opening another debugger, or weakening cleanup.
- All 123 Python and 42 extension tests passed. Isolated two-profile E2E produced
  21–26 frames over 2,156–2,844 ms, required at least 24 drag frames, and still passed
  mixed-failure, download cleanup, active-tab, immediate screenshot, and reconnect checks.
- After extension reload, branded Chrome produced select/key/drag recordings with
  22/21/25 frames over 2,170/2,371/2,867 ms at 1365×817. Full-frame contact sheets
  visually confirmed the pre-operation state, the final state, and multiple intermediate
  cursor positions during drag; the original active tab remained unchanged.
- The initially observed short black lead-in was addressed in the following encoder-start
  milestone without reducing the captured initial-state interval.

### Recorded hover, type, select, key, and drag actions

- Added optional `video_filename` to hover, type, select, key, and drag across MCP,
  protocol, server validation, and the production extension. Omission preserves each
  original Snapshot or completion string; presence returns `{operation, recording}`.
- Shared one recorded-target wrapper that rechecks target identity after recorder startup.
  Hover, type, key, and drag borrow the recorder's command-scoped debugger session;
  select runs beside capture without claiming critical debugger time.
- Isolated 1920×1080 E2E recorded all five visible fixture outcomes as 16–17 frames,
  about 64–66 KB, and 1,649–2,248 ms timelines. Trusted-input actions skipped 3–7
  capture opportunities while select skipped none, preserving operation priority.
- Each recording validated its completed WebM and removed only that test download. The
  flow then passed upload, screenshot, active-tab preservation, two-profile isolation,
  and extension reconnect checks.
- Branded Chrome recorded the same five actions at 1365×817 as 16–17 frames,
  50,863–53,056 bytes, and 1,665–2,264 ms timelines. Trusted input skipped 3–6 capture
  opportunities while select skipped none; all WebMs had valid EBML headers and 15–16
  distinct frame hashes. Visible outcomes, active-tab preservation, and immediate
  screenshot reuse all passed.

### First recorded trusted-input action: browser_click

- Added optional `video_filename` to `browser_click` and `page.click`. Omission preserves
  the existing Snapshot response and avoids recording setup; presence returns the exact
  post-click Snapshot under `operation` plus completed recording metadata.
- Made click borrow the recorder's command-scoped debugger session, preventing a second
  attach while retaining focus emulation only around trusted input and prioritizing input
  over frame capture.
- Added protocol, MCP schema, filename, response-wrapper, and provenance validation.
  Unsafe filenames are rejected before a command is sent.
- Isolated two-profile E2E recorded an inactive 1920×1080 click as 17 frames and about
  57 KB over 1,829 ms. Two capture opportunities were skipped during input as designed;
  the DOM update, active-tab preservation, download validation, and immediate
  type/drag/upload/screenshot continuation all passed.
- Branded Chrome then recorded an inactive 1365×817 click as 16 frames and 44,451 bytes
  over 1,873 ms, skipping three capture opportunities. The VP9 stream had 15 distinct
  decoded frame hashes, the fixture update appeared in the returned snapshot, the active
  tab remained unchanged, and an immediate screenshot succeeded.

### First operation-scoped recording: browser_wait

- Added optional `video_filename` to `browser_wait`. Omission preserves its exact text
  result and adds no recording work; presence returns `{operation, recording}` with
  stable browser provenance after the WebM download completes.
- Refactored standalone capture into a command-scoped recorder that runs frames alongside
  an operation, shares one debugger session, stops without waiting for the next frame
  interval, and adds a fixed 500 ms post-roll before encoding.
- Implemented the mixed outcome matrix so operation success plus recording failure warns
  against automatic retry, while operation failure always remains primary and reports a
  saved diagnostic recording or secondary recording failure.
- Isolated E2E recorded the ten-second maximum wait plus post-roll as 106 Full HD frames
  and about 110 KB on a 10,550 ms timeline without drops or timeout. External debugger
  detach returned the retry warning, produced no partial download, and allowed immediate
  screenshot reattachment to the same target.

### Production standalone target recording

- Added public `browser_record_video(filename, duration, browser_id)` and
  `page.recordVideo`, with 0.5–10 second bounds, strict `.webm` basename validation, and
  stable multiple-browser provenance.
- Moved offscreen canvas/MediaRecorder encoding and Downloads output into the production
  extension. Each command owns one debugger session and offscreen document, waits for
  completion, revokes its Blob URL, closes the encoder, and removes only its own known
  partial download after failure.
- Return only validated Downloads-relative metadata: requested and actual uniquified
  names, fixed dimensions, elapsed recording time, submitted/dropped frame counts, and
  encoded byte size. Absolute paths and Chrome download IDs remain internal.
- Added production `downloads` and `offscreen` permissions, release allowlist entries,
  privacy/Store disclosures, protocol/MCP schema validation, and filename/result tests.
- Isolated public-tool E2E recorded inactive 1920×1080 for 1.5 seconds as 15 frames and
  about 58 KB, then exercised the 10-second maximum at 1080×1920 as 100 frames and about
  117 KB. Both had no drops, preserved both active tabs, rejected traversal before
  download, remained within the server timeout, and immediately reused the debugger.
- A clean-release run under build/validation load still completed both recordings but
  observed a 654 ms maximum wait behind an already-started Full HD capture. Standalone
  recording serializes other page operations, while future operation-scoped recording
  remains gated on branded/heavy-page latency measurements and capture dropping.

### Video recording result and failure contract

- Fixed the planned recorded-operation success shape as `{operation, recording}` while
  preserving every existing return value and content type when recording is omitted;
  the bounded standalone tool returns recording metadata directly.
- Defined metadata for the requested and actual Downloads-relative uniquified names,
  WebM type, elapsed duration, fixed canvas size, submitted/dropped frames, encoded byte
  size, and stable browser identity when available. Absolute paths and Chrome download
  IDs remain private.
- Fixed the mixed-failure matrix: validate before acting, warn against retry after an
  operation succeeds but saving fails, keep the original operation error primary, and
  report a saved diagnostic recording or cleanup failure only as secondary context.
- Restricted the initial public filename to a validated `.webm` basename below
  `Downloads/chrome-bridge/`; existing files are still protected by Chrome `uniquify`.

### Portrait Full HD and input-contention recording measurements

- Added a portrait 1080×1920 isolated profile and encoded 15 frames into approximately
  57 KB WebM files without drops, matching the landscape Full HD pipeline and preserving
  the profile's original active tab.
- Added a five-sample contention probe per orientation that begins a real Full HD
  `Page.captureScreenshot`, immediately requests `Input.dispatchMouseEvent` on the same
  command-scoped session, and separates capture time, queue delay, and input-command
  duration.
- In the final cold-path run, landscape input queue delay was 18 ms mean and 27 ms
  maximum; portrait was 18 ms mean and 30 ms maximum. The mouse-move command itself took
  at most 7 ms. Two preceding warm runs had at most 32 ms queue delay.
- Kept the probe non-clicking and disabled focus emulation so the measurement isolates
  recording-added serialization delay from the existing 250 ms focus-emulation settle.
  The controlled evidence supports the lease design; branded Chrome and heavier pages
  remain validation boundaries.

### Background target recording technical probe

- Extracted debugger ownership into a command-scoped session used by all existing
  debugger operations. It preserves attach/focus/detach ordering, serializes critical
  work, skips opportunistic capture under contention, observes external detach, and
  never retains an attachment across commands.
- Added a shared orientation-aware Full HD sizing helper with landscape, portrait,
  square, unusual-aspect, small, and invalid-input tests. The public screenshot limit is
  intentionally still 1024×768 until the production media milestone.
- Injected `offscreen`/`downloads` permissions and an internal recorder only into the
  isolated E2E artifact; the production manifest, release artifact, protocol, and MCP
  tools remain unchanged.
- The first cold inactive 1280×720 probe produced 15 frames and a 42,639-byte WebM in
  1,581 ms, with 43 ms mean and 289 ms maximum capture time; a warm repeat measured
  13 ms mean and 31 ms maximum. The final 1920×1080 run produced 15 frames and a
  56,920-byte WebM in 1,570 ms, with 21 ms mean and 63 ms maximum. No frames were skipped.
- Verified each EBML header, deleted only the test download, preserved the active tab,
  immediately reused the debugger for a screenshot, and passed the remaining
  click/type/drag/upload/two-profile/restart E2E flow.

### Target video recording and Full HD media design

- Selected optional `video_filename` on page-action tools plus a bounded standalone
  `browser_record_video` tool, producing silent WebM files below
  `Downloads/chrome-bridge/` without overwriting existing files.
- Chose a command-scoped debugger session explicitly shared by capture and trusted-input
  helpers, not a global or cross-command reference-counted lease. Input has priority and
  recording drops frames under debugger contention.
- Unified the planned screenshot and video size policy: preserve the complete viewport,
  do not crop/stretch/upscale, fit landscape or square content within 1920×1080, and fit
  portrait content within 1080×1920.
- Kept the feature explicitly unimplemented and recorded the staged prototype, lifecycle,
  performance, two-profile isolation, and branded-Chrome validation work in
  `docs/video-recording.md` and `NEXT_TASK.md`.

### Chrome Web Store publication handoff

- Selected Chrome Web Store as the extension distribution channel, with an Unlisted first release and deferred publishing. The Store submission reuses the reproducible release ZIP instead of introducing a separate build.
- Added a Store submission runbook covering developer-account setup, listing copy and image sizes, privacy declarations, permission reasons, reviewer instructions, Store/unpacked migration, review, rollout, rollback, and later API v2 automation.
- Added a public-ready privacy policy describing page data, interactions, screenshots, console messages, upload behavior, local identity/config storage, the user-configured WebSocket endpoint, retention boundaries, and the absence of a developer-operated cloud relay, analytics, advertising, or data sale.

### MIT licensing and Python package naming

- Selected MIT for the original chrome-bridge code and added matching license text to the repository, Python distribution, and extension ZIP. Playwright-derived code remains under Apache-2.0 with its existing third-party notice and full license text.
- Renamed the unpublished Python distribution, import package, and CLI from `chrome-bridge-server` / `chrome_bridge_server` to `chrome-bridge-mcp` / `chrome_bridge_mcp`, while retaining `chrome-bridge` as the repository, product, and MCP client configuration name.
- Extended static and release validation to reject missing or inconsistent MIT license files and stale package/archive names.
- All 98 Python tests, 23 extension tests, lint/static gates, clean-wheel import, and two-profile artifact E2E passed. Two independent builds were byte-identical with SHA-256 prefixes `19b063e3...` for the extension ZIP, `e2a0c3da...` for the wheel, and `d7656637...` for the sdist.

### Branded Chrome upload change-barrier smoke

- Reloaded the unpacked extension in two branded Chrome profiles and connected both simultaneously to the production loopback server.
- Assigned a 5000×5000, 678,796-byte PNG to the hidden multiple file input on an inactive fixture tab. The final direct result completed in 2.252 seconds and contained the basename plus `Processing: pending`; a snapshot after `browser_wait(time=6)` contained `Processing: complete`.
- Increased the fixture's site-specific completion delay from 1.5 to 5 seconds because the former could expire during large-file assignment plus the required one-second DOM-stability wait in branded Chrome. The isolated E2E now waits six seconds before checking completion.
- Disabled file-chooser interception immediately after assigning files, required the change barrier to report that it observed the event, and retained best-effort cleanup for every earlier failure path.
- Profile B remained `Ready` with `Processing: idle` and no uploaded basename. Both profiles retained their original active tabs throughout.
- A ref that opened no chooser returned the expected error, and an immediate screenshot succeeded afterward, confirming debugger/interception cleanup. Closed only the two fixture tabs and removed the temporary image.

## 2026-07-16

### MCP tool API reference

- Added `docs/api.md`, consolidating the arguments and return values of all 20 tools, browser routing, the target/ref lifecycle, major errors, and common workflows into a single user-facing reference aligned with the implementation.
- Added links to the API reference from the README and the AGENTS documentation guide.

### Character icon and pink UI palette

- Created a silhouette icon with a round head, folded ears, and no facial features, using the supplied character sheet as the shape and color reference. Reduced the transparent margin to about half of the initial version and roughly doubled the shape-following white padding so the outline remains visible on any background. Kept 16/32/48/128 px PNGs and an editable master.
- Set the manifest default and `connected` state to bright pink `#f21b86`, and `connecting`, `disconnected`, and `error` to gray `#9aa0a6`. Synchronized `chrome.action.setIcon` and the tooltip with connection-status updates. Consolidated concurrent initial-install `connect()` calls into one Promise.
- Unified the virtual cursor, click ripple, target/operating indicator, and popup/options accents around a derived palette of bright pink `#f21b86`, deep pink `#b80f62`, and dark pink `#72083d`.
- Added static checks for the manifest icon set, PNG dimensions, alpha channels, and the release allowlist. All 23 extension tests, lint, the isolated two-profile Chromium E2E, release archive validation, and byte-for-byte comparison of two independent builds passed.

### Operations and release handoff

- Added `docs/operations.md`, consolidating the support boundary, server environment variables, extension Options, MCP client configuration, start/stop/restart procedures, health interpretation, multi-profile operation, logs, and recovery from common errors into one runbook.
- Added version-bump targets, server stop/start steps, per-profile Reload steps, and rollback criteria for failed smoke tests to the release documentation.
- Updated the isolated E2E documentation's runtime-config explanation to match the current implementation, and linked the runbook from the README, AGENTS, development, and release documentation.

### Documentation scope cleanup

- Consolidated names and feature comparisons for similar tools into the README comparison table, removing product-specific dependencies from the specification, design, history, development instructions, code, and test names.
- Removed the comparison-only research document and rewrote decisions required by the implementation—snapshot, strict refs, target routing, and CDP input—in product-neutral terms.
- Based the README comparison on public setup guides, changelogs, READMEs, and tool references as of 2026-07-16. Features not documented publicly are described as “not mentioned in public documentation,” rather than asserted to be unsupported.

### File input change barrier

- Resolved `Page.fileChooserOpened.backendNodeId` with `DOM.resolveNode` and installed a temporary `change` barrier on the target input before `DOM.setFileInputFiles`. DOM stabilization and snapshot capture now begin only after event dispatch and synchronous handlers complete.
- Separated site-specific asynchronous uploads and thumbnail generation from this contract instead of waiting indefinitely; they are observed in a fresh snapshot after `browser_wait`. The E2E fixture confirmed files/pending in the direct result and processing complete in the subsequent snapshot.

### Strict-ref local file upload

- Added `browser_upload_file(element, ref, paths, browser_id)` and `page.uploadFile`. The server limits input to 1–20 absolute paths to existing regular files and canonicalizes them. Paths are not returned in results.
- Before trusted-clicking the strict ref, the extension intercepts the file chooser and calls `DOM.setFileInputFiles` on the `backendNodeId` returned by `Page.fileChooserOpened`. It does not guess a selector for a hidden input or bring Chrome UI to the foreground.
- Rejects chooser timeouts, missing backend nodes, and multiple files for a single-file chooser before setting any files. Interception and debugger state are cleaned up in `finally` on both success and failure.
- All 98 Python tests and 21 extension DOM/protocol tests passed. In the isolated two-profile Chromium E2E, two temporary files were assigned to a hidden multiple input from a visible button on a background target; the post-operation snapshot contained both basenames, the active tab remained unchanged, and an immediate screenshot succeeded.
- After reloading the unpacked extension, branded Chrome also assigned two images to a hidden multiple input on a background target. Multiple files for a single input and a ref that opened no chooser failed as expected; screenshots immediately after both errors succeeded, interception was cleaned up, and the active tab remained unchanged.
- Using only this project's MCP, created a two-post image thread on X, verified each post's text, image, and thread relationship in the profile, then deleted the reply and root post. The test X tab was also closed; existing tabs and posts were not modified.

### Agent target indicator and virtual cursor refinement

- Kept the target tab separate from Chrome UI's active tab while visualizing it through `◉ `/`● ` title prefixes, Shadow DOM `Agent target`/`Agent operating` indicators, and popup state. Dynamic title changes are tracked and restored when the target is cleared.
- Added a session-persisted tab ID and UUID token to the page-operation queue, marking it operating only from operation start through `finally`. Implemented cleanup that leaves no stale indicator after target changes, tab close, failure, or service-worker restart.
- Replaced the circular cursor with a white-outlined purple arrow and added distance-dependent 100–320 ms movement, reduced-motion behavior, a click ripple, drag pressed state, and 180–500 ms interpolated CDP movement. Click/type/select input begins after the cursor arrives.
- Screenshots hide only the top-right status for two animation frames, include the cursor, and restore the status in `finally`.
- Increased DOM tests to 21, covering the arrow tip, Shadow DOM, movement bounds, reduced motion, dynamic titles, and capture visibility. A single retry-free isolated two-profile Chromium E2E test passed for Target/Operating transitions on an inactive target, click/type/drag/screenshot, cleanup on target change, recovery from errors, profile isolation, and unchanged active tab.
- After reloading the unpacked extension, branded Chrome with two profiles also passed Target/Operating title, click/type/drag/screenshot, cursor-only capture, profile isolation, and unchanged-active-tab checks. Only test tabs were cleaned up.

### Reproducible v0.1 release artifacts

- Made `extension-files.json` the canonical runtime/notice allowlist shared by the E2E harness, static validation, and release ZIP build.
- Generated the extension ZIP with a fixed entry order, 1980-01-01 timestamps, 0644 permissions, and deflate level 9. Included the third-party notice and full Apache-2.0 text for Playwright-derived code; excluded source, tests, `node_modules`, and profile data.
- Release validation detected that Hatch's default sdist file selection included `tests/e2e_server.py`, so `/tests` was explicitly excluded from the sdist target. Validation checks that the wheel contains the console entry point and protocol v1/v2 schemas.
- Installed the wheel into a fresh temporary venv, verified imports outside the source tree and the packaged schemas, then ran retry-free isolated E2E with two profiles using the ZIP extension and installed server; it passed in 7.2 seconds.
- All artifacts from two independent builds were byte-identical, with matching SHA-256 values for the extension ZIP `3a34c1d1...`, wheel `bb440d2c...`, and sdist `cf3c75ac...`. Because source changes alter these values, generated `SHA256SUMS` is canonical at release time.
- Publication was deferred because the project `LICENSE` and Git remote are unset. License selection by the rights holder and release-process decisions remain as the next task.

### Isolated Chrome E2E harness implementation

- Extracted the production default WebSocket URL into `runtime-config.js`; only the test artifact replaces it with a pre-bound random port, ensuring the harness never connects to the default port 8765 while running.
- Implemented a harness in which one Playwright worker owns production `create_app`, a Uvicorn helper with JSON readiness, a loopback fixture, an MCP SDK client, a runtime-allowlist artifact, and two bundled-Chromium persistent contexts.
- Automated checks for empty health, two protocol v2 stable IDs, ambiguous-routing rejection, inactive selection, profile isolation for the same `s1e6` ref, click, stale-ref rejection, preservation of A's ID and B's `Updated B` target across an A restart, ID-specific close, and a final empty registry.
- One retry-free test passed in 6.8 seconds with Chromium 149.0.7827.55 on local macOS. Because the headless restart did not restore A's tab session itself, tab IDs/restoration are not part of the identity contract; routing is checked by explicitly opening and closing a new A tab after reconnection.
- Added a separate `npm run test:e2e`, diagnostics that retain trace/screenshot/log/transcript only on failure, and a ten-minute GitHub Actions job that installs full Chromium after earlier gates pass.

### Isolated Chrome E2E harness design

- Confirmed from official Playwright/Chrome documentation that extensions require a persistent context and that bundled Chromium's `chromium` channel supports unified headless mode. Automated branded-Chrome launch is not the primary path because its sideload flag was removed.
- Launched Playwright 1.61.1's bundled Chromium 149.0.7827.55 headlessly with an ephemeral profile and measured the MV3 service worker, protocol v2, snapshot and strict ref on an inactive target, `chrome.debugger` click, and unchanged active `about:blank`.
- Confirmed that the registry returned to the existing two connections and the temporary profile was deleted after the probe.
- Designed ownership for the random-port production server, fixture, test-only runtime-config artifact, two-profile restart, and reverse-order cleanup.
- Recorded the minimum E2E contract, service-worker suspension/debugger policy, failure-artifact minimization, and the boundary between Ubuntu CI and macOS manual smoke testing.

### Continuous integration gates

- Added GitHub Actions Python/Extension jobs with read-only permissions, per-branch concurrency cancellation, and timeouts.
- On Python 3.11/3.12, run locked sync, 90 tests, Ruff check/format, compileall, and static manifest/protocol validation.
- On Node 20, run locked npm install, ESLint 10.4.0, extension build and 17 Playwright tests, and a high-severity audit.
- A shared script validates manifest-referenced files, matching server/extension versions, Draft 2020-12 protocol v1/v2 schemas, and the 18-command catalog.
- After the extension build, CI checks the Git diff of tracked `dist/protocol.js` and fails on drift from the canonical schema/validator.
- CI-equivalent commands passed in isolated Python 3.11.15 and 3.12.10 environments, each with 90 tests and all static gates. The extension also passed from locked `npm ci` through ESLint, build, 17 tests, an audit with zero vulnerabilities, and no generated-bundle drift.

### Multiple Chrome profile routing implementation

- Added stable UUIDv4 `browserId` and 1–64-character `browserLabel` fields to the protocol v2 hello, generating, normalizing, and saving them in `chrome.storage.local` per extension installation. The label is editable in Options and the local identity is visible in the popup.
- Changed the server to per-ID `BrowserRegistry`/`BrowserConnection` objects, isolating sockets, pending requests, and send locks. Only reconnects with the same v2 ID and the single v1 legacy slot replace an old connection with code 1012; stale detach or protocol errors do not propagate to other IDs.
- Added `browser_instances`, bringing the total to 19 tools, and added optional `browser_id` to the existing 18. It may be omitted only with one connection; zero/multiple/unknown/disconnected IDs are rejected before sending without fallback. Structured v2 tab/snapshot results include `browserId`.
- Added `connectedBrowserCount` to health and made singular `extension` `{}` when multiple browsers are connected. IDs, labels, tab data, and page data are not returned.
- The 90 Python and 17 extension tests covered v1/v2 schemas, identity storage, schemas for all 19 tools, concurrent two-connection routing, same-ID replacement, stale detach, target disconnect, cross-connection response IDs, legacy coexistence, and health redaction.
- Connected two real Chrome profiles simultaneously with stable IDs `7bd4492b-...` and `e0151dd1-...`; verified ambiguous error when omitting the ID, profile-specific tabs, isolation of identical `s1e6` refs, B remaining `Ready` after a click in A, and unchanged active tabs in both profiles.
- Reloading only Profile A restored the same ID while preserving Profile B's target and generation-4 `Updated B` snapshot. Only the reloaded profile's session target was cleared. Closed only the two test tabs, specifying their IDs.

### Multiple Chrome profile routing design

- Fixed the design around a random UUIDv4 stored in `chrome.storage.local` per extension installation, separate from the non-unique user label.
- Because the v1 hello rejects unknown fields, identity was introduced as protocol v2, with a new server accepting one v1 legacy slot for migration.
- Split the singleton into per-ID `BrowserRegistry`/`BrowserConnection` objects, isolating pending requests and send locks per connection.
- Added optional `browser_id` to the existing 18 tools, omissible only for a single connection. Rejected global selection state because it conflicts across stateless MCP clients.
- Recorded a state machine and test matrix that never falls back for unknown/disconnected/ambiguous IDs and replaces only reconnects with the same ID using code 1012.
- Fixed the unauthenticated health boundary: expose only connection presence, count, and—when singular—version; omit IDs, labels, tabs, and page data.

### Extension protocol v1 schema validation

- Made the server package's `protocol_v1.schema.json` the Draft 2020-12 canonical source, defining hello, ping/pong, request, success/error responses, and all 18 command parameter objects with unknown fields forbidden.
- The Python server loads the same package resource with `jsonschema` and validates outgoing requests/pongs and incoming hello/runtime messages. The extension embeds canonical JSON into `dist/protocol.js` with esbuild and validates both directions against the same command catalog.
- Fixed the policy that an invalid command with a valid UUIDv4 ID becomes an extension error response, while malformed JSON, invalid IDs, invalid hello/runtime messages, mixed success/error fields, and unknown response IDs close the WebSocket with code 1002.
- When a protocol error makes the server detach a connection, all pending commands fail and are never implicitly rerouted to another extension.
- The 81 Python and 14 extension tests covered every command, type, missing and extra fields, lifecycle, and response exclusivity.
- After reloading the unpacked extension, connected to the real server with a protocol v1 hello and verified schemas for 18 tools and a `browser_tabs` round trip over the three existing tabs. `extensionConnected: true` remained set after the 20-second heartbeat interval.

### Strict ref drag on background target tabs

- Added `browser_drag` with a `startElement`, `startRef`, `endElement`, `endRef` schema and exposed it as an MCP tool.
- The content runtime strictly resolves start/end Elements from the same latest snapshot, scrolls and hit-tests the start for clickability, and converts the end to viewport coordinates. It moves the virtual cursor from start to end, waits for DOM stabilization, and returns a new snapshot.
- Temporarily attaches to the page `targetId` with focus emulation and sends mouse move/press, five movement steps, and release. It attempts release even if movement fails, then disables focus emulation and detaches in `runWithDebugger`'s `finally`.
- Did not add `Input.dispatchDragEvent`, because ordinary mouse events alone produced `dragstart,dragenter,dragover,drop,dragend` in a real-Chrome HTML5 fixture.
- On background tab `1976814743`, dragged generation-3 source `s3e6` to target `s3e7` and verified generation-4 status `Moved card` and the full event sequence. The old ref became stale, and an immediate 1024×613 PNG capture succeeded.
- Active tab `1976814175` remained unchanged throughout; only the test tab was closed, preserving existing tabs.

### Screenshot and console implementation

- Added `browser_screenshot`, `browser_get_console_logs`, and their protocol/controllers, returning FastMCP PNG image content and one JSON-text entry per line respectively.
- Implemented background-tab `Page.getLayoutMetrics` / `Page.captureScreenshot`, content-side canvas downscaling to at most 1024×768, Runtime console/exception collection, and a 100-entry limit.
- chrome-bridge temporarily attaches to the page `targetId` for both foreground and background tabs and does not enable focus emulation for screenshots. Measurements showed that `clip.scale` alone does not reduce actual PNG pixels on high-DPI displays, so a canvas performs the real-image downscale.
- The Runtime domain is enabled only during a console call, collecting for 100 ms the entries Chrome replays for the current document. Event sources are strictly filtered by page `targetId`; console values, unserializable values, preview/description, and exceptions are stringified.
- Captured the background loopback-fixture target tab `1976814716` twice; both PNGs were 1024×613, 23,515 bytes, and `image/png`. Consecutive success also confirmed debugger detach after each operation.
- Retrieved the target's log/warning/delayed error/exception without including `decoy-secret` from decoy tab `1976814719`. Switching the target to the decoy likewise excluded the former target's logs.
- Active tab `1976814175` remained unchanged throughout; only the two test tabs were closed.

### Navigate, history, and wait implementation

- Added `browser_navigate`, `browser_go_back`, `browser_go_forward`, `browser_wait`, and corresponding protocol/controllers.
- The same URL reloads, a different URL uses `chrome.tabs.update`, and history traversal uses the Chrome tabs API.
- Began monitoring top-frame commits, History API changes, fragments, navigation errors, and tab close before starting navigation; clear the latest snapshot before navigation and return a new one after load completes.
- Navigate permits only HTTP(S). Wait is limited to 0–10 seconds to fit within the server timeout; it also clears the latest snapshot when it begins and returns only a completion message.
- On background loopback-fixture tab `1976814642`, verified generations 20–26 across link-history back/forward, same-URL reload, navigation to `/delayed`, a DOM update after a 1.2-second wait, and stale rejection of the old ref.
- Forward with no history returned `Cannot go forward`. Clicking to `about:blank` produced content-unavailable; going back from background tab `1976814646` restored an HTTP snapshot at generation 28.
- Because `chrome.tabs.update` could replace the current history entry of a directly created tab in this Chrome version, successful back/forward E2E uses history created by a link click.
- Active tab `1976814175` remained unchanged throughout; only each test tab was closed.

### Hover, type, select, and key implementation

- Added `browser_hover`, `browser_type`, `browser_select_option`, `browser_press_key`, and corresponding protocol/controllers.
- Implemented hover mouse movement, typing with optional Enter, selection by `option.value`, `+`-delimited key chords, and post-operation DOM stabilization.
- Hover/type share hit-tested coordinates and the virtual cursor from a strict ref; type accepts only editable Elements, focuses them with a trusted click, then sends CDP `Input.insertText`.
- Select operates directly on the saved `HTMLSelectElement`, validates the existence of every value before changing anything, then fires `input` and `change`.
- Key converts primary navigation/edit keys, modifier chords, and single characters into CDP keyDown/keyUp events.
- On background loopback-fixture tab `1976814579`, verified hover, `alpha` plus Enter, ArrowLeft, multi-select `red`/`blue`, and debugger reattachment across generations 11–16. The old ref was rejected as stale.
- On another background tab, `1976814595`, a generation-26 snapshot confirmed that the `Meta+a` keydown carried `metaKey`.
- Active tab `1976814175` remained unchanged during validation; only the test tab was closed, preserving four existing tabs.

### Strict ref click on background target tabs

- Added `page.click` / `BrowserController.click()` / `browser_click()` as one vertical slice from `element`, `ref` through the post-operation snapshot.
- Strictly resolves the saved Element in the content runtime without re-querying a CSS selector or falling back to a similar Element, and produces hit-tested viewport coordinates plus a virtual cursor.
- Rejects malformed refs, stale generations, target changes, navigation, and detached/covered Elements. After the operation, waits up to three seconds for one second without mutations before returning a new snapshot.
- Measurements showed that `chrome.debugger.attach({tabId}, "1.3")` foregrounds an arbitrary background tab, so the implementation attaches directly to the page `targetId` returned by `chrome.debugger.getTargets()`.
- Enables `Emulation.setFocusEmulationEnabled` only while sending CDP mouse input through a `targetId` attachment, then always disables it and detaches. There is no foreground-and-restore behavior or fallback to `tabId` attachment.
- On background loopback-fixture tab `1976814528`, clicked only the second of two same-named buttons and confirmed generation 3→4 and status `second`. Click navigation returned generation 5 and the `/done` snapshot `Arrived`.
- Active tab `1976814175` remained unchanged during validation. Real Chrome confirmed stale-ref, target-change, and detached-ref rejection, debugger detach, and cleanup of only the test tab.

### Accessibility snapshot foundation

- Vendored the ARIA tree, role/name/state, and YAML processing derived from Playwright v1.51.1 commit `0ad26b38902449d9347536c97a34cc5dedbec729`, including Apache-2.0 source headers and notice.
- Added `[ref=s<generation>e<element-id>]` and link `/url`, retaining strict generation and Element maps.
- Added a non-minified IIFE bundle for Chrome 116 built with esbuild, a package lock, and Playwright fixture tests.
- The test runner uses 1.61.1 to avoid a known advisory in older Playwright, while only the snapshot source remains pinned to 1.51.1.
- Implemented a manifest-declared top-frame content script, on-demand injection for existing pages, and serialized generation issuance.
- Clear the latest snapshot on target selection, target close, and top-frame navigation, and explicitly reject restricted pages.
- Added `page.snapshot` / `BrowserController.snapshot()` / `browser_snapshot()`.
- On inactive loopback-fixture tab `1976814466`, obtained generations 1 and 2; on another target `1976814469`, generation 3; and after reselecting the first target, generation 4. Real Chrome confirmed active tab `1976814175` never changed.
- Confirmed a content-unavailable error on `about:blank` and cleanup of test tabs. Because external `example.com` became a Chrome error page, E2E was switched to a loopback fixture with no external-network dependency.

## 2026-07-15

### Non-focusing target tab

- Separated the page-operation target from Chrome UI's active tab and stored it as `targetTabId` in `chrome.storage.session`.
- Added `tabs.select` / `browser_tab_select`, allowing only the target to change without foregrounding a tab or window.
- Added `targeted` to `browser_tabs`; aligned `browser_tab_activate` to set the target first and then explicitly foreground it.
- Clear the target when its tab closes and never select another tab implicitly.
- Displayed the target tab in the popup independently of the active tab and clear stale stored values.
- Fixed server command routing, response validation, and tool schemas with automated tests.
- Real Chrome confirmed that inactive tab `1976814296` could be targeted while active tab `1976814175` remained active.
- Foregrounding another test tab `1976814297` left the target at `1976814296`; active and target matched only after explicit activation.
- Closing the target left zero tabs with `targeted: true`; only the two test tabs were removed and the two existing tabs remained.

### Initial architecture and v0.1 vertical slice

- Finalized the Streamable HTTP MCP + loopback WebSocket + Manifest V3 extension architecture.
- Implemented `browser_tabs`, `browser_tab_open`, `browser_tab_close`, and `browser_tab_activate`.
- Implemented a shared token, loopback binding, Host/Origin validation, reconnection, and heartbeat.
- Connected a real Streamable HTTP client and a simulated WebSocket extension, confirming a `browser_tabs` round trip.
- Established the SPEC, architecture, development guide, and remaining-task tracking.

### Remove local shared token

- Documented a threat model that trusts local processes running as the same user.
- Removed the shared token because it was not an effective boundary against compromise by a local process and added configuration burden.
- Retained loopback binding and Host/Origin checks to prevent web pages from attacking localhost.

### Real Chrome v0.1 E2E validation

- The user loaded unpacked extension 0.1.0 and reloaded it after token removal.
- After server startup, the extension reconnected automatically and `/health` reported `extensionConnected: true`.
- Ran `browser_tabs` against the three existing tabs in real Chrome.
- Created `https://example.com` as inactive tab `1976814209`, activated it, and closed only that tab.
- All three existing tabs remained at the end; real E2E for `browser_tabs`, open, activate, and close succeeded.
