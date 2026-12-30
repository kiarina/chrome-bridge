import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

const directory = path.dirname(fileURLToPath(import.meta.url));
const harnessPath = path.join(directory, ".generated", "harness.js");

async function installHarness(page) {
  await page.addScriptTag({ path: harnessPath });
}

test("renders strict refs, roles, states, composed DOM, and link URLs", async ({
  page,
}) => {
  await page.setContent(`
    <!doctype html>
    <title>Snapshot fixture</title>
    <style>#pseudo::before { content: "Prefix "; }</style>
    <nav aria-label="Main">
      <a href="/docs">Docs</a>
      <h2>Settings</h2>
      <input aria-label="Email" value="alice@example.com">
      <input aria-label="Subscribed" type="checkbox" checked>
      <button disabled aria-expanded="true">Toggle</button>
      <div role="button" aria-pressed="mixed">Bold</div>
      <div id="pseudo">Content</div>
    </nav>
    <div role="listbox" aria-label="Choices" aria-owns="owned"></div>
    <div id="owned" role="option" aria-selected="true">Owned option</div>
    <snapshot-host><button slot="action">Slotted action</button></snapshot-host>
    <script>
      customElements.define("snapshot-host", class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: "open" }).innerHTML =
            '<section aria-label="Shadow"><slot name="action"></slot><button>Shadow action</button></section>';
        }
      });
    </script>
  `);
  await installHarness(page);

  const result = await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.generateSnapshot(12),
  );

  expect(result.title).toBe("Snapshot fixture");
  expect(result.snapshot).toContain('navigation "Main"');
  expect(result.snapshot).toMatch(/link "Docs" \[ref=s12e\d+\]/);
  expect(result.snapshot).toContain("- /url: /docs");
  expect(result.snapshot).toMatch(
    /heading "Settings" \[level=2\] \[ref=s12e\d+\]/,
  );
  expect(result.snapshot).toMatch(
    /checkbox "Subscribed" \[checked\] \[ref=s12e\d+\]/,
  );
  expect(result.snapshot).toMatch(
    /button "Toggle" \[disabled\] \[expanded\] \[ref=s12e\d+\]/,
  );
  expect(result.snapshot).toMatch(
    /button "Bold" \[pressed=mixed\] \[ref=s12e\d+\]/,
  );
  expect(result.snapshot).toMatch(
    /option "Owned option" \[selected\] \[ref=s12e\d+\]/,
  );
  expect(result.snapshot).toContain("Slotted action");
  expect(result.snapshot).toContain("Shadow action");
  expect(result.snapshot).toContain("Prefix Content");
  expect(result.snapshot.match(/Owned option/g)).toHaveLength(1);
  expect(result.snapshot.match(/Slotted action/g)).toHaveLength(1);
});

