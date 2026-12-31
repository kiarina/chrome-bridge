// Checks named tabs in a Chrome with a window, branded Chrome by default, without
// Playwright: nothing emulates focus, answers dialogs, or turns off background
// throttling. It uses a temporary profile, a random port, and a temporary Downloads
// folder, never an everyday profile or port 8765. See docs/runbooks/development.md.
//
//   node apps/extension/e2e/windowed-check.mjs
//     CHROME=<executable>  SERVER=python|dart
//     OLD_EXTENSION=<unpacked 0.6.0>: update from it while a dialog is open
//     EXTENSION=<unpacked>: another build; one before 0.7 runs the first step only
//     MANUAL=<seconds>: a person types in the front tab while two agents work
//     ONLY=<regular expression over step names>  MARK_WAIT=1 (waits 5 minutes)
import { spawn } from "node:child_process";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  connectMcp,
  reserveLoopbackPort,
  startFixtureServer,
  startServer,
  toolCaller,
  toolText,
  toolValue,
  waitFor,
} from "./harness.js";

const extensionDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const DEFAULT_CHROME = {
  darwin: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  win32: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  linux: "/usr/bin/google-chrome",
}[process.platform];
const only = new RegExp(process.env.ONLY || ".");
process.env.CHROME_BRIDGE_E2E_SERVER = process.env.SERVER || "python";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const refFor = (page, name) => {
  const match = page.snapshot.match(
    new RegExp(`"${name}"[^\\n]*\\[ref=([^\\]]+)\\]`),
  );
  if (!match) throw new Error(`No ref for ${name}`);
  return match[1];
};
const median = (values) =>
  [...values].sort((a, b) => a - b)[values.length >> 1];

async function copyExtension(source, destination, port) {
  await mkdir(destination, { recursive: true });
  const { runtime } = JSON.parse(
    await readFile(path.join(extensionDir, "extension-files.json"), "utf8"),
  );
  if (source === extensionDir) {
    for (const file of runtime) {
      await mkdir(path.dirname(path.join(destination, file)), {
        recursive: true,
      });
      await cp(path.join(source, file), path.join(destination, file));
    }
  } else {
    await cp(source, destination, { recursive: true });
  }
  await writeFile(
    path.join(destination, "runtime-config.js"),
    `export const DEFAULT_SERVER_URL = "ws://127.0.0.1:${port}/extension";\n`,
  );
}

// Chrome over its debugging pipe: it can load an unpacked extension into branded
// Chrome, and opens no port.
async function launchChrome(profileDir) {
  const child = spawn(
    process.env.CHROME || DEFAULT_CHROME,
    [
      `--user-data-dir=${profileDir}`,
      "--remote-debugging-pipe",
      "--enable-unsafe-extension-debugging",
      "--no-first-run",
      "--no-default-browser-check",
      "--window-size=1280,1100",
      ...(process.env.CHROME_ARGS || "").split(" ").filter(Boolean),
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
  );
  const pending = new Map();
  const listeners = new Set();
  let next = 0;
  let buffer = "";
  child.stdio[4].setEncoding("utf8");
  child.stdio[4].on("data", (chunk) => {
    buffer += chunk;
    for (let end = buffer.indexOf("\0"); end >= 0; end = buffer.indexOf("\0")) {
      const message = JSON.parse(buffer.slice(0, end));
      buffer = buffer.slice(end + 1);
      if (message.id) pending.get(message.id)?.(message);
      else for (const listener of listeners) listener(message);
      pending.delete(message.id);
    }
  });
  child.stdio[3].on("error", () => {});
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      next += 1;
      const timer = setTimeout(
        () => reject(new Error(`${method} got no answer`)),
        30_000,
      );
      pending.set(next, ({ error, result }) => {
        clearTimeout(timer);
        if (error) reject(new Error(`${method}: ${error.message}`));
        else resolve(result);
      });
      child.stdio[3].write(
        `${JSON.stringify({ id: next, method, params, sessionId })}\0`,
      );
    });
  return {
    send,
    async close() {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      await send("Browser.close").catch(() => child.kill());
      await Promise.race([exited, sleep(8_000)]);
      if (child.exitCode === null) child.kill("SIGKILL");
    },
  };
}

