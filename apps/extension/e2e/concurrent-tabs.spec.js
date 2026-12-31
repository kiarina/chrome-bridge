import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";

import {
  connectMcp,
  dialogMarkers,
  launchProfile,
  prepareExtensionArtifact,
  reserveLoopbackPort,
  startFixtureServer,
  startServer,
  toolCaller,
  toolText,
  toolValue,
  waitFor,
} from "./harness.js";

function successful(result) {
  expect(result.isError, toolText(result)).not.toBe(true);
  return toolValue(result);
}

function refFor(snapshot, name) {
  const match = snapshot.snapshot.match(
    new RegExp(`"${name}"[^\\n]*\\[ref=([^\\]]+)\\]`),
  );
  expect(match, snapshot.snapshot).not.toBeNull();
  return match[1];
}

// Two clients, each with its own tab, and a third client on the shared target.
async function withClients(run, { args } = {}) {
  const port = await reserveLoopbackPort();
  const server = await startServer({ port });
  const fixture = await startFixtureServer();
  const artifact = await prepareExtensionArtifact(`ws://127.0.0.1:${port}/extension`);
  const transcript = [];
  const clients = [];
  const dialogs = [];
  let profile;
  try {
    profile = await launchProfile({
      artifactDir: artifact.artifactDir,
      userDataDir: artifact.profileDir("tabs"),
      name: "tabs",
      viewport: { width: 1_280, height: 720 },
      args,
    });
    // Playwright would answer dialogs itself.
    profile.context.on("page", (page) => page.on("dialog", (d) => dialogs.push(d)));
    const connect = async () => {
      const client = await connectMcp(server.mcpUrl);
      clients.push(client);
      const call = toolCaller(client, transcript);
      return async (name, args) => {
        const result = await call(name, args);
        const value = successful(result);
        return name === "browser_screenshot" ? result.content[0].data : value;
      };
    };
    const shared = await connect();
    await waitFor(
      () => shared("browser_instances"),
      (items) => items.length === 1,
      "browser connection",
    );
    const active = async () =>
      (await shared("browser_tabs")).filter((tab) => tab.active).map((tab) => tab.id);
    const activeBefore = await active();
    const target = await shared("browser_tab_open", {
      url: `${fixture.baseUrl}/a`,
      active: false,
    });
    expect(target.targeted).toBe(true);
    const user = async (route) => {
      const call = await connect();
      const tab = await call("browser_tab_open", {
        url: `${fixture.baseUrl}${route}`,
        active: false,
        set_target: false,
      });
      expect(tab.targeted).toBe(false);
      const inTab = (name, args = {}) => call(name, { ...args, tab_id: tab.id });
      const page = await inTab("browser_wait_for", { text: "Isolated fixture" });
      return { call, inTab, page, tabId: tab.id };
    };
    const [a, b] = await Promise.all([user("/a"), user("/b")]);
    const { targetId = target.id } =
      (await run({ a, b, dialogs, fixture, profile, shared, target })) ?? {};
    expect(await active()).toEqual(activeBefore);
    expect(
      (await shared("browser_tabs")).filter((tab) => tab.targeted).map((tab) => tab.id),
    ).toEqual(targetId === null ? [] : [targetId]);
  } catch (error) {
    console.log("last calls", JSON.stringify(transcript.slice(-12)));
    throw error;
  } finally {
    for (const client of clients) await client.close().catch(() => {});
    await Promise.allSettled(dialogs.map((dialog) => dialog.dismiss()));
    await profile?.close().catch(() => {});
    await artifact.close().catch(() => {});
    await fixture.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

test("clients work in their own tabs at the same time", async () => {
  await withClients(async ({ a, b, fixture, shared }) => {
    // A long wait in one tab holds neither the other tab nor the shared target.
    let waiting = true;
    const wait = a.inTab("browser_wait", { time: 4 }).then(() => {
      waiting = false;
    });
    const clicked = await b.inTab("browser_click", {
      element: "Update",
      ref: refFor(b.page, "Update"),
    });
    expect(clicked.snapshot).toContain("Updated B");
    await shared("browser_snapshot");
    await b.call("browser_tabs");
    expect(waiting).toBe(true);
    await wait;

    // Text, keys and screenshots land only in their own tab.
    const type = async (user, letter) => {
      for (let round = 0; round < 4; round += 1) {
        const text = letter.repeat(round + 1);
        const typed = await user.inTab("browser_type", {
          element: "Name",
          ref: refFor(user.page, "Name"),
          text: `${text} `,
          submit: false,
        });
        expect(typed.url).toBe(user.page.url);
        await user.inTab("browser_press_key", { key: letter });
        await user.inTab("browser_screenshot");
      }
      const { snapshot } = await user.inTab("browser_snapshot");
      expect(snapshot).toContain(`Key: ${letter}`);
      const l = letter;
      expect(snapshot).toContain(`${l} ${l}${l}${l} ${l}${l}${l}${l} ${l}${l}${l}${l}${l} ${l}`);
    };
    await Promise.all([type(a, "x"), type(b, "y")]);
    const untouched = await shared("browser_snapshot");
    expect(untouched.snapshot).toContain("Key: ready");

    // Navigation in one tab makes only that tab's refs stale.
    const [moved] = await Promise.all([
      a.inTab("browser_navigate", { url: `${fixture.baseUrl}/slow-a` }),
      b.inTab("browser_press_key", { key: "n" }),
    ]);
    expect((await b.inTab("browser_snapshot")).snapshot).toContain("Key: n");
    expect(moved.url).toContain("/slow-a");
    await b.inTab("browser_hover", {
      element: "Hover target",
      ref: refFor(b.page, "Hover target"),
    });
    await expect(
      a.inTab("browser_click", { element: "Update", ref: refFor(a.page, "Update") }),
    ).rejects.toThrow(/Stale aria-ref/);
    await expect(
      a.inTab("browser_click", { element: "Update", ref: refFor(b.page, "Update") }),
    ).rejects.toThrow(/Stale aria-ref/);
  });
});

test("every page tool acts in the tab it names", async () => {
  await withClients(async ({ a, fixture, profile, shared, target }) => {
    // The named tab and the target show the same page, apart from color and title.
    const paint = (tabId, color) =>
      profile.worker.evaluate(
        ([id, value]) =>
          chrome.scripting.executeScript({
            target: { tabId: id },
            world: "MAIN",
            args: [value],
            func: (v) => {
              document.documentElement.style.background = v;
              document.body.style.background = v;
              console.log(`painted ${v}`);
            },
          }),
        [tabId, color],
      );
    const cornerOf = (png) =>
      profile.worker.evaluate(async (data) => {
        const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
        context.drawImage(bitmap, 0, 0);
        return [...context.getImageData(2, 2, 1, 1).data].slice(0, 3);
      }, png);
    await paint(a.tabId, "rgb(255, 0, 0)");
    await paint(target.id, "rgb(0, 0, 255)");
    expect(await cornerOf(await a.inTab("browser_screenshot"))).toEqual([255, 0, 0]);
    expect(await cornerOf(await shared("browser_screenshot"))).toEqual([0, 0, 255]);
    const logs = JSON.stringify(await a.inTab("browser_get_console_logs"));
    expect(logs).toContain("painted rgb(255, 0, 0)");
    expect(logs).not.toContain("painted rgb(0, 0, 255)");

    const ref = (name) => refFor(a.page, name);
    const text = async (name, args) => (await a.inTab(name, args)).snapshot;
    expect(await text("browser_click", { element: "x", ref: ref("Update") })).toContain(
      "Updated A",
    );
    expect(await text("browser_hover", { element: "x", ref: ref("Hover target") })).toContain(
      "Hover: completed A",
    );
    expect(
      await text("browser_type", { element: "x", ref: ref("Name"), text: "t", submit: true }),
    ).toContain("Key: Enter");
    expect(
      await text("browser_select_option", {
        element: "x",
        ref: ref("Color"),
        values: ["blue"],
      }),
    ).toContain("Selected: blue");
    expect(
      await text("browser_drag", {
        startElement: "x",
        startRef: ref("Movable card"),
        endElement: "y",
        endRef: ref("Drop zone"),
      }),
    ).toContain("Drop: completed A");
    expect(
      await text("browser_upload_file", {
        element: "x",
        ref: ref("Choose one file"),
        paths: [fileURLToPath(import.meta.url)],
      }),
    ).toContain("Isolated fixture");
    await a.inTab("browser_press_key", { key: "k" });
    expect(await text("browser_wait_for", { text: "Key: k" })).toContain("Key: k");
    const exported = await a.inTab("browser_download_file", {
      element: "x",
      ref: ref("Export report"),
    });
    expect(exported.snapshot).toMatchObject({ tabId: a.tabId });
    expect(
      await a.inTab("browser_record_video", { filename: "named.webm", duration: 0.5 }),
    ).toMatchObject({ requestedFilename: "named.webm" });
    await a.inTab("browser_navigate", { url: `${fixture.baseUrl}/b` });
    expect((await a.inTab("browser_go_back")).url).toBe(a.page.url);
    expect((await a.inTab("browser_go_forward")).url).toBe(`${fixture.baseUrl}/b`);

    // None of it reached the target.
    const { snapshot, url } = await shared("browser_snapshot");
    expect(url).toBe(a.page.url);
    for (const untouched of [
      "Hover: ready",
      "Key: ready",
      "Selected: red",
      "Drop: ready",
    ]) {
      expect(snapshot).toContain(untouched);
    }
    expect(snapshot).not.toContain("Updated A");
  });
});

test("a screenshot does not change the page it shows", async () => {
  await withClients(async ({ a, profile }) => {
    const showPage = (style) =>
      profile.worker.evaluate(
        async ([tabId, source]) => {
          const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId },
            args: [source],
            func: (css) => {
              document.documentElement.innerHTML = `<head><style>${css}</style></head><body><p>x</p></body>`;
              const { left, top } = document.body.getBoundingClientRect();
              return { left, top };
            },
          });
          return result;
        },
        [a.tabId, style],
      );
    const pixels = async (points) =>
      profile.worker.evaluate(
        async ([data, at]) => {
          const blob = await (await fetch(`data:image/png;base64,${data}`)).blob();
          const bitmap = await createImageBitmap(blob);
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d");
          context.drawImage(bitmap, 0, 0);
          const all = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
          let red = 0;
          for (let i = 0; i < all.length; i += 4) {
            if (all[i] > 200 && all[i + 1] < 60 && all[i + 2] < 60) red += 1;
          }
          return {
            red,
            colors: at.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3)),
          };
        },
        [await a.inTab("browser_screenshot"), points],
      );

    // Rules for every element: what the capture adds must not take them.
    await showPage(
      "html{background:white} div{border:20px solid red!important;padding:30px;margin:10px;display:block!important}",
    );
    expect((await pixels([])).red).toBe(0);

    // A layout that any added element would shift.
    const { left, top } = await showPage(
      "html{display:flex;justify-content:center;gap:80px;background:white} body{margin:0;width:200px;height:200px;background:blue}",
    );
    const x = Math.round(left);
    const y = Math.round(top) + 100;
    const { colors } = await pixels([
      [x - 4, y],
      [x + 4, y],
      [x + 195, y],
      [x + 204, y],
    ]);
    expect(colors).toEqual([
      [255, 255, 255],
      [0, 0, 255],
      [0, 0, 255],
      [255, 255, 255],
    ]);
  });
});