test("keeps refs across snapshots of a document; rejects cleared, malformed, detached, and changed refs", async ({
  page,
}) => {
  await page.setContent('<button id="first">First</button><button id="second">Second</button>');
  await installHarness(page);

  const kept = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const first = runtime.generateSnapshot(1);
    const ref = first.snapshot.match(/button "First" \[ref=(s\d+e\d+)\]/)[1];
    document.body.insertAdjacentHTML("afterbegin", "<button>New</button>");
    const second = runtime.generateSnapshot(2);
    return {
      ref,
      epochs: [first.refEpoch, second.refEpoch],
      generation: second.generation,
      again: second.snapshot.match(/button "First" \[ref=(s\d+e\d+)\]/)[1],
      added: second.snapshot.match(/button "New" \[ref=(s\d+e\d+)\]/)[1],
      resolved: runtime.resolveAriaRef(ref).id,
    };
  });
  expect(kept.epochs).toEqual([1, 1]);
  expect(kept.generation).toBe(2);
  expect(kept.again).toBe(kept.ref);
  expect(kept.added).toMatch(/^s1e\d+$/);
  expect(kept.added).not.toBe(kept.ref);
  expect(kept.resolved).toBe("first");

  await expect(
    page.evaluate(() =>
      globalThis.chromeBridgeSnapshotTest.resolveAriaRef("not-a-ref"),
    ),
  ).rejects.toThrow("Invalid aria-ref");

  // The same node with another name gets a new ref in the next snapshot.
  const renamed = await page.evaluate((ref) => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const before = runtime.generateSnapshot(3).snapshot;
    document.querySelector("#second").textContent = "Renamed";
    const after = runtime.generateSnapshot(4).snapshot;
    return {
      before: before.match(/button "Second" \[ref=(s\d+e\d+)\]/)[1],
      ref: after.match(/button "Renamed" \[ref=(s\d+e\d+)\]/)[1],
      first: after.match(/button "First" \[ref=(s\d+e\d+)\]/)[1] === ref,
    };
  }, kept.ref);
  expect(renamed.ref).toMatch(/^s1e\d+$/);
  expect(renamed.ref).not.toBe(renamed.before);
  expect(renamed.first).toBe(true);
  const secondBefore = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    document.querySelector("#second").textContent = "Second";
    const ref = runtime.generateSnapshot(5).snapshot.match(/button "Second" \[ref=(s\d+e\d+)\]/)[1];
    document.querySelector("#second").textContent = "Changed";
    return ref;
  });
  await expect(
    page.evaluate(
      (ref) => globalThis.chromeBridgeSnapshotTest.resolveAriaRef(ref),
      secondBefore,
    ),
  ).rejects.toThrow('its element changed from button "Second" to button "Changed"');

  await page.evaluate(() => document.querySelector("#first").remove());
  await expect(
    page.evaluate(
      (ref) => globalThis.chromeBridgeSnapshotTest.resolveAriaRef(ref),
      kept.ref,
    ),
  ).rejects.toThrow("no longer on the page");

  // Cleared (a new target or document): a new epoch, and old refs are stale.
  const cleared = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    runtime.clearSnapshotState();
    return runtime.generateSnapshot(6).refEpoch;
  });
  expect(cleared).toBe(6);
  await expect(
    page.evaluate(
      (ref) => globalThis.chromeBridgeSnapshotTest.resolveAriaRef(ref),
      renamed.ref,
    ),
  ).rejects.toThrow("Stale aria-ref");

  await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.clearSnapshotState(),
  );
  await expect(
    page.evaluate(() =>
      globalThis.chromeBridgeSnapshotTest.resolveAriaRef("s6e1"),
    ),
  ).rejects.toThrow("No accessibility snapshot");
});

test("keeps the ref of an element that is hidden for a while (shown on hover)", async ({
  page,
}) => {
  await page.setContent('<ul><li>Row <button id="del" aria-label="Delete">×</button></li></ul>');
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const ref = runtime.generateSnapshot(1).snapshot.match(/button "Delete" \[ref=(s\d+e\d+)\]/)[1];
    const button = document.querySelector("#del");
    button.style.display = "none";
    const resolvedWhileHidden = runtime.resolveAriaRef(ref).id;
    runtime.generateSnapshot(2);
    button.style.display = "";
    const again = runtime.generateSnapshot(3).snapshot.match(/button "Delete" \[ref=(s\d+e\d+)\]/)[1];
    return { ref, resolvedWhileHidden, again };
  });
  expect(result.resolvedWhileHidden).toBe("del");
  expect(result.again).toBe(result.ref);
});