const results = [];
const root = await mkdtemp(path.join(tmpdir(), "chrome-bridge-windowed-"));
const downloads = path.join(root, "downloads");
const loaded = path.join(root, "extension");
const profile = path.join(root, "profile");
const cleanups = [];
try {
  const port = await reserveLoopbackPort();
  const server = await startServer({ port });
  cleanups.push(() => server.close());
  const fixture = await startFixtureServer();
  cleanups.push(() => fixture.close());
  await mkdir(downloads);
  await mkdir(path.join(profile, "Default"), { recursive: true });
  await writeFile(
    path.join(profile, "Default/Preferences"),
    JSON.stringify({
      download: { default_directory: downloads, prompt_for_download: false },
    }),
  );
  const updating = Boolean(process.env.OLD_EXTENSION);
  await copyExtension(
    process.env.OLD_EXTENSION || process.env.EXTENSION
      ? path.resolve(process.env.OLD_EXTENSION || process.env.EXTENSION)
      : extensionDir,
    loaded,
    port,
  );
  const chrome = await launchChrome(profile);
  cleanups.unshift(() => chrome.close());
  const { product } = await chrome.send("Browser.getVersion");
  await chrome.send("Extensions.loadUnpacked", { path: loaded });

  const connect = async () => {
    const client = await connectMcp(server.mcpUrl);
    cleanups.unshift(() => client.close());
    const call = toolCaller(client, []);
    return async (name, args = {}) => {
      const result = await call(name, args);
      if (result.isError) throw new Error(toolText(result));
      return name === "browser_screenshot"
        ? result.content[0].data
        : toolValue(result);
    };
  };
  const [one, two, plain] = [await connect(), await connect(), await connect()];
  const connected = async (version) =>
    waitFor(
      () => plain("browser_instances"),
      (items) =>
        items.length === 1 &&
        (!version || items[0].extensionVersion === version),
      "extension connection",
      40_000,
    );
  const [{ extensionVersion }] = await connected();
  console.log(
    JSON.stringify({
      product,
      server: process.env.SERVER || "python",
      extensionVersion,
      platform: process.platform,
    }),
  );

  const step = async (name, run) => {
    if (!only.test(name)) return;
    const started = Date.now();
    let outcome;
    try {
      outcome = { ok: true, detail: await run() };
    } catch (error) {
      outcome = { ok: false, detail: String(error.message).slice(0, 700) };
    }
    results.push(outcome.ok);
    console.log(
      `${outcome.ok ? "PASS" : "FAIL"} ${name} [${Date.now() - started} ms] ${JSON.stringify(outcome.detail) ?? ""}`,
    );
  };
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  // A page only this check looks at, through the pipe and not the extension.
  const pageSession = async (urlPart) => {
    const { targetInfos } = await chrome.send("Target.getTargets");
    const { targetId } = targetInfos.find(
      (t) => t.type === "page" && t.url.includes(urlPart),
    );
    const { sessionId } = await chrome.send("Target.attachToTarget", {
      targetId,
      flatten: true,
    });
    return {
      targetId,
      send: (method, params) => chrome.send(method, params, sessionId),
      async evaluate(expression) {
        const { result, exceptionDetails } = await chrome.send(
          "Runtime.evaluate",
          { expression, returnByValue: true, awaitPromise: true },
          sessionId,
        );
        if (exceptionDetails)
          throw new Error(exceptionDetails.exception?.description);
        return result.value;
      },
      detach: () => chrome.send("Target.detachFromTarget", { sessionId }),
    };
  };
  const user = async (call, route) => {
    const tab = await call("browser_tab_open", {
      url: `${fixture.baseUrl}${route}`,
      active: false,
      set_target: false,
    });
    const inTab = (name, args = {}) => call(name, { ...args, tab_id: tab.id });
    const page = await inTab("browser_wait_for", { text: "Isolated fixture" });
    return { inTab, page, tabId: tab.id };
  };
  const click = (u, name, args = {}) =>
    u.inTab("browser_click", {
      element: name,
      ref: refFor(u.page, name),
      ...args,
    });
  const drag = (u) =>
    u.inTab("browser_drag", {
      startElement: "card",
      startRef: refFor(u.page, "Movable card"),
      endElement: "zone",
      endRef: refFor(u.page, "Drop zone"),
    });
  const type = async (u, letter, rounds) => {
    const times = { type: [], key: [], screenshot: [] };
    const timed = async (kind, run) => {
      const started = Date.now();
      await run();
      times[kind].push(Date.now() - started);
    };
    for (let round = 0; round < rounds; round += 1) {
      await timed("type", () =>
        u.inTab("browser_type", {
          element: "Name",
          ref: refFor(u.page, "Name"),
          text: letter,
          submit: false,
        }),
      );
      await timed("key", () => u.inTab("browser_press_key", { key: letter }));
      await timed("screenshot", () => u.inTab("browser_screenshot"));
    }
    const { snapshot } = await u.inTab("browser_snapshot");
    check(
      snapshot.includes(letter.repeat(rounds * 2)) &&
        snapshot.includes(`Key: ${letter}`),
      `Text of ${letter} was lost or mixed`,
    );
    return Object.fromEntries(
      Object.entries(times).map(([kind, values]) => [
        kind,
        { median: median(values), max: Math.max(...values) },
      ]),
    );
  };

  const namedTabs = async (showWindow) => {
    // The tab in front, where the person would be.
    await plain("browser_tab_open", {
      url: `${fixture.baseUrl}/a`,
      active: false,
    });
    const front = await pageSession("/form");
    await front.evaluate(
      `globalThis.seen={resize:0,blur:0,hidden:0,heights:[innerHeight]};
       addEventListener("resize",()=>{seen.resize++;seen.heights.push(innerHeight)});
       addEventListener("blur",()=>seen.blur++);
       document.addEventListener("visibilitychange",()=>seen.hidden++);
       document.querySelector("input[aria-label=Name]").focus();0`,
    );
    const activeTab = async () =>
      (await plain("browser_tabs")).find(
        (tab) => tab.active && tab.url.includes("/form"),
      );
    // Every step ends with the same tab in front, except where the check itself
    // changes it.
    const stays = (run) => async () => {
      const detail = await run();
      const inFront = (await plain("browser_tabs")).filter((tab) => tab.active);
      check(
        await activeTab(),
        `in front now: ${inFront.map((tab) => tab.url)}`,
      );
      return detail;
    };
    const [a, b] = await Promise.all([user(one, "/a"), user(two, "/b")]);

    if (process.env.MANUAL) {
      const seconds = Number(process.env.MANUAL);
      console.log(
        `Type in the window for ${seconds} seconds; two agents work behind it.`,
      );
      const end = Date.now() + seconds * 1_000;
      const failures = [];
      const work = async (u, letter) => {
        let rounds = 0;
        for (; Date.now() < end; rounds += 1) {
          try {
            await type(u, letter, 1);
            await drag(u);
            await click(u, "Update");
          } catch (error) {
            failures.push(error.message);
          }
        }
        return rounds;
      };
      const rounds = await Promise.all([work(a, "x"), work(b, "y")]);
      const seen = await front.evaluate(
        "({...seen,name:document.querySelector('input[aria-label=Name]').value})",
      );
      console.log(JSON.stringify({ rounds, failures, seen }));
      await front.detach();
      return;
    }

    await step(
      "two background tabs at once, keys going to the front tab",
      stays(async () => {
        let done = false;
        const typed = (async () => {
          let count = 0;
          while (!done) {
            for (const kind of ["keyDown", "keyUp"]) {
              await front.send("Input.dispatchKeyEvent", {
                type: kind,
                key: "h",
                code: "KeyH",
                windowsVirtualKeyCode: 72,
                ...(kind === "keyDown" ? { text: "h" } : {}),
              });
            }
            count += 1;
            await sleep(100);
          }
          return count;
        })();
        const times = await Promise.all([type(a, "x", 6), type(b, "y", 6)]);
        done = true;
        const count = await typed;
        const value = await front.evaluate(
          "document.querySelector('input[aria-label=Name]').value",
        );
        check(
          value === "h".repeat(count),
          `front tab got ${value.length} of ${count} keys`,
        );
        check(await activeTab(), "another tab came to the front");
        return { frontKeys: count, a: times[0], b: times[1] };
      }),
    );
    await step("debugging bar: size and focus of the front page", async () => {
      const seen = await front.evaluate(
        "({...seen,focused:document.hasFocus()})",
      );
      return seen;
    });
    await step(
      "drag in two tabs at once",
      stays(async () => {
        for (let round = 0; round < 3; round += 1) {
          const pages = await Promise.all([drag(a), drag(b)]);
          for (const page of pages)
            check(/Drop: completed/.test(page.snapshot), "no drop");
        }
      }),
    );
    await step(
      "drag in one tab while typing in the other",
      stays(async () => {
        const typing = type({ ...b, page: b.page }, "y", 0).then(() =>
          Promise.all([
            b.inTab("browser_press_key", { key: "w" }),
            click(b, "Update"),
          ]),
        );
        const [page] = await Promise.all([drag(a), typing]);
        check(/Drop: completed/.test(page.snapshot), "no drop");
        check(
          (await b.inTab("browser_snapshot")).snapshot.includes("Updated B"),
          "no click",
        );
      }),
    );
    await step(
      "downloads in two tabs, several from one site",
      stays(async () => {
        const get = (u, name) =>
          u.inTab("browser_download_file", {
            element: name,
            ref: refFor(u.page, name),
            timeout: 15,
          });
        for (let round = 0; round < 2; round += 1) {
          const [first, second] = await Promise.all([
            get(a, "Export report"),
            get(b, "Export delayed report"),
          ]);
          check(
            first.download.suggestedFilename === "report.csv",
            "wrong file in a",
          );
          check(
            second.download.suggestedFilename === "delayed.csv",
            "wrong file in b",
          );
        }
        return (await readdir(downloads)).sort();
      }),
    );
    await step(
      "recordings in two tabs",
      stays(async () => {
        const record = (u, name) =>
          u.inTab("browser_record_video", { filename: name, duration: 1 });
        const [first, second] = await Promise.all([
          record(a, "a.webm"),
          record(b, "b.webm"),
        ]);
        check(first.frameCount > 0 && second.frameCount > 0, "no frames");
        return [first.frameCount, second.frameCount];
      }),
    );
    await step(
      "dialog in one tab while the other works",
      stays(async () => {
        const dialog = await click(a, "Open confirm");
        check(dialog.pageState === "browser-dialog", "no dialog");
        const page = await click(b, "Update");
        check(
          page.snapshot.includes("Updated B"),
          "the other tab did not work",
        );
        check(await activeTab(), "the dialog brought its tab to the front");
        a.page = await a.inTab("browser_dialog_respond", {
          dialog_ref: dialog.dialog.ref,
          action: "accept",
        });
        check(a.page.snapshot.includes("Confirm result: true"), "not answered");
      }),
    );
    await step(
      "marks and popup",
      stays(async () => {
        const tabs = await plain("browser_tabs");
        for (const { tabId } of [a, b]) {
          check(
            tabs.find((tab) => tab.id === tabId).title.startsWith("◉ "),
            "no mark",
          );
        }
        const { targetInfos } = await chrome.send("Target.getTargets");
        const worker =
          targetInfos.find(
            (t) =>
              t.type === "service_worker" && t.title.includes("Chrome Bridge"),
          ) ??
          targetInfos.find(
            (t) =>
              t.type === "service_worker" && t.url.endsWith("/background.js"),
          );
        const { targetId } = await chrome.send("Target.createTarget", {
          url: new URL("popup.html", worker.url).href,
          background: true,
        });
        await sleep(800);
        const popup = await pageSession("popup.html");
        const text = await popup.evaluate("document.body.innerText");
        await popup.detach();
        await chrome.send("Target.closeTarget", { targetId });
        check(
          text.includes(`(${a.tabId})`) && text.includes(`(${b.tabId})`),
          text,
        );
        return text
          .split("\n")
          .filter((line) => /Target|In use|Operating/.test(line));
      }),
    );
    await step("DevTools open on one tab", async () => {
      const own = await pageSession("/b");
      await chrome.send("Target.openDevTools", { targetId: own.targetId });
      await own.detach();
      await sleep(2_000);
      await Promise.all([click(a, "Update"), click(b, "Update")]);
      await b.inTab("browser_screenshot");
      const { targetInfos } = await chrome.send("Target.getTargets");
      const cameToFront = !(await activeTab());
      // Opening DevTools shows their tab; bring the front tab back.
      await chrome.send("Target.activateTarget", { targetId: front.targetId });
      return {
        cameToFront,
        devtools: targetInfos.filter((t) => t.url.startsWith("devtools://"))
          .length,
      };
    });
    await step(
      "window minimized",
      stays(async () => {
        await showWindow("minimized");
        await sleep(1_500);
        try {
          const started = Date.now();
          await Promise.all(
            [a, b].map((u) => u.inTab("browser_press_key", { key: "m" })),
          );
          const keys = Date.now() - started;
          await Promise.all([a, b].map((u) => u.inTab("browser_screenshot")));
          return { keys, screenshots: Date.now() - started - keys };
        } finally {
          await showWindow("normal");
        }
      }),
    );
    await step("front tab at the end", async () => {
      check(await activeTab(), "another tab is in front");
      return front.evaluate("({...seen,focused:document.hasFocus()})");
    });
    if (process.env.MARK_WAIT) {
      await step("marks gone after 5 minutes", async () => {
        await sleep(330_000);
        const tabs = await plain("browser_tabs");
        for (const { tabId } of [a, b]) {
          const { title } = tabs.find((tab) => tab.id === tabId);
          check(!title.startsWith("◉ "), `still marked: ${title}`);
        }
      });
    }
    await front.detach();
  };

  if (updating) {
    await step(
      "update from the old extension while a dialog is open",
      async () => {
        const tab = await plain("browser_tab_open", {
          url: `${fixture.baseUrl}/a`,
          active: false,
        });
        const page = await plain("browser_wait_for", {
          text: "Isolated fixture",
        });
        // Stands for the person who answers: only a debugger attached before the
        // dialog opens can.
        const person = await pageSession("/a");
        await person.send("Page.enable");
        const dialog = await plain("browser_click", {
          element: "Open confirm",
          ref: refFor(page, "Open confirm"),
        });
        check(dialog.pageState === "browser-dialog", "no dialog");
        await rm(loaded, { recursive: true });
        await copyExtension(extensionDir, loaded, port);
        const { version } = JSON.parse(
          await readFile(path.join(loaded, "manifest.json"), "utf8"),
        );
        await chrome.send("Extensions.loadUnpacked", { path: loaded });
        await connected(version);
        const during = await plain("browser_snapshot").then(
          (state) => state.pageState ?? `page ${state.url}`,
          (error) => error.message,
        );
        const other = await user(one, "/b");
        await click(other, "Update");
        await person.send("Page.handleJavaScriptDialog", { accept: true });
        await person.detach();
        const after = await waitFor(
          () => plain("browser_snapshot").catch(() => null),
          Boolean,
          "recovery after the answer",
        );
        check(after.url.endsWith("/a"), "another page");
        const targeted = (await plain("browser_tabs")).find(
          (item) => item.targeted,
        )?.id;
        check(targeted === tab.id, "the target was lost");
        return { from: extensionVersion, to: version, during };
      },
    );
  } else {
    await plain("browser_tab_open", { url: `${fixture.baseUrl}/form` });
    const window = await pageSession("/form");
    const { windowId } = await chrome.send("Browser.getWindowForTarget", {
      targetId: window.targetId,
    });
    await window.detach();
    const showWindow = (windowState) =>
      chrome.send("Browser.setWindowBounds", {
        windowId,
        bounds: { windowState },
      });
    await step("one client in a background tab", async () => {
      const tab = await plain("browser_tab_open", {
        url: `${fixture.baseUrl}/b`,
        active: false,
      });
      await plain("browser_tab_select", { tab_id: tab.id });
      await plain("browser_wait_for", { text: "Isolated fixture" });
      const shots = [];
      const shoot = async () => {
        const started = Date.now();
        const answer = await plain("browser_screenshot").then(
          () => "ok",
          (error) => error.message,
        );
        shots.push(answer === "ok" ? Date.now() - started : answer);
      };
      for (let round = 0; round < 5; round += 1) await shoot();
      const recording = await plain("browser_record_video", {
        filename: "alone.webm",
        duration: 1,
      }).catch((error) => ({ frameCount: error.message }));
      await showWindow("minimized");
      await sleep(1_500);
      await shoot();
      await showWindow("normal");
      await plain("browser_tab_close", { tab_id: tab.id });
      return { shots, frameCount: recording.frameCount };
    });
    if (Number(extensionVersion.split(".")[1]) >= 7)
      await namedTabs(showWindow);
  }
} catch (error) {
  results.push(false);
  console.log("FAIL setup", error.stack);
} finally {
  for (const cleanup of cleanups) await cleanup().catch(() => {});
  await sleep(500);
  await rm(root, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 500,
  }).catch((error) => console.log("left", root, error.message));
}
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