test("calls that name no tab keep the order they were sent in", async () => {
  await withClients(async ({ a, shared, target }) => {
    // Also in a tab that someone named before it was selected.
    await a.call("browser_snapshot", { tab_id: target.id });
    await shared("browser_tab_select", { tab_id: target.id });
    const order = [];
    const sent = [
      ["browser_wait", { time: 1 }],
      ["browser_press_key", { key: "o" }],
      ["browser_snapshot", {}],
      ["browser_tab_close", { tab_id: target.id }],
    ].map(async ([name, args], index) => {
      await new Promise((resolve) => setTimeout(resolve, index * 60));
      const value = await shared(name, args);
      order.push(name);
      return value;
    });
    const [, , page, closed] = await Promise.all(sent);
    expect(page.snapshot).toContain("Key: o");
    expect(closed.closed).toBe(true);
    expect(order.at(-1)).toBe("browser_tab_close");
    return { targetId: null };
  });
});

test("a dialog answered twice at once is answered by the first", async () => {
  await withClients(async ({ a, b, profile }) => {
    const page = profile.context.pages().find((p) => p.url() === b.page.url);
    await page.evaluate(() => {
      document.querySelector("#confirm-download").href = "/download/delayed.csv";
    });
    const { dialog } = await b.inTab("browser_download_file", {
      element: "Confirm export",
      ref: refFor(b.page, "Confirm export"),
    });
    const answer = { dialog_ref: dialog.ref, action: "accept" };
    // One names the tab and one does not, so the server does not order them.
    const first = a.call("browser_dialog_respond", answer);
    await new Promise((resolve) => setTimeout(resolve, 200));
    await expect(b.inTab("browser_dialog_respond", answer)).rejects.toThrow(
      /Busy: browser dialog/,
    );
    // Nor is the answered dialog shown as if it were open.
    await expect(b.inTab("browser_snapshot")).rejects.toThrow(/Busy: browser dialog/);
    expect((await first).download.suggestedFilename).toBe("delayed.csv");
  });
});

