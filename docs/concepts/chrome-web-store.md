# Chrome Web Store submission

## Status and distribution boundary

Chrome Web Store is the canonical distribution channel for the Chrome extension. PyPI distributes the separate `chrome-bridge-mcp` local server, and GitHub Releases provide source, checksums, and the same verified artifacts.

The initial Store release should be **Unlisted**, with deferred publishing when the dashboard exposes that control. Anyone with the Store URL can install an Unlisted item, but it is not shown in Store search. Public, Unlisted, and Private items all receive policy review. The publisher account is registered and currently declared Non-Trader for the present personal, non-commercial open-source distribution; update and verify that declaration if the publishing activity becomes related to a trade, business, craft, or profession. Do not submit until the public privacy-policy URL, support URL, and reviewer-accessible server package are ready.

### Current publication

- Store item ID: `ogmocgobegbjbecakclahodnhhfmccad`
- Published version: `0.7.0`
- Visibility: Public
- Initial v0.1.0 publication: 2026-07-21
- v0.3.0 update approved and manually published: 2026-07-24
- Public visibility approved and manually published: 2026-07-24
- v0.4.0 update approved and automatically published (`DEFAULT_PUBLISH`): confirmed by the
  status workflow on 2026-09-05 (`publishedState=PUBLISHED`)
- Branded-Chrome check: 2026-09-23, the installed Store copy reports 0.4.0 (see
  "v0.4 update submission")
- v0.4.1 update submitted 2026-09-23 by release workflow `35854954896` (tag `v0.5.0`):
  `PENDING_REVIEW` with `DEFAULT_PUBLISH`, ZIP SHA-256
  `dda6ce2f2e214747388dfce87ec0b1a55813cafba8d0ac8b92ea931ecbea594d`; approved and
  automatically published (status run 2026-09-24); branded-Chrome check 2026-10-15, the
  installed Store copy reports 0.4.1
- v0.5.0 update submitted 2026-10-15 by release workflow `38654165075` (tag `v0.5.1`):
  `PENDING_REVIEW` with `DEFAULT_PUBLISH`, 100%; approved and automatically published the
  same day (status run `38666472480`, `publishedState=PUBLISHED`); branded-Chrome check
  2026-10-15, the installed Store copy reports 0.5.0
- v0.6.0 update submitted 2026-10-15 by release workflow `38746399299` (tag `v0.6.0`):
  `PENDING_REVIEW` with `DEFAULT_PUBLISH`, 100%; approved and automatically published the
  same day (the listing shows 0.6.0, updated 2026-10-15; status run `38835921014` reports
  `publishedState=PUBLISHED` with no pending submission)
- v0.7.0 update submitted 2027-01-01 by release workflow `53062345396` (tag `v0.7.0`):
  `PENDING_REVIEW` with `DEFAULT_PUBLISH`, 100%; approved and automatically published the
  same day (the update service serves 0.7.0; status run `53075411868` reports
  `publishedState=PUBLISHED`). The `debugger`, `storage` and `tabs` justifications below were
  saved in the dashboard before; permissions are unchanged