test("resolves only the referenced duplicate element and shows an isolated arrow cursor", async ({
  page,
}) => {
  await page.setContent(`
    <style>button { display: block; margin: 24px; width: 160px; height: 40px; }</style>
    <button id="first">Duplicate</button>
    <button id="second">Duplicate</button>
  `);
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const snapshot = runtime.generateSnapshot(9).snapshot;
    const refs = [
      ...snapshot.matchAll(/button "Duplicate" \[ref=(s9e\d+)\]/g),
    ].map((match) => match[1]);
    const point = runtime.prepareClickTarget(refs[1]);
    const hit = document.elementFromPoint(point.x, point.y);
    const cursor = document.querySelector("#chrome-bridge-virtual-cursor");
    const arrow = cursor?.shadowRoot?.querySelector("svg.cursor");
    return {
      refs,
      hitId: hit?.id,
      cursorLeft: cursor?.style.left,
      cursorTop: cursor?.style.top,
      settleMs: point.settleMs,
      hasArrow: Boolean(arrow),
      arrowFill: arrow?.querySelector("path")?.getAttribute("fill"),
      pointerEvents: cursor?.style.pointerEvents,
    };
  });

  expect(result.refs).toHaveLength(2);
  expect(result.hitId).toBe("second");
  expect(result.cursorLeft).toMatch(/px$/);
  expect(result.cursorTop).toMatch(/px$/);
  expect(result.settleMs).toBe(0);
  expect(result.hasArrow).toBe(true);
  expect(result.arrowFill).toBe("#f21b86");
  expect(result.pointerEvents).toBe("none");
});

test("moves the cursor with bounded timing and renders press and drag states", async ({
  page,
}) => {
  await page.setContent(`
    <style>div { all: unset !important; }</style>
    <button style="position:fixed;left:20px;top:20px;width:80px;height:40px">Move</button>
  `);
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    runtime.moveVirtualCursor({ x: 25, y: 30 });
    const moved = runtime.moveVirtualCursor({ x: 425, y: 330 });
    runtime.pressVirtualCursor();
    runtime.setVirtualCursorPressed(true);
    const host = document.querySelector("#chrome-bridge-virtual-cursor");
    const cursor = host.shadowRoot.querySelector(".cursor");
    const ripple = host.shadowRoot.querySelector(".ripple");
    return {
      left: host.style.left,
      top: host.style.top,
      transition: host.style.transition,
      settleMs: moved.settleMs,
      pressed: cursor.classList.contains("pressed"),
      pressing: cursor.classList.contains("pressing"),
      ripple: ripple.classList.contains("active"),
    };
  });

  expect(result.left).toBe("425px");
  expect(result.top).toBe("330px");
  expect(result.settleMs).toBeGreaterThanOrEqual(100);
  expect(result.settleMs).toBeLessThanOrEqual(320);
  expect(result.transition).toContain("cubic-bezier(0.22, 1, 0.36, 1)");
  expect(result).toMatchObject({ pressed: true, pressing: true, ripple: true });
});

test("disables cursor travel animation when reduced motion is requested", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setContent("<main>Reduced motion</main>");
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    runtime.moveVirtualCursor({ x: 10, y: 10 });
    return runtime.moveVirtualCursor({ x: 500, y: 400 });
  });
  expect(result.settleMs).toBe(0);
});

test("tracks target and operating state without losing dynamic page titles", async ({
  page,
}) => {
  await page.setContent("<!doctype html><title>Original</title><main>Page</main>");
  await installHarness(page);
  await page.evaluate(() => {
    const legacy = document.createElement("div");
    legacy.id = "chrome-bridge-agent-indicator";
    document.documentElement.append(legacy);
  });

  await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.setAgentUiState("target"),
  );
  await expect(page).toHaveTitle("◉ Original");
  expect(await page.locator("#chrome-bridge-agent-indicator").count()).toBe(0);

  await page.evaluate(() => {
    document.title = "Updated by page";
  });
  await expect(page).toHaveTitle("◉ Updated by page");

  const operating = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    runtime.setAgentUiState("operating");
    return {
      title: document.title,
      logicalTitle: runtime.getLogicalDocumentTitle(),
      indicatorExists: Boolean(
        document.querySelector("#chrome-bridge-agent-indicator"),
      ),
    };
  });
  expect(operating).toEqual({
    title: "● Updated by page",
    logicalTitle: "Updated by page",
    indicatorExists: false,
  });

  await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.setAgentUiState("off"),
  );
  await expect(page).toHaveTitle("Updated by page");
  expect(
    await page.locator("#chrome-bridge-agent-indicator").count(),
  ).toBe(0);
});