test("waiting for a tab does not use up the time of the operation itself", async () => {
  await withClients(async ({ a, shared, target }) => {
    const first = a.call("browser_wait", { time: 8, tab_id: target.id });
    await new Promise((resolve) => setTimeout(resolve, 300));
    // About 18 s in all, more than the 15 s a command normally gets.
    expect(await shared("browser_wait", { time: 10 })).toBe("Waited for 10 seconds");
    await first;
  });
});

test("a recording that a dialog suspends holds the recorder, not the tabs", async () => {
  await withClients(async ({ a, b }) => {
    const { dialog } = await a.inTab("browser_click", {
      element: "Open confirm",
      ref: refFor(a.page, "Open confirm"),
      video_filename: "suspended.webm",
    });
    await expect(
      b.inTab("browser_record_video", { filename: "other.webm", duration: 0.5 }),
    ).rejects.toThrow(/Busy: the video recorder/);
    await b.inTab("browser_press_key", { key: "r" });
    const answered = await a.inTab("browser_dialog_respond", {
      dialog_ref: dialog.ref,
      action: "accept",
    });
    expect(answered.recording.frameCount).toBeGreaterThan(5);
    const recorded = await b.inTab("browser_record_video", {
      filename: "other.webm",
      duration: 0.5,
    });
    expect(recorded.frameCount).toBeGreaterThan(2);
  });
});

