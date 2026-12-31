# Operations in background tabs stall when Chrome lowers the tabs' priority

## Seen on 2026-12-31

A probe drove the bundled Chromium 158 (headless, no Playwright attached to its pages, no
extra browser flags) on a machine under very heavy load (load average above 100 on 10
cores). One client repeated type, key, and screenshot in one background tab:

| Extension and server | Browser flags | Result |
| --- | --- | --- |
| Released 0.6.0 | none | 1.4–9 s per operation; `page.pressKey` or `page.screenshot` timed out after 15 s in both runs |
| Named tabs (unreleased) | none | The same, timed out after 25 s |
| Released 0.6.0 | the three below | 1.3 s for type and key, 0.1 s for a screenshot, no failure |
| Named tabs, 3 clients in 3 tabs | the three below | The same times as one client, no failure |

Flags: `--disable-renderer-backgrounding`, `--disable-background-timer-throttling`,
`--disable-backgrounding-occluded-windows`. Playwright passes them itself, which is why the
E2E never shows this. An everyday Chrome runs without them.

So Chrome's lower priority for background tabs, together with a starved CPU, is the cause.
It is not new with named tabs. After such a timeout the stuck operation keeps its tab:
with named tabs, the next call there fails as busy with nothing sent.

## Next

- Measure without the heavy load, and in an everyday Chrome with a window: does it happen
  at all, and how slow are background tabs?
- Find the step that waits (debugger attach, `Page.captureScreenshot`, or the content
  runtime's timers after focus emulation ends)
- Consider keeping focus emulation on until the operation's DOM wait and snapshot end, or
  `Page.setWebLifecycleState` for the operation

## Done when

The slow step is known, and either fixed or documented as a limit with its conditions.