test("retains title ownership across repeated content runtime injection", async ({
  page,
}) => {
  await page.setContent("<!doctype html><title>Original</title><main>Page</main>");
  await installHarness(page);
  await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.setAgentUiState("target"),
  );
  await expect(page).toHaveTitle("◉ Original");

  await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.disconnectAgentUiForReloadTest(),
  );
  await installHarness(page);
  const afterFirstReload = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const logicalTitle = runtime.getLogicalDocumentTitle();
    runtime.setAgentUiState("operating");
    return { logicalTitle, title: document.title };
  });
  expect(afterFirstReload).toEqual({
    logicalTitle: "Original",
    title: "● Original",
  });

  await page.evaluate(() => {
    document.title = "Updated after reload";
  });
  await expect(page).toHaveTitle("● Updated after reload");
  await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.disconnectAgentUiForReloadTest(),
  );
  await installHarness(page);
  const afterSecondReload = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const logicalTitle = runtime.getLogicalDocumentTitle();
    runtime.setAgentUiState("target");
    return { logicalTitle, title: document.title };
  });
  expect(afterSecondReload).toEqual({
    logicalTitle: "Updated after reload",
    title: "◉ Updated after reload",
  });

  await page.evaluate(() =>
    globalThis.chromeBridgeSnapshotTest.setAgentUiState("off"),
  );
  await expect(page).toHaveTitle("Updated after reload");
  expect(
    await page.locator("html").getAttribute("data-chrome-bridge-agent-title-v1"),
  ).toBeNull();
});

test("preserves page-owned title glyphs and rejects stale ownership", async ({
  page,
}) => {
  await page.setContent(
    '<!doctype html><title>◉ Page title</title><main>Page</main>',
  );
  await installHarness(page);
  const decorated = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const logicalTitle = runtime.getLogicalDocumentTitle();
    runtime.setAgentUiState("target");
    return { logicalTitle, title: document.title };
  });
  expect(decorated).toEqual({
    logicalTitle: "◉ Page title",
    title: "◉ ◉ Page title",
  });
  await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    runtime.disconnectAgentUiForReloadTest();
    document.title = "Changed by page";
  });

  await installHarness(page);
  expect(
    await page.evaluate(() => ({
      logicalTitle:
        globalThis.chromeBridgeSnapshotTest.getLogicalDocumentTitle(),
      marker: document.documentElement.getAttribute(
        "data-chrome-bridge-agent-title-v1",
      ),
    })),
  ).toEqual({ logicalTitle: "Changed by page", marker: null });
});

test("keeps the virtual cursor visible without injecting screenshot UI", async ({
  page,
}) => {
  await page.setContent("<!doctype html><title>Capture</title><main>Page</main>");
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    runtime.setAgentUiState("target");
    runtime.moveVirtualCursor({ x: 80, y: 90 });
    const cursor = document.querySelector("#chrome-bridge-virtual-cursor");
    return {
      indicatorExists: Boolean(
        document.querySelector("#chrome-bridge-agent-indicator"),
      ),
      cursorVisible: cursor.style.visibility !== "hidden",
    };
  });

  expect(result).toEqual({ indicatorExists: false, cursorVisible: true });
});

test("resolves exact drag endpoints and moves the virtual cursor", async ({
  page,
}) => {
  await page.setContent(`
    <style>
      button, [role=region] { display: inline-block; margin: 20px; width: 140px; height: 60px; }
    </style>
    <button draggable="true">Source card</button>
    <section role="region" aria-label="Done column"><span>Drop here</span></section>
  `);
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const snapshot = runtime.generateSnapshot(30).snapshot;
    const startRef = snapshot.match(
      /button "Source card" \[ref=(s30e\d+)\]/,
    )[1];
    const endRef = snapshot.match(/region "Done column" \[ref=(s30e\d+)\]/)[1];
    const points = runtime.prepareDragTargets(startRef, endRef);
    const startHit = document.elementFromPoint(points.start.x, points.start.y);
    const endHit = document.elementFromPoint(points.end.x, points.end.y);
    runtime.moveVirtualCursor(points.end);
    const cursor = document.querySelector("#chrome-bridge-virtual-cursor");
    return {
      startText: startHit?.textContent,
      endText: endHit?.textContent,
      cursorLeft: cursor?.style.left,
      cursorTop: cursor?.style.top,
      points,
    };
  });

  expect(result.startText).toContain("Source card");
  expect(result.endText).toContain("Drop here");
  // Chromium rounds the serialized length ("283.328px" for 283.328125).
  expect(result.cursorLeft).toMatch(/px$/);
  expect(result.cursorTop).toMatch(/px$/);
  expect(parseFloat(result.cursorLeft)).toBeCloseTo(result.points.end.x, 2);
  expect(parseFloat(result.cursorTop)).toBeCloseTo(result.points.end.y, 2);
});