test("a stuck page can be closed, and what callers gave up on never runs", async () => {
  await withClients(async ({ a, b, dialogs, profile, shared, target }) => {
    // The page's own alert, which no operation opened, blocks the page.
    const block = (tabId) =>
      profile.worker.evaluate(
        (id) =>
          chrome.scripting.executeScript({
            target: { tabId: id },
            world: "MAIN",
            func: () => void setTimeout(() => globalThis.alert("blocked"), 100),
          }),
        tabId,
      );
    await block(b.tabId);
    await block(target.id);
    await waitFor(() => dialogs.length, (count) => count === 2, "alerts");

    const closing = async () => {
      const stuck = b.inTab("browser_press_key", { key: "s" }).catch((e) => e.message);
      await new Promise((resolve) => setTimeout(resolve, 300));
      const started = Date.now();
      await a.call("browser_tab_close", { tab_id: b.tabId });
      expect(Date.now() - started).toBeLessThan(23_000);
      expect(await stuck).toMatch(/Error executing tool browser_press_key/);
    };
    const givingUp = async () => {
      await expect(shared("browser_snapshot")).rejects.toThrow(/timed out/);
      await expect(shared("browser_press_key", { key: "z" })).rejects.toThrow(
        /Busy: .* Nothing was sent/,
      );
    };
    await Promise.all([closing(), givingUp()]);
    await Promise.allSettled(dialogs.map((dialog) => dialog.dismiss()));
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    expect((await shared("browser_snapshot")).snapshot).toContain("Key: ready");
  });
});