- Listing: [Chrome Bridge on Chrome Web Store](https://chromewebstore.google.com/detail/chrome-bridge/ogmocgobegbjbecakclahodnhhfmccad)
- Current ZIP SHA-256 (0.7.0, published): `f48bf87ba1f3065ae66b89198e759724810feb7cae4d47b028f67532e1ac2dae`

The dashboard showed the expected warning that broad host permissions can lengthen
review, then accepted the submission. It exposed neither the automatic-publishing
checkbox during submission nor a `Defer publish` action afterward. Approval produced a
ready-to-publish state with a 2026-08-19 deadline, and v0.1.0 was manually published as
Unlisted on 2026-07-21.

The Store installation connected as the only protocol v2 browser with extension version
0.1.0. Two operation-boundary reruns preserved the existing active tab while opening,
selecting, snapshotting, and clicking an inactive controlled fixture. The Store copy was
then disabled, the verified ZIP was loaded from a fixed fallback directory, and the same
inactive snapshot/click smoke passed. After disabling the unpacked fallback and
re-enabling the Store copy, the Store browser ID and endpoint settings were preserved.
The first real Store update retained the same Store item and installed extension ID. The
post-update Store installation connected under browser ID
`44a25852-87a1-4165-9876-b7735888d339` with label `Browser 44a25852` and the default
loopback endpoint. No pre-update browser ID was recorded in the repository, so storage
identity continuity cannot be independently compared from the written record.

### v0.3 update publication and validation

Version 0.3.0 is the first planned Store runtime update. It adds accessible-text
condition waiting and strict-ref downloads observed through the selected target's CDP
Page events. It also adds the non-warning `alarms` permission so a dormant Manifest V3
worker can resume quiet local-server reachability checks without treating normal server
downtime as an extension error. `debugger` already supports target-scoped input and
observation, while `downloads` remains required for explicitly requested WebM recording
output. The verified 0.3.0 ZIP with SHA-256
`32d79d0d93be55ac5dbb9c50fbcc79e7e5f680347304486e7ecd0ee8da2b0d04` was uploaded to
the existing Unlisted item on 2026-07-24. The dashboard required and accepted the new
`alarms` justification, automatic publication was disabled in the confirmation dialog,
and the authoritative item row entered `審査待ち` at version 0.3.0. A transient submission
error toast appeared after that transition, so no duplicate submission was made. Review
later completed successfully and 0.3.0 was manually published on 2026-07-24.

With the fixed unpacked copy disabled, the Store copy connected as the only protocol v2
browser and reported extension version 0.3.0. The branded-Chrome smoke preserved the
original active tab while exercising background visible/hidden waits, stale-ref
rejection, immediate and delayed strict-ref downloads, the 60-second timeout range, an
intentional outcome-unknown timeout, and immediate debugger reuse. It removed its one
temporary tab and exactly two completed CSV downloads with no cleanup remaining. The
user chose not to repeat the old-ZIP fallback exercise after this update; the documented
fallback remains available from the earlier publication validation. Public visibility
was then submitted separately so the stable runtime update and distribution change
remain distinguishable.

### v0.4 update submission

Release workflow `30121554355` uploaded the verified 0.4.0 ZIP with SHA-256
`0bcab42bf9a207a647937f29fea6ea4fd18e5fce6f8cf4ac1af23c2860e85870` through the
keyless Chrome Web Store API v2 path on 2026-07-25. The API reported
`uploadState=SUCCEEDED`, `submissionState=PENDING_REVIEW`, `publishType=DEFAULT_PUBLISH`,
and a 100% deployment target. Approval published it automatically; the daily status
workflow reported `publishedState=PUBLISHED` on 2026-09-05 (run `33936466830`).

On 2026-09-23, branded Chrome 153.0.8010.53 had the Store copy enabled in one profile
with the unpacked copy disabled there. The only connected instance reported extension
0.4.0 over protocol v2, and its stable `browserId` is stored in that Store item's
extension storage. A dedicated inactive loopback tab was created as the target, navigated
twice (title prefix applied once, snapshot title undecorated), raised an `alert` that was
answered in the background, and immediately served a PNG screenshot through the debugger;
the post-alert DOM update was visible. The active tab never changed, only the test tab was
closed, and no tab kept a stale `◉`/`●` prefix, so no pre-marker title remained to
migrate.

### Public visibility publication

On 2026-07-24, changed distribution from Unlisted to Public without changing the free
payment setting, selected regions, package, or version. Submitted the visibility change
for review with automatic publication disabled. After approval, manually published the
staged change; the authoritative item row reports `公開済み - 一般公開` at version 0.3.0.
No new ZIP or runtime change was involved.

An unauthenticated fetch of the direct listing returned `Add to Chrome`, the canonical
item ID, and version 0.3.0 immediately after publication. A later Store web-search check
returned the exact canonical item, completing the discoverability follow-up. The local
server was stopped during the first check, leaving one post-visibility confirmation that
the installed Store copy still connects and reports 0.3.0. The runtime already passed
that Store-copy smoke before the visibility-only change.

Official references:

- [Register a developer account](https://developer.chrome.com/docs/webstore/register)
- [Prepare an extension](https://developer.chrome.com/docs/webstore/prepare)
- [Complete the Store listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing)
- [Configure distribution](https://developer.chrome.com/docs/webstore/cws-dashboard-distribution)
- [Publish and defer publishing](https://developer.chrome.com/docs/webstore/publish)
- [Program policies](https://developer.chrome.com/docs/webstore/program-policies/policies)
- [Review process](https://developer.chrome.com/docs/webstore/review-process)

## Submission artifact

Upload `release/chrome-bridge-extension-<version>.zip`, produced by `scripts/build_release.py`. Do not create a second Store-specific build. The ZIP has `manifest.json` at its root and includes the MIT project license, third-party notice, and Playwright Apache-2.0 license. Source files, tests, `node_modules`, profiles, cookies, and developer artifacts remain excluded.

Before every upload:

```bash
uv run python scripts/build_release.py
uv run python scripts/validate_release.py
uv run python scripts/check_release_reproducible.py
```

Confirm the ZIP checksum against `release/SHA256SUMS`. Chrome Web Store requires each uploaded `manifest.version` to be greater than the previous Store version, so never reuse a submitted version number after changing the package.

## Developer account and public URLs

1. Keep the registered Chrome Web Store publisher account, email, trader declaration, and publisher name current. Trader contact information is verified and displayed publicly; reassess the declaration if the nature of the publishing activity changes.
2. Publish [the privacy policy](../../PRIVACY.md) at a stable public HTTPS URL. The Store dashboard privacy-policy field must use that public URL, not a local or unpublished path.
3. Provide stable public product and support URLs. The support destination must be monitored for review questions, security reports, and user issues.
4. Keep publisher credentials, OAuth tokens, service-account keys, and signing keys outside the repository and release artifacts.

## Store listing draft

Use the manifest name `Chrome Bridge` and keep the summary within the Store's 132-character limit.

Suggested summary:

> Connect Chrome tabs to a local MCP server for explicit, background-safe agent operations.

Suggested detailed description:

> Chrome Bridge connects the Chrome browser you already use to a local Model Context Protocol (MCP) server. An MCP client can list and select tabs, capture accessibility snapshots, and perform explicit page operations without automatically bringing a background target to the foreground.
>
> Main features:
>
> - Operate tabs across Chrome windows and multiple profiles with explicit routing.
> - Select a background target independently from Chrome's active tab.
> - Use generation-scoped accessibility references for click, type, select, drag, and file-upload operations.
> - Return JavaScript dialogs and beforeunload prompts as explicit page states that can be accepted or dismissed by exact reference.
> - Wait for accessible page text to appear or disappear and receive a fresh snapshot.
> - Start a download from an exact accessibility reference and report sanitized completion metadata without exposing its URL or filesystem path.
> - Capture viewport screenshots and current-document console messages.
> - Record explicitly requested operations as silent WebM files saved locally below Downloads/chrome-bridge.
> - Connect to a user-configured WebSocket endpoint; the supported default is the local Chrome Bridge MCP server on `127.0.0.1`.
>
> Chrome Bridge requires the separate `chrome-bridge-mcp` local server and an MCP-compatible client. It does not provide a cloud relay, analytics, or advertising.

Include a prominent disclosure in the listing before the feature list:

> Chrome Bridge can read and interact with HTTP and HTTPS pages when instructed by the user's MCP client. Page information and operation results are sent to the WebSocket endpoint configured by the user, which defaults to the Chrome Bridge server on the same machine. The Chrome Bridge project does not operate a server that receives this data.

Keep listing claims aligned with the current release. Do not claim Store badges, rankings, remote operation, or support for pages and browsers outside [the specification](../../SPEC.md).

## Listing assets

Required assets:

- Store icon: the packaged 128×128 PNG.
- At least one current product screenshot at 1280×800 or 640×400; prefer 1280×800 and provide up to five.
- Small promotional image: 440×280 PNG or JPEG.

The prepared v0.1 assets are:

- `apps/extension/icons/icon-128.png`
- `docs/assets/chrome-web-store-screenshot-1280x800.png`
- `docs/assets/chrome-web-store-small-promo-440x280.png`

The editable source for the small promotional image is
`docs/assets/chrome-web-store-small-promo.svg`. The first screenshot is derived from
the controlled Kiteframe operation-recording showcase and contains only synthetic
fixture data.

The 1400×560 marquee image is optional. Capture screenshots from branded Chrome using only controlled fixture pages and synthetic data. Show the popup connection state, Options identity/routing, a background target indicator, and an MCP operation result without exposing real tabs, account names, URLs, cookies, messages, file paths, or profile data. Use full-bleed images with square corners and keep overlaid text minimal.

## Privacy declarations

The dashboard declarations, listing disclosure, and [privacy policy](../../PRIVACY.md) must describe the same behavior. Declare every current dashboard category that covers:

- browsing activity, URLs, and tab metadata;
- website content and accessibility snapshots;
- user activity, form/input data, and files selected for explicit upload;
- screenshots and console messages;
- the random browser ID, browser label, endpoint, and session state.

State that processing is limited to the extension's single purpose, the supported endpoint is local by default, no developer-operated cloud service receives the data, and no data is sold or used for advertising. Local-only processing still needs disclosure.

Single-purpose text for the Privacy tab:

> Connect user-selected Chrome tabs to the user's MCP client through the Chrome Bridge server so the client can inspect and perform explicit browser operations.

## Permission justifications

| Permission | Required use |
| --- | --- |
| `alarms` | Wake the Manifest V3 service worker for bounded, backoff-based reachability checks while the optional local server is stopped; no browsing data is collected by the alarm. |
| `debugger` | Attach temporarily to the page a command is for (the selected target, or the tab the command names) for trusted mouse/keyboard input, screenshots, current-document console messages, file-chooser assignment, exact-target download completion events, and explicitly requested target recording frames; detach after each operation. |
| `downloads` | Save only an explicitly requested silent WebM recording below `Downloads/chrome-bridge/`, use uniquified names rather than overwrite, and remove only an interrupted partial download created by that command. |
| `offscreen` | Host the extension-packaged canvas and MediaRecorder needed to encode requested target-tab frames; the document is closed after each bounded recording. |
| `scripting` | Inject the packaged content runtime into an already-open supported page when the manifest content script is not yet present. No remote code is downloaded or executed. |
| `storage` | Persist the random browser ID, user label, endpoint, connection status, target state, tabs in use, and snapshot generation state. |
| `tabs` | List, open, close, select, activate, and navigate tabs while keeping the tabs agents work in separate from the foreground tab. |
| `webNavigation` | Detect top-frame navigation and history changes so operations wait correctly and stale element references are invalidated. |
| `http://*/*`, `https://*/*` | Run the packaged content runtime on the HTTP(S) page explicitly targeted by the user or MCP client. Chrome internal, file, data, and JavaScript URLs remain unsupported. |

Broad host access and `debugger` are central to the product but can increase review scrutiny. Keep every permission connected to shipped functionality, and update this table, the Store declarations, and reviewer instructions whenever the manifest changes.

## Reviewer test instructions

No account credentials are required. Before submitting the extension, make `chrome-bridge-mcp` installable from the public PyPI project or provide a stable public GitHub Release wheel.

Suggested dashboard instructions:

1. Install the local server with `uv tool install chrome-bridge-mcp` or the linked release wheel.
2. Run `chrome-bridge-mcp` in a terminal. It binds to `127.0.0.1:8765` only.
3. Install the submitted extension and wait for its toolbar icon to become pink. Open the popup and confirm `connected`.
4. Check `http://127.0.0.1:8765/health`; `extensionConnected` should be `true`.
5. Connect MCP Inspector or another MCP client to `http://127.0.0.1:8765/mcp` using Streamable HTTP.
6. Call `browser_tabs`, open an HTTP(S) test page as inactive, confirm it becomes the target when none exists, capture `browser_snapshot`, and use one returned ref with `browser_click`.
7. On a test page whose button opens `confirm()`, click its exact ref, confirm a browser-dialog page state is returned, and call `browser_dialog_respond` with that dialog ref.
8. On a test page with delayed accessible text, call `browser_wait_for` and confirm it returns a fresh snapshot without activating the tab.
9. On a test page with a direct attachment link, capture a fresh snapshot and call `browser_download_file` with that exact ref. Confirm completed metadata is returned without a URL or filesystem path, then delete only the reviewer download.
10. Call `browser_record_video(filename="review.webm", duration=0.5)` and confirm a
   silent WebM appears below `Downloads/chrome-bridge/` without activating the target.
   Delete only that reviewer recording afterward.
11. Confirm the original active tab remains active. Close only the test tab.

Explain that the initial permission prompt is expected because operating arbitrary user-selected pages is the extension's single purpose. If review needs a deterministic page, publish a public static fixture that contains no login or credentials; do not ask reviewers to use a private account.

## Submission and rollout

1. Upload the verified ZIP in the Developer Dashboard.
2. Complete Package, Store Listing, Privacy, Distribution, and Test instructions.
3. Select **Unlisted** and disable automatic publishing when the submission UI exposes
   that option. If submission is already pending and the item menu exposes `Defer
   publish`, select it without cancelling review. If neither control is available, keep
   the valid review active and handle the resulting staged or automatically published
   state after approval.
4. Monitor the publisher email and dashboard. New items, broad host permissions, and sensitive execution permissions may require additional review time.
5. After approval, publish within the dashboard's staging window if the item is staged.
   If it was published automatically, proceed directly to installing the Unlisted Store
   build in branded Chrome.
6. Disable the unpacked development copy in that profile before validating the Store copy. Otherwise both installations can connect as separate browser IDs and make routing ambiguous.
7. Verify connection, stable Store extension ID across an update, inactive-tab operation, popup/Options UI, and rollback guidance before considering Public visibility.

The Store-assigned extension ID is distinct from the random `browserId` used by chrome-bridge routing. Store updates preserve the Store extension ID and Chrome-managed extension storage; changing between unpacked and Store installations creates a different extension installation and therefore a different browser ID.

## Update automation

The first submissions, visibility changes, and publications were performed manually.
The Public visibility was approved and manually published once on 2026-07-24, so the
Chrome Web Store API v2 can upload later ZIPs and submit them for review. Keep API
credentials outside the repository and use the existing verified ZIP without
rebuilding. See [Use the Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api).

The first real update confirmed staged review, manual publication, the stable Store item
ID, and Store-copy background operation. The automated tag workflow now uses
`DEFAULT_PUBLISH`, `blockOnWarnings=true`, and a 100% deployment target. A changed
extension version is published automatically after approval; a Python-only release whose
extension version is already published skips Store mutation. API mutation is never
automatically retried after an ambiguous network failure.

### One-time API v2 bootstrap

Authentication bootstrap, the read-only status check, and the required one-time manual
publication of the Public visibility are complete. The next changed extension release
may use the automated API path; do not create a content-free upload solely to test it.

Current keyless configuration, created 2026-07-24:

| Resource | Value |
| --- | --- |
| Google Cloud project | `chrome-bridge` (`1091874734794`) |
| Service account | `chrome-web-store@chrome-bridge.iam.gserviceaccount.com` |
| Workload Identity Pool | `projects/1091874734794/locations/global/workloadIdentityPools/github` |
| Provider | `projects/1091874734794/locations/global/workloadIdentityPools/github/providers/chrome-bridge` |
| GitHub environment | `chrome-web-store`, no required reviewers or branch restriction |

The provider condition admits only `kiarina/chrome-bridge`; its repository principal
set alone has `roles/iam.workloadIdentityUser` on the service account. The service
account has no user-managed key. Its email is registered as the publisher API service
account in the Chrome Web Store Developer Dashboard.

Manual GitHub Actions run `30068205181` validated the complete keyless path on
2026-07-24. Before the manual Public publication, API v2 returned
`publishedState=PUBLISHED`, `submittedState=STAGED`, `warned=false`, and
`takenDown=false` for the canonical item. That result validated the keyless path and the
then-staged visibility transition without mutating it.

1. Select a dedicated or explicitly approved Google Cloud project, enable Chrome Web
   Store API and IAM Service Account Credentials API, and create a service account with
   no project-level roles. Chrome Web Store authorization comes from the publisher
   dashboard rather than a Google Cloud project role.
2. In the Chrome Web Store Developer Dashboard account settings, add that service
   account email as the publisher's single API service account.
3. Create a GitHub OIDC Workload Identity Pool and provider. Map
   `attribute.repository=assertion.repository`, require
   `assertion.repository == "kiarina/chrome-bridge"`, and grant only that repository's
   principal set `roles/iam.workloadIdentityUser` on the service account. Do not create
   or download a JSON service-account key.
4. Create the GitHub environment `chrome-web-store` without required reviewers, because
   the intended release path is fully automatic after a trusted tag. Add these
   environment variables:

   | Variable | Value |
   | --- | --- |
   | `CWS_WORKLOAD_IDENTITY_PROVIDER` | Full provider resource name beginning with `projects/<number>/locations/global/...` |
   | `CWS_SERVICE_ACCOUNT` | Service account email registered in the Store dashboard |

   The non-secret publisher ID
   `2e079875-55db-4c84-ba1f-0a083549945a` and item ID
   `ogmocgobegbjbecakclahodnhhfmccad` are fixed in the workflows so they cannot drift
   through environment configuration.

5. Run the `Chrome Web Store status` workflow manually. It must authenticate without a
   stored key and report the canonical item ID without warning, takedown, rejection, or
   cancellation.

Google supports only one service account per publisher at present. Changing it is an
explicit credential rotation: update the Store dashboard, Google IAM binding, and GitHub
environment variable together, then rerun the status workflow before the next tag.

### Automated release contract

The tag workflow waits for reproducible artifact validation, GitHub Release creation,
and both PyPI publications. It then downloads the same `release-assets` artifact,
verifies `SHA256SUMS`, obtains a short-lived scoped access token through GitHub OIDC, and
runs:

```bash
python scripts/chrome_web_store.py submit \
  --extension-zip release/chrome-bridge-extension-<version>.zip \
  --publish-type DEFAULT_PUBLISH \
  --deploy-percentage 100
```

The client performs a read-only preflight before upload. It stops without mutation for
an active submission, policy warning, takedown, previous rejection/cancellation, version
mismatch, or a Store version newer than the artifact. Upload and publish calls are not
retried. An asynchronous upload is polled for at most five minutes; warnings block the
publish request. Successful submission may report `PENDING_REVIEW` or `PUBLISHED`, and
approval of a pending `DEFAULT_PUBLISH` submission completes publication automatically.

The daily and manually dispatchable `Chrome Web Store status` workflow fails when the
item is warned, taken down, rejected, or cancelled, and writes the current published,
submitted, and upload states to the GitHub Actions summary. Inspect the Developer
Dashboard before any manual retry. Never re-upload merely because the caller did not
receive a response: first use the status workflow to establish authoritative state.