test("rejects a drag target outside the viewport after scrolling the source", async ({
  page,
}) => {
  await page.setContent(`
    <button draggable="true">Visible source</button>
    <section role="region" aria-label="Far target" style="position:absolute;top:3000px;width:100px;height:100px"></section>
  `);
  await installHarness(page);

  const refs = await page.evaluate(() => {
    const snapshot =
      globalThis.chromeBridgeSnapshotTest.generateSnapshot(31).snapshot;
    return {
      start: snapshot.match(/button "Visible source" \[ref=(s31e\d+)\]/)[1],
      end: snapshot.match(/region "Far target" \[ref=(s31e\d+)\]/)[1],
    };
  });

  await expect(
    page.evaluate(({ start, end }) => {
      globalThis.chromeBridgeSnapshotTest.prepareDragTargets(start, end);
    }, refs),
  ).rejects.toThrow("End element for aria-ref is not visible");
});

test("rejects an element covered by another element", async ({ page }) => {
  await page.setContent(`
    <button id="covered" style="width: 160px; height: 40px">Covered</button>
    <div style="position: fixed; inset: 0; z-index: 10"></div>
  `);
  await installHarness(page);

  await expect(
    page.evaluate(() => {
      const runtime = globalThis.chromeBridgeSnapshotTest;
      const snapshot = runtime.generateSnapshot(4).snapshot;
      const ref = snapshot.match(/button "Covered" \[ref=(s4e\d+)\]/)[1];
      runtime.prepareClickTarget(ref);
    }),
  ).rejects.toThrow("not clickable");
});

test("waits for a full idle interval after the last DOM mutation", async ({
  page,
}) => {
  await page.setContent("<main>Initial</main>");
  await installHarness(page);

  const result = await page.evaluate(async () => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const startedAt = performance.now();
    const waiting = runtime.waitForStableDOM(100, 1_000);
    setTimeout(() => {
      document.querySelector("main").textContent = "First";
    }, 40);
    setTimeout(() => {
      document.querySelector("main").textContent = "Second";
    }, 100);
    const stable = await waiting;
    return { ...stable, wallTime: performance.now() - startedAt };
  });

  expect(result.stable).toBe(true);
  expect(result.wallTime).toBeGreaterThanOrEqual(190);
  expect(result.wallTime).toBeLessThan(1_000);
});

test("validates editable refs before typing", async ({ page }) => {
  await page.setContent(`
    <input aria-label="Name">
    <button>Not editable</button>
  `);
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const snapshot = runtime.generateSnapshot(20).snapshot;
    const inputRef = snapshot.match(/textbox "Name" \[ref=(s20e\d+)\]/)[1];
    const buttonRef = snapshot.match(
      /button "Not editable" \[ref=(s20e\d+)\]/,
    )[1];
    const point = runtime.prepareTypeTarget(inputRef);
    return { point, buttonRef };
  });

  expect(result.point.x).toBeGreaterThanOrEqual(0);
  await expect(
    page.evaluate((ref) => {
      globalThis.chromeBridgeSnapshotTest.prepareTypeTarget(ref);
    }, result.buttonRef),
  ).rejects.toThrow("not editable");
});