test("a browser dialog stops only its own tab", async () => {
  await withClients(async ({ a, b, shared }) => {
    const open = (user) =>
      user.inTab("browser_click", {
        element: "Open confirm",
        ref: refFor(user.page, "Open confirm"),
      });
    const first = await open(a);
    expect(first.pageState).toBe("browser-dialog");
    await expect(a.inTab("browser_press_key", { key: "x" })).rejects.toThrow(
      /browser dialog is open/,
    );
    expect((await shared("browser_snapshot")).snapshot).toContain("Isolated fixture");
    // Anyone who names the tab sees its dialog.
    expect((await b.call("browser_snapshot", { tab_id: a.tabId })).dialog.ref).toBe(
      first.dialog.ref,
    );

    const second = await open(b);
    expect(second.pageState).toBe("browser-dialog");
    await expect(
      b.inTab("browser_dialog_respond", {
        dialog_ref: first.dialog.ref,
        action: "accept",
      }),
    ).rejects.toThrow(/Stale browser dialog ref/);
    const answeredB = await b.inTab("browser_dialog_respond", {
      dialog_ref: second.dialog.ref,
      action: "dismiss",
    });
    expect(answeredB.snapshot).toContain("Confirm result: false");
    // The ref alone finds the tab.
    const answeredA = await a.call("browser_dialog_respond", {
      dialog_ref: first.dialog.ref,
      action: "accept",
    });
    expect(answeredA.snapshot).toContain("Confirm result: true");
    expect(answeredA.url).toBe(a.page.url);
  });
});

test("a dialog on the shared target does not hold the other tabs", async () => {
  await withClients(async ({ a, b, shared, target }) => {
    const page = await shared("browser_snapshot");
    const dialog = await shared("browser_click", {
      element: "Open confirm",
      ref: refFor(page, "Open confirm"),
    });
    expect(dialog.pageState).toBe("browser-dialog");
    const started = Date.now();
    const clicked = await a.inTab("browser_click", {
      element: "Update",
      ref: refFor(a.page, "Update"),
    });
    expect(clicked.snapshot).toContain("Updated A");
    await b.inTab("browser_press_key", { key: "b" });
    expect(Date.now() - started).toBeLessThan(10_000);
    await expect(shared("browser_tab_select", { tab_id: a.tabId })).rejects.toThrow(
      /browser dialog is open/,
    );
    const answered = await shared("browser_dialog_respond", {
      dialog_ref: dialog.dialog.ref,
      action: "accept",
    });
    expect(answered.snapshot).toContain("Confirm result: true");

    // Selecting a tab whose own dialog is open does not wait for the answer either.
    const own = await a.inTab("browser_click", {
      element: "Open confirm",
      ref: refFor(a.page, "Open confirm"),
    });
    expect((await shared("browser_tab_select", { tab_id: a.tabId })).targeted).toBe(true);
    expect((await shared("browser_snapshot")).dialog.ref).toBe(own.dialog.ref);
    await shared("browser_dialog_respond", {
      dialog_ref: own.dialog.ref,
      action: "accept",
    });
    // The mark follows once the page answers again.
    await waitFor(
      async () => (await shared("browser_tabs")).find((tab) => tab.id === a.tabId).title,
      (title) => title.startsWith("◉ "),
      "target mark after the dialog",
    );
    await shared("browser_tab_select", { tab_id: target.id });
  });
});

