# Wait for the Chrome Web Store review of 0.7.0

## Waiting for

The Chrome Web Store review of extension 0.7.0 (operations on named tabs). Submitted on
2027-01-01 by release workflow `53062345396` (tag `v0.7.0`) with `DEFAULT_PUBLISH` at 100%
(`submissionState=PENDING_REVIEW`). Approval publishes it automatically.

Until then the published extension is 0.6.0. The 0.7.0 servers work with it as before, and
refuse `tab_id` and `set_target=false` with "requires Chrome Bridge extension 0.7.0".

## How to check

- The published version, without signing in:

  ```bash
  curl -s "https://clients2.google.com/service/update2/crx?response=updatecheck&prodversion=159.0&acceptformat=crx3&x=id%3Dogmocgobegbjbecakclahodnhhfmccad%26uc" | grep -oE ' version="[0-9.]+"'
  ```

- The state of the submission: the latest run of the daily `Chrome Web Store status` workflow,
  `gh run list --workflow chrome-web-store-status.yml`, then
  `gh run view <id> --log | grep -E "publishedState|submittedState"`. It fails when the item
  was rejected, cancelled, or warned. For a fresh reading:
  `gh workflow run chrome-web-store-status.yml`. It does not show the version
- Listing: https://chromewebstore.google.com/detail/chrome-bridge/ogmocgobegbjbecakclahodnhhfmccad

## Check around

2027-01-04 (0.5.0 and 0.6.0 were published on the day of submission)

## When it is met

- In `docs/concepts/chrome-web-store.md`, set "Published version" to 0.7.0, complete the
  v0.7.0 line, and make its ZIP the current one
- Confirm 0.7.0 in the everyday Chrome (`extensionVersion` from `browser_instances` or
  `/health`; `chrome://extensions` updates at once), and that an operation with `tab_id` works
  there
- Record it in `HISTORY.md`, delete this file and its line in `AGENTS.md`
- Tell the embedding app that its fallback for older extensions is no longer the normal case

If it was rejected, read the reason in the dashboard and open a new task. Never re-upload only
because a call did not return a response. A published version cannot be taken back: fix forward
with 0.7.1.