test("selects exact option values and dispatches input and change", async ({
  page,
}) => {
  await page.setContent(`
    <select aria-label="Colors" multiple>
      <option value="red">Red</option>
      <option value="green">Green</option>
      <option value="blue">Blue</option>
    </select>
    <script>
      globalThis.events = [];
      document.querySelector('select').addEventListener('input', () => events.push('input'));
      document.querySelector('select').addEventListener('change', () => events.push('change'));
    </script>
  `);
  await installHarness(page);

  const result = await page.evaluate(() => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const snapshot = runtime.generateSnapshot(21).snapshot;
    const ref = snapshot.match(/listbox "Colors" \[ref=(s21e\d+)\]/)[1];
    const values = runtime.selectOptions(ref, ["red", "blue"]);
    return { values, events: globalThis.events };
  });

  expect(result.values).toEqual(["red", "blue"]);
  expect(result.events).toEqual(["input", "change"]);

  await expect(
    page.evaluate(() => {
      const runtime = globalThis.chromeBridgeSnapshotTest;
      const snapshot = runtime.generateSnapshot(22).snapshot;
      const ref = snapshot.match(/listbox "Colors" \[ref=(s\d+e\d+)\]/)[1];
      runtime.selectOptions(ref, ["missing"]);
    }),
  ).rejects.toThrow("Unable to find option");
});

test("resizes PNG screenshots within the configured pixel bounds", async ({
  page,
}) => {
  await page.setContent("<main>Screenshot fixture</main>");
  await installHarness(page);

  const result = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 20;
    canvas.height = 10;
    const context = canvas.getContext("2d");
    context.fillStyle = "#00aa44";
    context.fillRect(0, 0, canvas.width, canvas.height);
    const source = canvas.toDataURL("image/png").split(",", 2)[1];
    const resized = await globalThis.chromeBridgeSnapshotTest.resizePng(
      source,
      10,
      10,
    );
    const response = await fetch(`data:image/png;base64,${resized.data}`);
    const bitmap = await createImageBitmap(await response.blob());
    const decoded = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return { ...resized, decoded };
  });

  expect(result.width).toBe(10);
  expect(result.height).toBe(5);
  expect(result.decoded).toEqual({ width: 10, height: 5 });
  expect(result.data).not.toMatch(/^data:/);
});

test("waits for normalized accessible text to appear and disappear", async ({
  page,
}) => {
  await page.setContent(`
    <main>
      <div id="status" role="status" aria-label="Starting"></div>
      <div id="hidden" hidden>Secret</div>
      <snapshot-wait-host></snapshot-wait-host>
    </main>
    <script>
      customElements.define("snapshot-wait-host", class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: "open" }).innerHTML = '<p>Shadow ready</p>';
        }
      });
    </script>
  `);
  await installHarness(page);

  const result = await page.evaluate(async () => {
    const runtime = globalThis.chromeBridgeSnapshotTest;
    const status = document.querySelector("#status");
    setTimeout(() => status.setAttribute("aria-label", "Payment   complete"), 50);
    const visible = await runtime.waitForAriaText(
      "Payment complete",
      "visible",
      1_000,
    );
    setTimeout(() => status.setAttribute("aria-label", "Finished"), 50);
    const hidden = await runtime.waitForAriaText(
      "Payment complete",
      "hidden",
      1_000,
    );
    return {
      visible,
      hidden,
      shadow: runtime.ariaTextContains("Shadow ready"),
      ariaHidden: runtime.ariaTextContains("Secret"),
    };
  });

  expect(result.visible.matched).toBe(true);
  expect(result.hidden.matched).toBe(true);
  expect(result.shadow).toBe(true);
  expect(result.ariaHidden).toBe(false);
});

test("uses case-sensitive wait text and supports an immediate timeout", async ({
  page,
}) => {
  await page.setContent("<main>Ready</main>");
  await installHarness(page);
  await expect(
    page.evaluate(() =>
      globalThis.chromeBridgeSnapshotTest.waitForAriaText(
        "ready",
        "visible",
        0,
      ),
    ),
  ).rejects.toThrow("Timed out waiting for text");
});