test("a dialog left behind by an extension update is recovered in its own tab", async () => {
  await withClients(async ({ a, dialogs, profile, shared, target }) => {
    const orphan = () =>
      profile.worker.evaluate(() => globalThis.__chromeBridgeOrphanDialogSession());
    const recovered = (snapshot) =>
      waitFor(() => snapshot().catch(() => null), Boolean, "recovery after the answer");

    // A named tab: the shared target neither sees the dialog nor moves to its tab.
    const click = { element: "Open alert", ref: refFor(a.page, "Open alert") };
    expect((await a.inTab("browser_click", click)).pageState).toBe("browser-dialog");
    await orphan();
    expect((await shared("browser_snapshot")).url).toBe(a.page.url);
    await expect(a.inTab("browser_snapshot")).rejects.toThrow(/interrupted/);
    await dialogs.at(-1).dismiss();
    await recovered(() => a.inTab("browser_snapshot"));
    expect(await dialogMarkers(profile.worker)).toEqual([]);

    // The shared target, with the single marker that extensions up to 0.6 stored.
    const page = await shared("browser_snapshot");
    await shared("browser_click", {
      element: "Open alert",
      ref: refFor(page, "Open alert"),
    });
    await orphan();
    await profile.worker.evaluate(async (tabId) => {
      const key = `retainedDialog:${tabId}`;
      const marker = (await chrome.storage.local.get(key))[key];
      delete marker.named;
      await chrome.storage.local.remove(key);
      await chrome.storage.local.set({ retainedDialog: marker });
      await chrome.storage.session.remove("targetTabId");
    }, target.id);
    await expect(shared("browser_press_key", { key: "x" })).rejects.toThrow(
      /browser dialog is open/,
    );
    await expect(shared("browser_snapshot")).rejects.toThrow(/interrupted/);
    await a.inTab("browser_snapshot");
    await dialogs.at(-1).dismiss();
    await recovered(() => shared("browser_snapshot"));
    expect(await dialogMarkers(profile.worker)).toEqual([]);
  });
});

test("a restarted server is not sent the answers of the one before", async () => {
  const port = await reserveLoopbackPort();
  const fixture = await startFixtureServer();
  const artifact = await prepareExtensionArtifact(`ws://127.0.0.1:${port}/extension`);
  let server = await startServer({ port });
  let profile;
  let client;
  const connect = async () => {
    client = await connectMcp(server.mcpUrl);
    const call = toolCaller(client, []);
    await waitFor(
      async () => successful(await call("browser_instances")),
      (items) => items.length === 1,
      "browser connection",
      40_000,
    );
    return async (name, args) => successful(await call(name, args));
  };
  try {
    profile = await launchProfile({
      artifactDir: artifact.artifactDir,
      userDataDir: artifact.profileDir("restart"),
      name: "restart",
    });
    let call = await connect();
    const tabs = [];
    for (let n = 0; n < 2; n += 1) {
      const url = `${fixture.baseUrl}/a`;
      tabs.push(await call("browser_tab_open", { url, active: false, set_target: false }));
    }
    const lost = call("browser_wait", { time: 9, tab_id: tabs[0].id }).catch(() => "lost");
    await new Promise((resolve) => setTimeout(resolve, 500));
    await client.close().catch(() => {});
    await server.close();
    expect(await lost).toBe("lost");
    server = await startServer({ port });
    call = await connect();
    // Runs while the first server's wait ends in the extension.
    await call("browser_wait", { time: 10, tab_id: tabs[1].id });
    expect((await call("browser_instances")).length).toBe(1);
  } finally {
    await client?.close().catch(() => {});
    await profile?.close().catch(() => {});
    await artifact.close().catch(() => {});
    await fixture.close().catch(() => {});
    await server.close().catch(() => {});
  }
});

test("one tab takes one operation at a time, and gives up when it stays busy", async () => {
  await withClients(async ({ a, b, fixture, shared, target }) => {
    const sameTab = (name, args = {}) => b.call(name, { ...args, tab_id: a.tabId });
    // Judged by the time it takes: the two answers may arrive in either order.
    const wait = a.inTab("browser_wait", { time: 2 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const started = Date.now();
    await sameTab("browser_snapshot");
    expect(Date.now() - started).toBeGreaterThan(1_500);
    await wait;
    await sameTab("browser_navigate", { url: `${fixture.baseUrl}/b` });
    await expect(
      a.inTab("browser_click", { element: "Update", ref: refFor(a.page, "Update") }),
    ).rejects.toThrow(/Stale aria-ref/);

    // An operation on the shared target waits for one that names its tab.
    const long = a.call("browser_wait", {
      time: 10,
      tab_id: target.id,
      video_filename: "long-wait.webm",
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(shared("browser_press_key", { key: "z" })).rejects.toThrow(
      /Busy: tab \d+ is in use by another operation. Nothing was sent/,
    );
    await long;
    expect((await shared("browser_snapshot")).snapshot).toContain("Key: ready");
  });
});

test("recordings queue, and closing a tab affects only that tab", async () => {
  await withClients(async ({ a, b, shared }) => {
    const [one, two, typed] = await Promise.all([
      a.inTab("browser_record_video", { filename: "one.webm", duration: 1 }),
      b.inTab("browser_record_video", { filename: "two.webm", duration: 1 }),
      shared("browser_press_key", { key: "k" }),
    ]);
    for (const recording of [one, two]) {
      expect(recording.frameCount).toBeGreaterThan(5);
      expect(recording.sizeBytes).toBeGreaterThan(0);
    }
    expect(typed).toBe("Pressed key k");

    // Closing waits for the operation in that tab.
    const wait = a.inTab("browser_wait", { time: 2 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const still = b.inTab("browser_wait", { time: 3 });
    const started = Date.now();
    await a.call("browser_tab_close", { tab_id: a.tabId });
    expect(Date.now() - started).toBeGreaterThan(1_500);
    await wait;
    await expect(a.inTab("browser_snapshot")).rejects.toThrow(/does not exist or was closed/);
    await expect(
      a.inTab("browser_navigate", { url: b.page.url }),
    ).rejects.toThrow(/does not exist or was closed/);
    await still;
  });
});

// Chrome discards background tabs to save memory. Whether the tab then gets a new
// ID depends on a Chrome feature, which Playwright turns off.
for (const [ids, args] of [
  ["new IDs", []],
  ["the same IDs", ["--enable-features=WebContentsDiscard"]],
]) {
  test(`a discarded tab stays the same tab (${ids})`, async () => {
    await withClients(
      async ({ a, fixture, profile, shared, target }) => {
        const discard = (tabId) =>
          profile.worker.evaluate(async (id) => (await chrome.tabs.discard(id)).id, tabId);
        const newIds = ids === "new IDs";
        const listed = async (tabId) =>
          (await shared("browser_tabs")).find((tab) => tab.id === tabId);

        const second = await discard(a.tabId);
        expect(second !== a.tabId).toBe(newIds);
        expect((await listed(second)).previousIds).toEqual(newIds ? [a.tabId] : undefined);
        await expect(
          a.inTab("browser_click", { element: "Update", ref: refFor(a.page, "Update") }),
        ).rejects.toThrow(/Stale aria-ref/);
        const page = await a.inTab("browser_snapshot");
        expect(page).toMatchObject({ url: a.page.url, tabId: second });
        const clicked = await a.inTab("browser_click", {
          element: "Update",
          ref: refFor(page, "Update"),
        });
        expect(clicked.snapshot).toContain("Updated A");

        // Again, and every ID it had still names it.
        let third = await discard(second);
        expect(new Set((await listed(third)).previousIds)).toEqual(
          new Set(newIds ? [a.tabId, second] : []),
        );
        for (const tabId of [a.tabId, second, third]) {
          const found = await a.call("browser_snapshot", { tab_id: tabId });
          expect(found).toMatchObject({ url: a.page.url, tabId: third });
        }

        // The shared target follows too.
        const targetId = await discard(target.id);
        expect((await listed(targetId)).targeted).toBe(true);
        const shown = await shared("browser_snapshot");
        expect(shown.url).toContain("/a");
        expect(shown.tabId).toBeUndefined();
        // Selecting a tab just as Chrome replaces it can store the earlier ID.
        await profile.worker.evaluate(
          (tabId) => chrome.storage.session.set({ targetTabId: tabId }),
          target.id,
        );
        expect((await shared("browser_snapshot")).url).toBe(shown.url);
        expect((await listed(targetId)).targeted).toBe(true);

        // Replaced in the middle of an operation: the tab is not taken for closed.
        if (newIds) {
          const wait = a.inTab("browser_wait", { time: 2 }).catch((error) => error.message);
          await new Promise((resolve) => setTimeout(resolve, 500));
          third = await discard(third);
          expect(await wait).toMatch(
            new RegExp(`Operation outcome unknown: .* now tab ${third}`),
          );
          expect((await a.inTab("browser_snapshot")).tabId).toBe(third);
        }

        // A page that loads slowly goes on loading while the caller comes back.
        await a.inTab("browser_navigate", { url: `${fixture.baseUrl}/timeout-a` });
        third = await discard(third);
        await expect(
          a.inTab("browser_record_video", { filename: "slow.webm", duration: 0.5 }),
        ).rejects.toThrow(/tool browser_record_video: Busy: tab \d+ is loading again/);
        expect((await a.inTab("browser_snapshot")).url).toContain("/timeout-a");

        // A closed tab is closed, whichever ID names it.
        await a.call("browser_tab_close", { tab_id: a.tabId });
        expect(await listed(third)).toBeUndefined();
        for (const tabId of [a.tabId, second, third]) {
          await expect(a.call("browser_snapshot", { tab_id: tabId })).rejects.toThrow(
            new RegExp(`Tab ${tabId} does not exist or was closed`),
          );
        }
        return { targetId };
      },
      { args },
    );
  });
}

test("a named tab carries the mark until it was unused for a while", async () => {
  await withClients(async ({ a, profile, shared, target }) => {
    const title = async (tabId) =>
      (await shared("browser_tabs")).find((tab) => tab.id === tabId).title;
    await waitFor(() => title(a.tabId), (t) => t.startsWith("◉ "), "in-use mark");
    expect(await title(target.id)).toMatch(/^◉ /);
    // The popup lists it beside the target.
    const popup = await profile.context.newPage();
    const [shownBefore] = (await shared("browser_tabs")).filter((tab) => tab.active);
    expect(shownBefore).toBeDefined();
    await popup.goto(new URL("popup.html", profile.worker.url()).href);
    await expect(popup.locator("#target")).toHaveText(
      new RegExp(`^(Target|Operating): .*\\(${target.id}\\)$`),
    );
    await expect(popup.locator("#tabs-in-use li")).toHaveCount(2);
    await expect(popup.locator("#tabs-in-use")).toContainText(`(${a.tabId})`);
    await popup.close();
    await profile.worker.evaluate(() => globalThis.__chromeBridgeSweepTabsInUse());
    expect(await title(a.tabId)).toMatch(/^◉ /);
    await profile.worker.evaluate(async (tabId) => {
      await chrome.storage.session.set({ [`inUse:${tabId}`]: Date.now() - 301_000 });
      await globalThis.__chromeBridgeSweepTabsInUse();
    }, a.tabId);
    await waitFor(() => title(a.tabId), (t) => !t.startsWith("◉ "), "mark removed");
    expect(await title(target.id)).toMatch(/^◉ /);

    // Showing a named tab does not make it the target.
    const [before] = (await shared("browser_tabs")).filter((tab) => tab.active);
    const shown = await a.call("browser_tab_activate", {
      tab_id: a.tabId,
      set_target: false,
    });
    expect(shown).toMatchObject({ active: true, targeted: false });
    await a.call("browser_tab_activate", { tab_id: before.id, set_target: false });
  });
});
