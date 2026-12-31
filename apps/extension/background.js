import {
  hasValidRequestId,
  validateExtensionInitialMessage,
  validateExtensionRuntimeMessage,
  validateServerMessage,
} from "./dist/protocol.js";
import {
  loadBrowserIdentity,
  shouldReconnectForIdentityChange,
} from "./identity.js";
import { connectionActionPresentation } from "./connection-ui.js";
import { serverIsReachable } from "./connection-probe.js";
import {
  boundCapture,
  openDebuggerSession,
  withDebuggerSession,
} from "./debugger-session.js";
import {
  observeTargetDownload,
  validateDownloadTimeout,
} from "./download.js";
import { BusyError, Lane, LaneMap } from "./lanes.js";
import { fitWithinMediaBounds } from "./media-sizing.js";
import {
  currentViewportScreenshotParams,
  OperationOutcomeUnknownError,
  recordTargetOperation,
  recordTargetVideo,
} from "./recording.js";
import { DEFAULT_SERVER_URL } from "./runtime-config.js";

const PROTOCOL_VERSION = 2;
const HEARTBEAT_INTERVAL_MS = 20_000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const RECONNECT_ALARM_NAME = "chrome-bridge-connection-retry";
const TARGET_TAB_KEY = "targetTabId";
const OPERATING_KEY_PREFIX = "operating:";
const IN_USE_KEY_PREFIX = "inUse:";
const IN_USE_ALARM_NAME = "chrome-bridge-tabs-in-use";
// How long a tab named by an operation keeps its title mark after the last one.
const IN_USE_MS = 5 * 60_000;
const SNAPSHOT_GENERATION_KEY = "snapshotGeneration";
const REF_EPOCH_KEY_PREFIX = "refEpoch:";
const REPLACED_TAB_KEY_PREFIX = "replacedTab:";
const RETAINED_DIALOG_KEY_PREFIX = "retainedDialog:";
// One browser-wide marker, as extensions up to 0.6 stored it.
const LEGACY_RETAINED_DIALOG_KEY = "retainedDialog";
const TAB_WAIT_MS = 10_000;
const UI_SYNC_WAIT_MS = 1_000;
const SCREENSHOT_TIMEOUT_MS = 10_000;
// Leaves the longest wait (10 s) within the 15 s a server gives a command.
const REVIVE_WAIT_MS = 4_000;
const CONTENT_RUNTIME_FILE = "dist/content-runtime.js";
const NAVIGATION_TIMEOUT_MS = 10_000;
const RECORDED_NAVIGATION_TIMEOUT_MS = 7_000;
const FILE_CHOOSER_TIMEOUT_MS = 3_000;
const FILE_INPUT_CHANGE_TIMEOUT_MS = 2_000;
const MAX_WAIT_SECONDS = 10;
const MAX_CONSOLE_ENTRIES = 100;
const CONSOLE_REPLAY_WAIT_MS = 100;
const ARIA_REF_PATTERN = /^s(\d+)e(\d+)$/;
const DIALOG_REF_PATTERN = /^s(\d+)d1$/;
const MODIFIER_BITS = { Alt: 1, Control: 2, Meta: 4, Shift: 8 };
const KEY_DEFINITIONS = {
  Alt: { key: "Alt", code: "AltLeft", keyCode: 18, location: 1 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", keyCode: 40 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", keyCode: 38 },
  Backspace: { key: "Backspace", code: "Backspace", keyCode: 8 },
  Control: { key: "Control", code: "ControlLeft", keyCode: 17, location: 1 },
  Delete: { key: "Delete", code: "Delete", keyCode: 46 },
  End: { key: "End", code: "End", keyCode: 35 },
  Enter: { key: "Enter", code: "Enter", keyCode: 13, text: "\r" },
  Escape: { key: "Escape", code: "Escape", keyCode: 27 },
  Home: { key: "Home", code: "Home", keyCode: 36 },
  Meta: { key: "Meta", code: "MetaLeft", keyCode: 91, location: 1 },
  PageDown: { key: "PageDown", code: "PageDown", keyCode: 34 },
  PageUp: { key: "PageUp", code: "PageUp", keyCode: 33 },
  Shift: { key: "Shift", code: "ShiftLeft", keyCode: 16, location: 1 },
  Space: { key: " ", code: "Space", keyCode: 32, text: " " },
  Tab: { key: "Tab", code: "Tab", keyCode: 9 },
};

let socket;
let heartbeatTimer;
let reconnectTimer;
let reconnectAttempt = 0;
let intentionallyDisconnected = false;
let connectPromise;
let snapshotGenerationQueue = Promise.resolve();
// Operations on the shared target run in arrival order; the operations of one
// tab run one at a time, whichever way they name it.
const sharedLane = new Lane();
const tabLanes = new LaneMap();
// Browser dialogs that hold their operation's debugger session, by tab.
const retainedDialogs = new Map();
let tabReplacements = Promise.resolve();

async function loadConfig() {
  const stored = await chrome.storage.local.get(["serverUrl"]);
  const { browserId, browserLabel } = await loadBrowserIdentity(
    chrome.storage.local,
  );
  return {
    serverUrl: stored.serverUrl || DEFAULT_SERVER_URL,
    browserId,
    browserLabel,
  };
}

async function setConnectionStatus(status, detail = "") {
  const action = connectionActionPresentation(status);
  await chrome.storage.local.set({
    connectionStatus: { status, detail, updatedAt: new Date().toISOString() },
  });
  await Promise.all([
    chrome.action.setIcon({ path: action.iconPath }),
    chrome.action.setTitle({ title: action.title }),
  ]);
}

async function getTargetTabId() {
  const stored = await chrome.storage.session.get(TARGET_TAB_KEY);
  const tabId = stored[TARGET_TAB_KEY];
  if (!Number.isInteger(tabId)) {
    return null;
  }
  try {
    await chrome.tabs.get(tabId);
    return tabId;
  } catch {
    // Written while Chrome replaced the tab: follow it once, and store that.
    const current = await currentTabId(tabId);
    if (current !== tabId && (await tabExists(current))) {
      await chrome.storage.session.set({ [TARGET_TAB_KEY]: current });
      return current;
    }
    await chrome.storage.session.remove([
      TARGET_TAB_KEY,
      refEpochKey(tabId),
      operatingKey(tabId),
    ]);
    return null;
  }
}

async function tabExists(tabId) {
  try {
    await chrome.tabs.get(tabId);
    return true;
  } catch {
    return false;
  }
}

async function setTargetTabId(tabId) {
  const previousTabId = await getTargetTabId();
  const tab = await chrome.tabs.get(requireTabId(tabId));
  // Each tab keeps its refs (and its content runtime its ref state) until its
  // document changes, so switching away and back needs no new snapshot.
  await chrome.storage.session.set({ [TARGET_TAB_KEY]: tab.id });
  if (previousTabId !== null && previousTabId !== tab.id) {
    await syncAgentUiForTab(previousTabId);
  }
  await syncAgentUiForTab(tab.id);
  return tab;
}

async function clearTargetTabIfClosed(tabId) {
  const stored = await chrome.storage.session.get(TARGET_TAB_KEY);
  if (stored[TARGET_TAB_KEY] === tabId) {
    await chrome.storage.session.remove(TARGET_TAB_KEY);
  }
}

async function setTargetTabIfUnset(tabId) {
  if ((await getTargetTabId()) !== null) return null;
  return setTargetTabId(tabId);
}

async function ensureNavigationTarget() {
  if ((await getTargetTabId()) !== null) return;
  const tab = await chrome.tabs.create({ url: "about:blank", active: false });
  await setTargetTabId(tab.id);
}

// Chrome may give a tab a new ID, for example when it discards the tab to save
// memory (depending on its version). The tab keeps what belongs to it, and its
// earlier IDs keep naming it until it is closed.
function replacedTabKey(tabId) {
  return `${REPLACED_TAB_KEY_PREFIX}${tabId}`;
}

async function getReplacedTabs() {
  const stored = await chrome.storage.session.get(null);
  return Object.entries(stored)
    .filter(([key]) => key.startsWith(REPLACED_TAB_KEY_PREFIX))
    .map(([key, tabId]) => ({
      previousId: Number(key.slice(REPLACED_TAB_KEY_PREFIX.length)),
      tabId,
    }));
}

function handleTabReplaced(tabId, previousId) {
  const replaced = tabReplacements.then(async () => {
    const stored = await chrome.storage.session.get([
      TARGET_TAB_KEY,
      inUseKey(previousId),
    ]);
    const next = { [replacedTabKey(previousId)]: tabId };
    for (const earlier of await getReplacedTabs()) {
      if (earlier.tabId === previousId) {
        next[replacedTabKey(earlier.previousId)] = tabId;
      }
    }
    if (stored[TARGET_TAB_KEY] === previousId) next[TARGET_TAB_KEY] = tabId;
    if (stored[inUseKey(previousId)]) {
      next[inUseKey(tabId)] = stored[inUseKey(previousId)];
    }
    await chrome.storage.session.set(next);
    await chrome.storage.session.remove([
      inUseKey(previousId),
      operatingKey(previousId),
      refEpochKey(previousId),
    ]);
    await discardRetainedDialog(previousId);
  });
  tabReplacements = replaced.catch(() => {});
  return replaced;
}

// The ID a tab has now, given any ID it had.
async function currentTabId(tabId) {
  await tabReplacements;
  const key = replacedTabKey(requireTabId(tabId));
  return (await chrome.storage.session.get(key))[key] ?? tabId;
}

async function forgetReplacedTab(tabId) {
  await tabReplacements;
  await chrome.storage.session.remove(
    (await getReplacedTabs())
      .filter((replaced) => replaced.tabId === tabId)
      .map(({ previousId }) => replacedTabKey(previousId)),
  );
}

async function handleTabRemoved(tabId) {
  await forgetReplacedTab(tabId);
  await clearRefEpoch(tabId);
  await chrome.storage.session.remove([operatingKey(tabId), inUseKey(tabId)]);
  await clearTargetTabIfClosed(tabId);
  await discardRetainedDialog(tabId);
}

function operatingKey(tabId) {
  return `${OPERATING_KEY_PREFIX}${tabId}`;
}

function inUseKey(tabId) {
  return `${IN_USE_KEY_PREFIX}${tabId}`;
}

async function agentUiStateForTab(tabId) {
  const stored = await chrome.storage.session.get([
    TARGET_TAB_KEY,
    operatingKey(tabId),
    inUseKey(tabId),
  ]);
  if (stored[operatingKey(tabId)]) return "operating";
  return stored[TARGET_TAB_KEY] === tabId || isInUse(stored[inUseKey(tabId)])
    ? "target"
    : "off";
}

function isInUse(lastUsedAt) {
  return Number.isFinite(lastUsedAt) && Date.now() - lastUsedAt < IN_USE_MS;
}

async function markInUse(tabId) {
  await chrome.storage.session.set({ [inUseKey(tabId)]: Date.now() });
  if (!(await chrome.alarms.get(IN_USE_ALARM_NAME))) {
    await chrome.alarms.create(IN_USE_ALARM_NAME, { when: Date.now() + IN_USE_MS });
  }
}

// Takes the marks off the tabs nothing used for a while.
async function sweepTabsInUse() {
  const stored = await chrome.storage.session.get(null);
  let nextExpiry = Infinity;
  for (const [key, lastUsedAt] of Object.entries(stored)) {
    if (!key.startsWith(IN_USE_KEY_PREFIX)) continue;
    if (isInUse(lastUsedAt)) {
      nextExpiry = Math.min(nextExpiry, lastUsedAt + IN_USE_MS);
      continue;
    }
    await chrome.storage.session.remove(key);
    await syncAgentUiForTab(Number(key.slice(IN_USE_KEY_PREFIX.length)));
  }
  if (Number.isFinite(nextExpiry)) {
    await chrome.alarms.create(IN_USE_ALARM_NAME, { when: nextExpiry });
  }
}

// Shows a tab's state in it. A page that does not answer (its own alert is open)
// gets the state when it answers again; no operation waits for that.
async function syncAgentUiForTab(tabId) {
  // Shown when the dialog is gone.
  if (retainedDialogs.has(tabId)) return;
  await Promise.race([showAgentUiState(tabId), waitMilliseconds(UI_SYNC_WAIT_MS)]);
}

async function showAgentUiState(tabId) {
  let tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    return;
  }
  if (!contentRuntimeUrl(tab) || tab.status !== "complete") return;
  try {
    await ensureContentRuntime(tabId);
    await sendContentMessage(tabId, {
      type: "chrome-bridge.ui.setState",
      state: await agentUiStateForTab(tabId),
    });
  } catch {
    // Restricted and unloading pages use the popup as their status fallback.
  }
}

async function beginOperating({ tabId, named }) {
  if (named) await markInUse(tabId);
  await chrome.storage.session.set({ [operatingKey(tabId)]: true });
  await syncAgentUiForTab(tabId);
}

async function finishOperating({ tabId, named }, syncUi = true) {
  if (named) await markInUse(tabId);
  await chrome.storage.session.remove(operatingKey(tabId));
  if (!syncUi) return;
  await syncAgentUiForTab(tabId);
  const currentTargetTabId = await getTargetTabId();
  if (currentTargetTabId !== null && currentTargetTabId !== tabId) {
    await syncAgentUiForTab(currentTargetTabId);
  }
}

async function recoverAgentUiState() {
  const stored = await chrome.storage.session.get(null);
  await chrome.storage.session.remove(
    Object.keys(stored).filter((key) => key.startsWith(OPERATING_KEY_PREFIX)),
  );
  const targetTabId = await getTargetTabId();
  if (targetTabId !== null) await syncAgentUiForTab(targetTabId);
}

// A tab's current ref epoch: the generation of the first snapshot of its
// document. Refs (`s<epoch>e<id>`) of the tab are current while it is stored;
// epochs are unique across tabs, so a ref is never current for another tab.
// One key per tab, so clearing one tab never races with storing another.
function refEpochKey(tabId) {
  return `${REF_EPOCH_KEY_PREFIX}${tabId}`;
}

async function clearRefEpoch(tabId) {
  await chrome.storage.session.remove(refEpochKey(tabId));
}

async function getRefEpoch(tabId) {
  const key = refEpochKey(tabId);
  const epoch = (await chrome.storage.session.get(key))[key];
  return Number.isSafeInteger(epoch) ? epoch : null;
}

async function requireCurrentAriaRef(tabId, ref) {
  if (typeof ref !== "string") {
    throw new Error("aria-ref must be a string returned by browser_snapshot");
  }
  const match = ARIA_REF_PATTERN.exec(ref);
  if (!match) {
    throw new Error(`Invalid aria-ref: ${ref}`);
  }

  const epoch = await getRefEpoch(tabId);
  if (epoch === null) {
    throw new Error(
      `Stale aria-ref: ${ref}. Call browser_snapshot to get current refs.`,
    );
  }
  if (epoch !== Number(match[1])) {
    throw new Error(`Stale aria-ref: ${ref}`);
  }
}

function nextSnapshotGeneration() {
  const next = snapshotGenerationQueue.then(async () => {
    const stored = await chrome.storage.session.get(SNAPSHOT_GENERATION_KEY);
    const previous = stored[SNAPSHOT_GENERATION_KEY];
    if (previous === Number.MAX_SAFE_INTEGER) {
      throw new Error("Snapshot generation space is exhausted");
    }
    const generation = Number.isSafeInteger(previous) ? previous + 1 : 1;
    await chrome.storage.session.set({ [SNAPSHOT_GENERATION_KEY]: generation });
    return generation;
  });
  snapshotGenerationQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

// The page an operation works on, decided once when it starts.
//   tabId     its tab
//   named     whether the command named the tab; otherwise it is the shared
//             target, and the operation fails when the target changes
//   deadline  until when it may wait for something another operation uses
async function sharedPage({ ensureTarget, deadline }) {
  if (ensureTarget) await ensureNavigationTarget();
  const tabId = await getTargetTabId();
  if (tabId === null) {
    throw new Error(
      "Target tab is not selected. Call browser_tab_select with a tab ID first.",
    );
  }
  return { tabId, named: false, deadline };
}

async function namedPage(namedTabId) {
  const tabId = await currentTabId(namedTabId);
  await requireTab(tabId, namedTabId);
  return { tabId, named: true, deadline: Date.now() + TAB_WAIT_MS };
}

async function requireTab(tabId, namedTabId = tabId) {
  try {
    await chrome.tabs.get(requireTabId(tabId));
  } catch {
    throw new Error(
      `Tab ${namedTabId} does not exist or was closed. Call browser_tabs for the current tabs.`,
    );
  }
}

async function runPageOperation(
  params,
  operation,
  { ensureTarget = false } = {},
) {
  if (params.tabId !== undefined) {
    return runInTab(await namedPage(params.tabId), operation);
  }
  // One limit for both queues: an operation its caller gave up on must not run.
  const deadline = Date.now() + TAB_WAIT_MS;
  const release = await sharedLane.acquire("the target tab", deadline);
  try {
    // With no target (an extension reload clears it) the dialog left behind
    // still has to be answered or recovered first.
    if ((await sharedDialogTabId()) !== null) throw new DialogOpenError();
    return await runInTab(await sharedPage({ ensureTarget, deadline }), operation);
  } finally {
    release();
  }
}

// Chrome discards background tabs to save memory. Their page is gone, so it is
// loaded again, as when the person returns to the tab. A page that takes long
// goes on loading while the caller is told to come back.
async function reviveDiscardedTab(tabId) {
  if (!(await chrome.tabs.get(tabId)).discarded) return;
  await clearRefEpoch(tabId);
  await chrome.tabs.reload(tabId);
  const deadline = Date.now() + REVIVE_WAIT_MS;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.discarded && tab.status === "complete") return;
    await waitMilliseconds(100);
  }
  throw new BusyError(
    `tab ${tabId}`,
    "is loading again, because Chrome had discarded it to save memory. Nothing was sent; try again shortly.",
  );
}

async function runInTab(page, operation) {
  const { tabId } = page;
  const outcome = await tabLanes.run(tabId, `tab ${tabId}`, page.deadline, async () => {
    // Replaced while this operation waited: it belongs in the new ID's lane.
    if ((await currentTabId(tabId)) !== tabId) return null;
    if (await hasRetainedDialog(tabId)) throw new DialogOpenError();
    await beginOperating(page);
    try {
      await reviveDiscardedTab(tabId);
      return { result: await operation(page) };
    } catch (error) {
      const current = await currentTabId(tabId);
      if (current === tabId) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Operation outcome unknown: Chrome replaced the tab during the operation; it is now tab ${current}. Its page is loaded again by the next operation. (${detail})`,
      );
    } finally {
      await finishOperating(page, !retainedDialogs.has(tabId));
    }
  });
  if (outcome) return outcome.result;
  return runInTab({ ...page, tabId: await currentTabId(tabId) }, operation);
}

class DialogOpenError extends Error {
  constructor() {
    super(
      "A browser dialog is open. Call browser_snapshot and browser_dialog_respond before another page action.",
    );
    this.name = "DialogOpenError";
  }
}

function retainedDialogKey(tabId) {
  return `${RETAINED_DIALOG_KEY_PREFIX}${tabId}`;
}

function isRetainedDialogMarker(marker) {
  return (
    Boolean(marker) &&
    Number.isInteger(marker.tabId) &&
    marker.state?.pageState === "browser-dialog"
  );
}

async function getRetainedDialogMarkers() {
  const stored = await chrome.storage.local.get(null);
  return Object.entries(stored)
    .filter(
      ([key, marker]) =>
        (key === LEGACY_RETAINED_DIALOG_KEY ||
          key.startsWith(RETAINED_DIALOG_KEY_PREFIX)) &&
        isRetainedDialogMarker(marker),
    )
    .map(([, marker]) => marker);
}

async function getRetainedDialogMarker(tabId) {
  const markers = await getRetainedDialogMarkers();
  return markers.find((marker) => marker.tabId === tabId) ?? null;
}

async function hasRetainedDialog(tabId) {
  return (
    retainedDialogs.has(tabId) || (await getRetainedDialogMarker(tabId)) !== null
  );
}

// The tab whose dialog stands in front of the shared target, or null.
async function sharedDialogTabId() {
  const targetTabId = await getTargetTabId();
  if (targetTabId !== null) {
    return (await hasRetainedDialog(targetTabId)) ? targetTabId : null;
  }
  // The dialog of an operation that named its tab is not the target's.
  const marker = (await getRetainedDialogMarkers()).find(({ named }) => !named);
  return marker?.tabId ?? null;
}

async function persistRetainedDialogOperation(held, status = "active", reason) {
  const { tabId, named } = held.page;
  await chrome.storage.local.set({
    [retainedDialogKey(tabId)]: {
      tabId,
      named,
      state: held.state,
      status,
      ...(reason ? { reason } : {}),
    },
  });
}

async function clearRetainedDialogMarker(tabId) {
  await chrome.storage.local.remove(retainedDialogKey(tabId));
  const legacy = (await chrome.storage.local.get(LEGACY_RETAINED_DIALOG_KEY))[
    LEGACY_RETAINED_DIALOG_KEY
  ];
  if (legacy?.tabId === tabId) {
    await chrome.storage.local.remove(LEGACY_RETAINED_DIALOG_KEY);
  }
}

async function clearAllRetainedDialogMarkers() {
  const stored = await chrome.storage.local.get(null);
  await chrome.storage.local.remove(
    Object.keys(stored).filter(
      (key) =>
        key === LEGACY_RETAINED_DIALOG_KEY ||
        key.startsWith(RETAINED_DIALOG_KEY_PREFIX),
    ),
  );
}

// Forgets the dialog of a closed tab.
async function discardRetainedDialog(tabId) {
  const held = retainedDialogs.get(tabId);
  if (held) {
    retainedDialogs.delete(tabId);
    held.observer.cleanup();
    await held.session.close();
  }
  await clearRetainedDialogMarker(tabId);
}

function forgetRetainedDialog(held) {
  if (held && retainedDialogs.get(held.page.tabId) === held) {
    retainedDialogs.delete(held.page.tabId);
  }
}

async function contentRuntimeResponds(tabId, timeoutMs = 500) {
  let timeout;
  try {
    return await Promise.race([
      ensureContentRuntime(tabId).then(() => true, () => false),
      new Promise((resolve) => {
        timeout = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

// The open dialog of a tab, or the tab's page once an interrupted dialog is gone.
// Null when neither is left.
async function retainedDialogState(tabId) {
  const held = retainedDialogs.get(tabId);
  if (held?.responding) {
    throw new BusyError(`browser dialog ${held.state.dialog.ref}`);
  }
  if (held && !held.terminalError) return held.state;
  const stored = await getRetainedDialogMarker(tabId);
  if (!stored && !held) return null;
  const marker = stored || {
    tabId,
    named: held.page.named,
    state: held.state,
    status: "interrupted",
  };
  return recoverInterruptedDialogState(marker, held);
}

async function recoverInterruptedDialogState(marker, liveOperation) {
  let tabExists = true;
  try {
    await chrome.tabs.get(marker.tabId);
  } catch {
    tabExists = false;
  }
  if (!tabExists) {
    forgetRetainedDialog(liveOperation);
    await clearRetainedDialogMarker(marker.tabId);
    throw new Error("The target tab closed after its browser dialog session ended");
  }
  if (!(await contentRuntimeResponds(marker.tabId))) {
    const reason = marker.reason ? ` (${marker.reason})` : "";
    throw new Error(
      `Browser dialog response session was interrupted${reason}. Answer the dialog manually or close its target tab, then call browser_snapshot again.`,
    );
  }
  forgetRetainedDialog(liveOperation);
  liveOperation?.observer.cleanup();
  await clearRetainedDialogMarker(marker.tabId);
  // An extension reload cleared the target the operation ran on.
  if (!marker.named) await setTargetTabIfUnset(marker.tabId);
  return captureSnapshot(await namedPage(marker.tabId));
}

function matchesDebuggee(source, debuggee) {
  return (
    (debuggee.targetId && source.targetId === debuggee.targetId) ||
    (debuggee.tabId && source.tabId === debuggee.tabId)
  );
}

function observeJavaScriptDialogs(session) {
  const openings = [];
  const openingWaiters = [];
  let lastOpenEntry;
  let resolveDetached;
  const detached = new Promise((resolve) => {
    resolveDetached = resolve;
  });
  const onEvent = (source, method, params) => {
    if (!matchesDebuggee(source, session.debuggee)) return;
    if (method === "Page.javascriptDialogOpening") {
      let resolveClosed;
      const entry = {
        params,
        closed: new Promise((resolve) => {
          resolveClosed = resolve;
        }),
        resolveClosed,
      };
      lastOpenEntry = entry;
      const waiter = openingWaiters.shift();
      if (waiter) waiter(entry);
      else openings.push(entry);
    } else if (method === "Page.javascriptDialogClosed" && lastOpenEntry) {
      lastOpenEntry.resolveClosed(params);
      lastOpenEntry = undefined;
    }
  };
  const onDetach = (source, reason) => {
    if (matchesDebuggee(source, session.debuggee)) resolveDetached(reason);
  };
  chrome.debugger.onEvent.addListener(onEvent);
  chrome.debugger.onDetach.addListener(onDetach);
  return {
    detached,
    nextOpening() {
      if (openings.length) return Promise.resolve(openings.shift());
      return new Promise((resolve) => openingWaiters.push(resolve));
    },
    cleanup() {
      chrome.debugger.onEvent.removeListener(onEvent);
      chrome.debugger.onDetach.removeListener(onDetach);
    },
  };
}

function normalizedOutcome(promise) {
  return promise.then(
    (value) => ({ kind: "operation", ok: true, value }),
    (error) => ({ kind: "operation", ok: false, error }),
  );
}

async function dialogSnapshot(tabId, entry) {
  await clearRefEpoch(tabId);
  const generation = await nextSnapshotGeneration();
  const tab = await chrome.tabs.get(tabId);
  const type = entry.params?.type;
  const actions = type === "alert" ? ["accept"] : ["accept", "dismiss"];
  return {
    pageState: "browser-dialog",
    generation,
    url: typeof entry.params?.url === "string" ? entry.params.url : tab.url || "",
    title: tab.title || "",
    dialog: {
      type,
      message: typeof entry.params?.message === "string" ? entry.params.message : "",
      defaultPrompt:
        typeof entry.params?.defaultPrompt === "string"
          ? entry.params.defaultPrompt
          : "",
      ref: `s${generation}d1`,
      actions,
    },
  };
}

async function closeRetainedDialogOperation(held) {
  held.observer.cleanup();
  try {
    await held.session.run(
      (debuggee) => chrome.debugger.sendCommand(debuggee, "Page.disable"),
      { emulateFocus: false },
    );
  } catch {
    // Target closure, navigation, or external detach can disable Page first.
  }
  await held.session.close();
  forgetRetainedDialog(held);
  await clearRetainedDialogMarker(held.page.tabId);
  await syncAgentUiForTab(held.page.tabId);
}

function watchManualDialogResponse(held, entry) {
  void entry.closed.then(async () => {
    await Promise.resolve();
    if (
      retainedDialogs.get(held.page.tabId) !== held ||
      held.entry !== entry ||
      held.responding
    ) {
      return;
    }
    try {
      await advanceRetainedDialogOperation(held);
    } catch (error) {
      held.terminalError = error;
      await closeRetainedDialogOperation(held);
    }
  });
}

function watchRetainedDebuggerDetach(held) {
  void held.observer.detached.then(async (reason) => {
    if (retainedDialogs.get(held.page.tabId) !== held) return;
    held.terminalError = new Error(
      `Browser dialog debugger session detached: ${reason}`,
    );
    await persistRetainedDialogOperation(held, "interrupted", reason || "unknown");
    held.observer.cleanup();
    await held.session.close();
  });
}

async function advanceRetainedDialogOperation(held) {
  const outcome = await Promise.race([
    held.operationOutcome,
    held.observer.nextOpening().then((entry) => ({ kind: "dialog", entry })),
  ]);
  if (outcome.kind === "dialog") {
    held.entry = outcome.entry;
    held.state = await dialogSnapshot(held.page.tabId, outcome.entry);
    await persistRetainedDialogOperation(held);
    watchManualDialogResponse(held, outcome.entry);
    return held.state;
  }
  if (!outcome.ok) {
    await closeRetainedDialogOperation(held);
    throw outcome.error;
  }
  const operationResult = outcome.value;
  await closeRetainedDialogOperation(held);
  if (
    operationResult &&
    typeof operationResult === "object" &&
    operationResult.operation &&
    operationResult.recording
  ) {
    const operationState = operationResult.operation;
    if (
      Number.isSafeInteger(operationState.generation) &&
      typeof operationState.snapshot === "string"
    ) {
      return { ...operationState, recording: operationResult.recording };
    }
    return {
      ...(await captureSnapshot(held.page)),
      recording: operationResult.recording,
    };
  }
  if (
    operationResult &&
    typeof operationResult === "object" &&
    operationResult.download &&
    operationResult.snapshot
  ) {
    return {
      ...operationResult.snapshot,
      download: operationResult.download,
    };
  }
  if (
    operationResult &&
    typeof operationResult === "object" &&
    Number.isSafeInteger(operationResult.generation) &&
    typeof operationResult.snapshot === "string"
  ) {
    return operationResult;
  }
  return captureSnapshot(held.page);
}

async function runDialogAware(page, operation) {
  const { tabId } = page;
  const session = await openDebuggerSession(tabId);
  const observer = observeJavaScriptDialogs(session);
  try {
    await session.run(
      (debuggee) => chrome.debugger.sendCommand(debuggee, "Page.enable"),
      { emulateFocus: false },
    );
    const operationOutcome = normalizedOutcome(operation(session));
    const outcome = await Promise.race([
      operationOutcome,
      observer.nextOpening().then((entry) => ({ kind: "dialog", entry })),
    ]);
    if (outcome.kind === "operation") {
      if (!outcome.ok) throw outcome.error;
      return outcome.value;
    }
    const held = {
      page,
      session,
      observer,
      operationOutcome,
      entry: outcome.entry,
      state: await dialogSnapshot(tabId, outcome.entry),
      responding: false,
      terminalError: undefined,
    };
    retainedDialogs.set(tabId, held);
    await persistRetainedDialogOperation(held);
    watchManualDialogResponse(held, outcome.entry);
    watchRetainedDebuggerDetach(held);
    return held.state;
  } catch (error) {
    observer.cleanup();
    await session.close();
    throw error;
  } finally {
    if (retainedDialogs.get(tabId)?.session !== session) {
      observer.cleanup();
      try {
        await session.run(
          (debuggee) => chrome.debugger.sendCommand(debuggee, "Page.disable"),
          { emulateFocus: false },
        );
      } catch {
        // Best-effort Page cleanup before the command-scoped session closes.
      }
      await session.close();
    }
  }
}

async function respondToBrowserDialog(params) {
  const tabId =
    params.tabId === undefined ? undefined : await currentTabId(params.tabId);
  if (retainedDialogs.size === 0) throw new Error("No browser dialog is open");
  if (typeof params.dialogRef !== "string") {
    throw new Error("dialog_ref must be returned by browser_snapshot");
  }
  // A dialog ref is unique in the browser, so it finds its own tab.
  const held = DIALOG_REF_PATTERN.test(params.dialogRef)
    ? [...retainedDialogs.values()].find(
        ({ page, state }) =>
          state.dialog.ref === params.dialogRef &&
          (tabId === undefined || page.tabId === tabId),
      )
    : undefined;
  if (!held) throw new Error(`Stale browser dialog ref: ${params.dialogRef}`);
  if (held.terminalError) throw held.terminalError;
  if (held.responding) {
    throw new BusyError(`browser dialog ${params.dialogRef}`);
  }
  if (!held.state.dialog.actions.includes(params.action)) {
    throw new Error(
      `${params.action} is not valid for a ${held.state.dialog.type} dialog`,
    );
  }
  if (
    params.promptText !== undefined &&
    !(held.state.dialog.type === "prompt" && params.action === "accept")
  ) {
    throw new Error("prompt_text is valid only when accepting a prompt dialog");
  }
  held.responding = true;
  try {
    await chrome.debugger.sendCommand(
      held.session.debuggee,
      "Page.handleJavaScriptDialog",
      {
        accept: params.action === "accept",
        ...(params.promptText === undefined
          ? {}
          : { promptText: params.promptText }),
      },
    );
    await held.entry.closed;
    return await advanceRetainedDialogOperation(held);
  } catch (error) {
    if (retainedDialogs.get(held.page.tabId) !== held) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    const interrupted = new Error(
      `Browser dialog debugger session is unavailable: ${detail}`,
    );
    held.terminalError = interrupted;
    await persistRetainedDialogOperation(held, "interrupted", detail);
    held.observer.cleanup();
    await held.session.close();
    throw interrupted;
  } finally {
    held.responding = false;
  }
}

async function runOptionallyRecorded(page, params, operation, session) {
  if (params.videoFilename === undefined) return operation(session);
  try {
    await requirePage(page);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Recording did not start: ${detail}. The operation was not run.`,
    );
  }
  return recordTargetOperation({
    tabId: page.tabId,
    filename: params.videoFilename,
    session,
    deadline: page.deadline,
    operation: async (session, captureOperationFrame) => {
      await requirePage(page);
      return runWithRecordedOutcome(page, () =>
        operation(session, captureOperationFrame),
      );
    },
  });
}

function contentRuntimeUrl(tab) {
  let url;
  try {
    url = new URL(tab.pendingUrl || tab.url || "");
  } catch {
    return null;
  }
  return ["http:", "https:"].includes(url.protocol) ? url : null;
}

async function waitForContentRuntimeTab(
  tabId,
  deadline = Date.now() + NAVIGATION_TIMEOUT_MS,
) {
  while (true) {
    const tab = await chrome.tabs.get(tabId);
    const url = contentRuntimeUrl(tab);
    if (url && tab.status === "complete") {
      return tab;
    }
    if (!url && tab.status === "complete") {
      throw new Error(
        "Content runtime is unavailable for this target. Select an HTTP(S) tab.",
      );
    }
    if (Date.now() >= deadline) {
      throw new Error(
        "Content runtime is unavailable because the target did not finish loading",
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

class NavigationDeadlineError extends Error {
  constructor(timeoutMs) {
    super(
      `Target navigation did not complete within ${timeoutMs / 1_000} seconds`,
    );
    this.name = "NavigationDeadlineError";
  }
}

function beforeNavigationDeadline(promise, deadline, timeoutMs) {
  const remainingMs = Math.max(0, deadline - Date.now());
  let timeout;
  const expired = new Promise((_, reject) => {
    timeout = setTimeout(
      () => reject(new NavigationDeadlineError(timeoutMs)),
      remainingMs,
    );
  });
  return Promise.race([promise, expired]).finally(() => clearTimeout(timeout));
}

async function stopTimedOutNavigation(tabId) {
  try {
    await chrome.tabs.stop(tabId);
  } catch {
    // Target change or tab closure can make the best-effort stop unnecessary.
  }
}

// Fails when the operation's page is no longer the one it started on.
async function requirePage(page) {
  if (page.named) {
    await requireTab(page.tabId);
    return;
  }
  if ((await getTargetTabId()) !== page.tabId) {
    throw new Error(
      "Target tab changed while the page operation was waiting to run",
    );
  }
}

async function pageWasLost(page) {
  try {
    await requirePage(page);
    await requireTab(page.tabId);
    return false;
  } catch {
    return true;
  }
}

async function runWithRecordedOutcome(page, operation) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof NavigationDeadlineError || (await pageWasLost(page))) {
      throw new OperationOutcomeUnknownError(error);
    }
    throw error;
  }
}

async function sendContentMessage(tabId, message) {
  const response = await chrome.tabs.sendMessage(tabId, message);
  if (!response || response.ok !== true) {
    throw new Error(
      response?.error || "Content runtime returned an invalid response",
    );
  }
  return response;
}

async function clearContentSnapshotState(tabId) {
  try {
    await sendContentMessage(tabId, { type: "chrome-bridge.snapshot.clear" });
  } catch {
    // A content runtime is not guaranteed to exist until the first page operation.
  }
}

async function ensureContentRuntime(tabId) {
  try {
    await sendContentMessage(tabId, { type: "chrome-bridge.content.ping" });
    return;
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [CONTENT_RUNTIME_FILE],
      });
      await sendContentMessage(tabId, { type: "chrome-bridge.content.ping" });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Content runtime is unavailable for the target tab: ${detail}`,
      );
    }
  }
}

function validateSnapshotResult(result, generation) {
  if (
    !result ||
    result.generation !== generation ||
    !Number.isSafeInteger(result.refEpoch) ||
    result.refEpoch < 1 ||
    result.refEpoch > generation ||
    typeof result.url !== "string" ||
    typeof result.title !== "string" ||
    typeof result.snapshot !== "string"
  ) {
    throw new Error("Content runtime returned an invalid snapshot response");
  }
  return result;
}

function validateClickPoint(result) {
  if (
    !result ||
    typeof result.x !== "number" ||
    !Number.isFinite(result.x) ||
    typeof result.y !== "number" ||
    !Number.isFinite(result.y)
  ) {
    throw new Error("Content runtime returned an invalid click point");
  }
  const settleMs = result.settleMs ?? 0;
  if (
    typeof settleMs !== "number" ||
    !Number.isFinite(settleMs) ||
    settleMs < 0 ||
    settleMs > 320
  ) {
    throw new Error("Content runtime returned an invalid cursor settle time");
  }
  return { ...result, settleMs };
}

function validateDragPoints(result) {
  if (!result || typeof result !== "object") {
    throw new Error("Content runtime returned invalid drag coordinates");
  }
  return {
    start: validateClickPoint(result.start),
    end: validateClickPoint(result.end),
  };
}

async function captureSnapshot(
  page,
  deadline = Date.now() + NAVIGATION_TIMEOUT_MS,
) {
  const { tabId } = page;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await waitForContentRuntimeTab(tabId, deadline);
    await requirePage(page);
    await ensureContentRuntime(tabId);
    // No current refs for this tab (its first snapshot, a navigation, a
    // dialog): start a new ref epoch, so no ref from before is accepted again
    // (a page restored from the back/forward cache keeps its content runtime).
    if ((await getRefEpoch(tabId)) === null) await clearContentSnapshotState(tabId);
    const generation = await nextSnapshotGeneration();
    const response = await sendContentMessage(tabId, {
      type: "chrome-bridge.snapshot.generate",
      generation,
    });
    const { refEpoch, ...result } = validateSnapshotResult(
      response.result,
      generation,
    );
    const currentTab = await chrome.tabs.get(tabId);
    await requirePage(page);
    if (currentTab.status === "complete" && currentTab.url === result.url) {
      // Refs carry the document's epoch, not this snapshot's generation:
      // they stay current across snapshots, and across target switches,
      // until the tab's document changes.
      await chrome.storage.session.set({ [refEpochKey(tabId)]: refEpoch });
      return result;
    }
    await clearRefEpoch(tabId);
  }
  throw new Error(
    "Target tab navigated while capturing its accessibility snapshot",
  );
}

async function runWithDebugger(
  tabId,
  operation,
  emulateFocus = true,
  session = undefined,
) {
  if (session) return session.run(operation, { emulateFocus });
  return withDebuggerSession(tabId, operation, { emulateFocus });
}

async function dispatchTrustedClick(debuggee, point) {
  await chrome.debugger.sendCommand(debuggee, "Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: point.x,
    y: point.y,
  });
  await chrome.debugger.sendCommand(debuggee, "Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: point.x,
    y: point.y,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await chrome.debugger.sendCommand(debuggee, "Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: point.x,
    y: point.y,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}

async function dispatchMouseMove(debuggee, point) {
  await chrome.debugger.sendCommand(debuggee, "Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: point.x,
    y: point.y,
  });
}

function waitMilliseconds(durationMs) {
  if (durationMs <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, durationMs));
}

async function showCursorPress(tabId) {
  await sendContentMessage(tabId, { type: "chrome-bridge.cursor.press" });
}

function fileChooserOpened(debuggee) {
  let cleanup = () => {};
  const promise = new Promise((resolve, reject) => {
    const onEvent = (source, method, params) => {
      if (
        source.targetId !== debuggee.targetId ||
        method !== "Page.fileChooserOpened"
      ) {
        return;
      }
      if (!Number.isInteger(params?.backendNodeId)) {
        reject(new Error("The file chooser did not expose its file input"));
        return;
      }
      resolve(params);
    };
    const timeout = setTimeout(
      () => reject(new Error("The referenced element did not open a file chooser")),
      FILE_CHOOSER_TIMEOUT_MS,
    );
    chrome.debugger.onEvent.addListener(onEvent);
    cleanup = () => {
      clearTimeout(timeout);
      chrome.debugger.onEvent.removeListener(onEvent);
    };
  });
  return { promise, cleanup: () => cleanup() };
}

async function fileInputChangeBarrier(debuggee, backendNodeId) {
  const resolved = await chrome.debugger.sendCommand(debuggee, "DOM.resolveNode", {
    backendNodeId,
  });
  const inputObjectId = resolved?.object?.objectId;
  if (typeof inputObjectId !== "string" || !inputObjectId) {
    throw new Error("Chrome could not resolve the selected file input");
  }

  let promiseObjectId;
  try {
    const response = await chrome.debugger.sendCommand(
      debuggee,
      "Runtime.callFunctionOn",
      {
        objectId: inputObjectId,
        functionDeclaration: `function(timeoutMs) {
          const input = this;
          return new Promise((resolve) => {
            let settled = false;
            let timer;
            const finish = (observed) => {
              if (settled) return;
              settled = true;
              input.removeEventListener("change", onChange);
              if (timer !== undefined) clearTimeout(timer);
              resolve({ observed });
            };
            const onChange = () => finish(true);
            input.addEventListener("change", onChange, { once: true });
            timer = setTimeout(() => finish(false), timeoutMs);
          });
        }`,
        arguments: [{ value: FILE_INPUT_CHANGE_TIMEOUT_MS }],
        awaitPromise: false,
        returnByValue: false,
      },
    );
    promiseObjectId = response?.result?.objectId;
    if (typeof promiseObjectId !== "string" || !promiseObjectId) {
      throw new Error("Chrome could not observe the file input change event");
    }
  } catch (error) {
    try {
      await chrome.debugger.sendCommand(debuggee, "Runtime.releaseObject", {
        objectId: inputObjectId,
      });
    } catch {
      // Navigation can invalidate the resolved node while setting up the barrier.
    }
    throw error;
  }

  return {
    async wait() {
      const response = await chrome.debugger.sendCommand(
        debuggee,
        "Runtime.awaitPromise",
        { promiseObjectId, returnByValue: true },
      );
      return response?.result?.value?.observed === true;
    },
    async cleanup() {
      for (const objectId of [promiseObjectId, inputObjectId]) {
        try {
          await chrome.debugger.sendCommand(debuggee, "Runtime.releaseObject", {
            objectId,
          });
        } catch {
          // Navigation or debugger detach can invalidate remote objects.
        }
      }
    },
  };
}

async function dispatchTrustedDrag(
  debuggee,
  tabId,
  start,
  end,
  captureOperationFrame = undefined,
) {
  await waitMilliseconds(start.settleMs);
  await dispatchMouseMove(debuggee, start);
  await sendContentMessage(tabId, {
    type: "chrome-bridge.cursor.pressed",
    pressed: true,
  });
  await chrome.debugger.sendCommand(debuggee, "Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: start.x,
    y: start.y,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });

  let current = start;
  let dragError;
  try {
    const distance = Math.hypot(end.x - start.x, end.y - start.y);
    const totalDurationMs = Math.round(
      Math.max(180, Math.min(500, distance * 0.75)),
    );
    const steps = Math.max(6, Math.min(12, Math.ceil(distance / 40)));
    const stepDurationMs = Math.round(totalDurationMs / steps);
    const captureEvery = Math.max(1, Math.ceil(steps / 4));
    for (let step = 1; step <= steps; step += 1) {
      const progress = step / steps;
      const eased = 1 - (1 - progress) ** 3;
      current = {
        x: start.x + (end.x - start.x) * eased,
        y: start.y + (end.y - start.y) * eased,
      };
      await sendContentMessage(tabId, {
        type: "chrome-bridge.drag.cursor",
        x: current.x,
        y: current.y,
        durationMs: stepDurationMs,
      });
      await chrome.debugger.sendCommand(debuggee, "Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: current.x,
        y: current.y,
        button: "left",
        buttons: 1,
      });
      await waitMilliseconds(stepDurationMs);
      if (
        captureOperationFrame &&
        (step % captureEvery === 0 || step === steps)
      ) {
        await captureOperationFrame(debuggee);
      }
    }
  } catch (error) {
    dragError = error;
  }

  let releaseError;
  try {
    await chrome.debugger.sendCommand(debuggee, "Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x: current.x,
      y: current.y,
      button: "left",
      buttons: 0,
      clickCount: 1,
    });
  } catch (error) {
    releaseError = error;
  }
  try {
    await sendContentMessage(tabId, {
      type: "chrome-bridge.cursor.pressed",
      pressed: false,
    });
  } catch {
    // A drop can navigate and destroy the content runtime before cleanup.
  }
  if (dragError) throw dragError;
  if (releaseError) throw releaseError;
}

function keyDefinition(token) {
  const named = KEY_DEFINITIONS[token];
  if (named) return named;
  if ([...token].length !== 1) {
    throw new Error(`Unsupported key: ${token}`);
  }
  const character = token;
  const upper = character.toUpperCase();
  const isLetter = /^[a-z]$/i.test(character);
  const isDigit = /^\d$/.test(character);
  return {
    key: character,
    code: isLetter ? `Key${upper}` : isDigit ? `Digit${character}` : "",
    keyCode: isLetter ? upper.charCodeAt(0) : character.charCodeAt(0),
    text: character,
  };
}

async function dispatchKeyChord(debuggee, chord) {
  if (typeof chord !== "string" || chord.length === 0) {
    throw new Error("key must be a non-empty key name or character");
  }
  const tokens = chord.split("+");
  if (tokens.some((token) => !token)) {
    throw new Error(`Invalid key chord: ${chord}`);
  }

  let modifiers = 0;
  const pressed = [];
  for (const token of tokens) {
    const definition = keyDefinition(token);
    const modifierBit = MODIFIER_BITS[token] || 0;
    modifiers |= modifierBit;
    const hasNonShiftModifier = Boolean(
      modifiers &
        (MODIFIER_BITS.Alt | MODIFIER_BITS.Control | MODIFIER_BITS.Meta),
    );
    let text = modifierBit || hasNonShiftModifier ? "" : definition.text || "";
    if (modifiers & MODIFIER_BITS.Shift && /^[a-z]$/.test(text)) {
      text = text.toUpperCase();
    }
    await chrome.debugger.sendCommand(debuggee, "Input.dispatchKeyEvent", {
      type: text ? "keyDown" : "rawKeyDown",
      modifiers,
      windowsVirtualKeyCode: definition.keyCode,
      code: definition.code,
      key: definition.key,
      text,
      unmodifiedText: definition.text || "",
      location: definition.location || 0,
    });
    pressed.push({ definition, modifierBit });
  }

  for (const { definition, modifierBit } of pressed.reverse()) {
    modifiers &= ~modifierBit;
    await chrome.debugger.sendCommand(debuggee, "Input.dispatchKeyEvent", {
      type: "keyUp",
      modifiers,
      windowsVirtualKeyCode: definition.keyCode,
      code: definition.code,
      key: definition.key,
      location: definition.location || 0,
    });
  }
}

async function dispatchText(debuggee, value) {
  if (!value) return;
  await chrome.debugger.sendCommand(debuggee, "Input.insertText", {
    text: value,
  });
}

async function waitAfterPageOperation(tabId) {
  try {
    await sendContentMessage(tabId, {
      type: "chrome-bridge.dom.waitForStable",
    });
  } catch {
    // A navigation destroys the old content runtime. The load wait below handles it.
  }
  await waitForContentRuntimeTab(tabId);
}

async function clickTarget(page, params, session = undefined) {
  if (typeof params.element !== "string" || !params.element.trim()) {
    throw new Error("element must be a non-empty human-readable description");
  }

  const tab = await waitForContentRuntimeTab(page.tabId);
  await requirePage(page);
  await ensureContentRuntime(tab.id);
  await requireCurrentAriaRef(tab.id, params.ref);

  if (session) {
    const point = await prepareRefPoint(
      page,
      "chrome-bridge.click.prepare",
      params.ref,
    );
    await showCursorPress(tab.id);
    await runWithDebugger(
      tab.id,
      (debuggee) => dispatchTrustedClick(debuggee, point),
      true,
      session,
    );
  } else {
    await runWithDebugger(tab.id, async (debuggee) => {
      const point = await prepareRefPoint(
        page,
        "chrome-bridge.click.prepare",
        params.ref,
      );
      await showCursorPress(tab.id);
      await dispatchTrustedClick(debuggee, point);
    });
  }
  await waitAfterPageOperation(tab.id);
  await requirePage(page);
  return captureSnapshot(page);
}

function requireElementParams(params) {
  if (typeof params.element !== "string" || !params.element.trim()) {
    throw new Error("element must be a non-empty human-readable description");
  }
}

async function getCurrentRefTarget(page, params) {
  requireElementParams(params);
  const tab = await waitForContentRuntimeTab(page.tabId);
  await requirePage(page);
  await ensureContentRuntime(tab.id);
  await requireCurrentAriaRef(tab.id, params.ref);
  return tab;
}

async function finishSnapshotOperation(page) {
  await waitAfterPageOperation(page.tabId);
  await requirePage(page);
  return captureSnapshot(page);
}

// The point to send a ref's input to, checked to hit that element after the
// cursor settled: a page that moved in between (a smooth scroll, a layout
// shift) is measured again once, and is otherwise refused before any input,
// so input never lands on another element than the ref.
async function prepareRefPoint(page, type, ref) {
  const { tabId } = page;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await sendContentMessage(tabId, { type, ref });
    const point = validateClickPoint(response.result);
    await requirePage(page);
    await requireCurrentAriaRef(tabId, ref);
    await waitMilliseconds(point.settleMs);
    if (await refAtPoint(tabId, ref, point)) return point;
  }
  throw new Error(
    `Element for aria-ref moved away from its click point: ${ref}. Nothing was sent; take a new snapshot`,
  );
}

async function refAtPoint(tabId, ref, point) {
  const response = await sendContentMessage(tabId, {
    type: "chrome-bridge.point.verify",
    ref,
    x: point.x,
    y: point.y,
  });
  return response.result === true;
}

async function hoverTarget(page, params, session = undefined) {
  const tab = await getCurrentRefTarget(page, params);
  if (session) {
    const point = await prepareRefPoint(
      page,
      "chrome-bridge.hover.prepare",
      params.ref,
    );
    await runWithDebugger(
      tab.id,
      (debuggee) => dispatchMouseMove(debuggee, point),
      true,
      session,
    );
  } else {
    await runWithDebugger(tab.id, async (debuggee) => {
      const point = await prepareRefPoint(
        page,
        "chrome-bridge.hover.prepare",
        params.ref,
      );
      await dispatchMouseMove(debuggee, point);
    });
  }
  return finishSnapshotOperation(page);
}

async function dragTarget(
  page,
  params,
  session = undefined,
  captureOperationFrame = undefined,
) {
  for (const [name, value] of [
    ["startElement", params.startElement],
    ["endElement", params.endElement],
  ]) {
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`${name} must be a non-empty human-readable description`);
    }
  }
  const tab = await waitForContentRuntimeTab(page.tabId);
  await requirePage(page);
  await ensureContentRuntime(tab.id);
  await requireCurrentAriaRef(tab.id, params.startRef);
  await requireCurrentAriaRef(tab.id, params.endRef);

  if (session) {
    const response = await sendContentMessage(tab.id, {
      type: "chrome-bridge.drag.prepare",
      startRef: params.startRef,
      endRef: params.endRef,
    });
    const points = validateDragPoints(response.result);
    await requirePage(page);
    await requireCurrentAriaRef(tab.id, params.startRef);
    await requireCurrentAriaRef(tab.id, params.endRef);
    await waitMilliseconds(points.start.settleMs);
    await requireDragStart(tab.id, params.startRef, points.start);
    await runWithDebugger(
      tab.id,
      (debuggee) =>
        dispatchTrustedDrag(
          debuggee,
          tab.id,
          { ...points.start, settleMs: 0 },
          points.end,
          captureOperationFrame,
        ),
      true,
      session,
    );
  } else {
    await runWithDebugger(tab.id, async (debuggee) => {
      const response = await sendContentMessage(tab.id, {
        type: "chrome-bridge.drag.prepare",
        startRef: params.startRef,
        endRef: params.endRef,
      });
      const points = validateDragPoints(response.result);
      await requirePage(page);
      await requireCurrentAriaRef(tab.id, params.startRef);
      await requireCurrentAriaRef(tab.id, params.endRef);
      await waitMilliseconds(points.start.settleMs);
      await requireDragStart(tab.id, params.startRef, points.start);
      await dispatchTrustedDrag(
        debuggee,
        tab.id,
        { ...points.start, settleMs: 0 },
        points.end,
      );
    });
  }
  return finishSnapshotOperation(page);
}

async function requireDragStart(tabId, ref, point) {
  if (!(await refAtPoint(tabId, ref, point))) {
    throw new Error(
      `Start element for aria-ref moved away from its point: ${ref}. Nothing was sent; take a new snapshot`,
    );
  }
}

async function typeTarget(page, params, session = undefined) {
  const tab = await getCurrentRefTarget(page, params);
  if (typeof params.text !== "string") {
    throw new Error("text must be a string");
  }
  if (typeof params.submit !== "boolean") {
    throw new Error("submit must be a boolean");
  }
  if (session) {
    const point = await prepareRefPoint(
      page,
      "chrome-bridge.type.prepare",
      params.ref,
    );
    await showCursorPress(tab.id);
    await runWithDebugger(
      tab.id,
      async (debuggee) => {
        await dispatchTrustedClick(debuggee, point);
        await dispatchText(debuggee, params.text);
        if (params.submit) await dispatchKeyChord(debuggee, "Enter");
      },
      true,
      session,
    );
  } else {
    await runWithDebugger(tab.id, async (debuggee) => {
      const point = await prepareRefPoint(
        page,
        "chrome-bridge.type.prepare",
        params.ref,
      );
      await showCursorPress(tab.id);
      await dispatchTrustedClick(debuggee, point);
      await dispatchText(debuggee, params.text);
      if (params.submit) await dispatchKeyChord(debuggee, "Enter");
    });
  }
  return finishSnapshotOperation(page);
}

async function selectOptionTarget(page, params) {
  const tab = await getCurrentRefTarget(page, params);
  if (!Array.isArray(params.values) || params.values.length === 0) {
    throw new Error("values must contain at least one option value");
  }
  if (params.values.some((value) => typeof value !== "string")) {
    throw new Error("values must contain only strings");
  }
  const preparation = await sendContentMessage(tab.id, {
    type: "chrome-bridge.select.prepare",
    ref: params.ref,
    values: params.values,
  });
  const point = validateClickPoint(preparation.result);
  const selectedValues = preparation.result?.values;
  if (
    !Array.isArray(selectedValues) ||
    selectedValues.some((value) => typeof value !== "string")
  ) {
    throw new Error("Content runtime returned invalid select values");
  }
  await waitMilliseconds(point.settleMs);
  await requirePage(page);
  await requireCurrentAriaRef(tab.id, params.ref);
  await showCursorPress(tab.id);
  await sendContentMessage(tab.id, {
    type: "chrome-bridge.select.perform",
    ref: params.ref,
    values: selectedValues,
  });
  await requirePage(page);
  return finishSnapshotOperation(page);
}

async function uploadFilesTarget(
  page,
  params,
  session = undefined,
  captureOperationFrame = undefined,
) {
  const tab = await getCurrentRefTarget(page, params);
  if (
    !Array.isArray(params.paths) ||
    params.paths.length === 0 ||
    params.paths.length > 20 ||
    params.paths.some((path) => typeof path !== "string" || !path)
  ) {
    throw new Error("paths must contain between 1 and 20 file paths");
  }

  const preparedPoint = session
    ? await prepareRefPoint(
        page,
        "chrome-bridge.click.prepare",
        params.ref,
      )
    : undefined;

  await runWithDebugger(tab.id, async (debuggee) => {
    const point =
      preparedPoint ??
      (await prepareRefPoint(page, "chrome-bridge.click.prepare", params.ref));

    const chooser = fileChooserOpened(debuggee);
    let changeBarrier;
    let chooserIntercepted = false;
    try {
      await chrome.debugger.sendCommand(debuggee, "Page.enable", {
        enableFileChooserOpenedEvent: true,
      });
      await chrome.debugger.sendCommand(
        debuggee,
        "Page.setInterceptFileChooserDialog",
        { enabled: true },
      );
      chooserIntercepted = true;
      await showCursorPress(tab.id);
      await dispatchTrustedClick(debuggee, point);
      await captureOperationFrame?.(debuggee);
      const opened = await chooser.promise;
      if (!["selectSingle", "selectMultiple"].includes(opened.mode)) {
        throw new Error("Chrome returned an unknown file chooser mode");
      }
      if (opened.mode === "selectSingle" && params.paths.length > 1) {
        throw new Error("The file input accepts only one file");
      }
      changeBarrier = await fileInputChangeBarrier(
        debuggee,
        opened.backendNodeId,
      );
      await chrome.debugger.sendCommand(debuggee, "DOM.setFileInputFiles", {
        files: params.paths,
        backendNodeId: opened.backendNodeId,
      });
      await chrome.debugger.sendCommand(
        debuggee,
        "Page.setInterceptFileChooserDialog",
        { enabled: false },
      );
      chooserIntercepted = false;
      if (!(await changeBarrier.wait())) {
        throw new Error("Chrome could not observe the file input change event");
      }
    } finally {
      chooser.cleanup();
      await changeBarrier?.cleanup();
      if (chooserIntercepted) {
        try {
          await chrome.debugger.sendCommand(
            debuggee,
            "Page.setInterceptFileChooserDialog",
            { enabled: false },
          );
        } catch {
          // Navigation or tab closure can invalidate the debugger session.
        }
      }
    }
  }, true, session);
  return finishSnapshotOperation(page);
}

async function pressKeyTarget(page, params, session = undefined) {
  const tab = await waitForContentRuntimeTab(page.tabId);
  await requirePage(page);
  await ensureContentRuntime(tab.id);
  await runWithDebugger(
    tab.id,
    (debuggee) => dispatchKeyChord(debuggee, params.key),
    true,
    session,
  );
  await waitAfterPageOperation(tab.id);
  await requirePage(page);
  return { pressed: true, key: params.key };
}

function requireHttpUrl(value) {
  if (typeof value !== "string") {
    throw new Error("url must be an HTTP(S) URL");
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("url must be an HTTP(S) URL");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("url must be an HTTP(S) URL");
  }
  return url.toString();
}

function topFrameNavigation(tabId, deadline, timeoutMs) {
  let cleanup = () => {};
  const promise = new Promise((resolve, reject) => {
    const matches = (details) =>
      details.tabId === tabId && details.frameId === 0;
    const onCommitted = (details) => {
      if (matches(details)) resolve();
    };
    const onHistoryStateUpdated = (details) => {
      if (matches(details)) resolve();
    };
    const onReferenceFragmentUpdated = (details) => {
      if (matches(details)) resolve();
    };
    const onErrorOccurred = (details) => {
      if (matches(details)) {
        reject(new Error(`Target navigation failed: ${details.error}`));
      }
    };
    const onRemoved = (removedTabId) => {
      if (removedTabId === tabId) {
        reject(new Error("Target tab closed during navigation"));
      }
    };
    const timeout = setTimeout(
      () => reject(new NavigationDeadlineError(timeoutMs)),
      Math.max(0, deadline - Date.now()),
    );
    chrome.webNavigation.onCommitted.addListener(onCommitted);
    chrome.webNavigation.onHistoryStateUpdated.addListener(
      onHistoryStateUpdated,
    );
    chrome.webNavigation.onReferenceFragmentUpdated.addListener(
      onReferenceFragmentUpdated,
    );
    chrome.webNavigation.onErrorOccurred.addListener(onErrorOccurred);
    chrome.tabs.onRemoved.addListener(onRemoved);
    cleanup = () => {
      clearTimeout(timeout);
      chrome.webNavigation.onCommitted.removeListener(onCommitted);
      chrome.webNavigation.onHistoryStateUpdated.removeListener(
        onHistoryStateUpdated,
      );
      chrome.webNavigation.onReferenceFragmentUpdated.removeListener(
        onReferenceFragmentUpdated,
      );
      chrome.webNavigation.onErrorOccurred.removeListener(onErrorOccurred);
      chrome.tabs.onRemoved.removeListener(onRemoved);
    };
  });
  return { promise, cleanup: () => cleanup() };
}

async function navigateAndCapture(
  page,
  action,
  operationName,
  timeoutMs = NAVIGATION_TIMEOUT_MS,
) {
  const { tabId } = page;
  await requirePage(page);
  await clearRefEpoch(tabId);
  const deadline = Date.now() + timeoutMs;
  const navigation = topFrameNavigation(tabId, deadline, timeoutMs);
  try {
    try {
      await beforeNavigationDeadline(action(), deadline, timeoutMs);
    } catch (error) {
      if (error instanceof NavigationDeadlineError) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`Cannot ${operationName} in the target tab: ${detail}`);
    }
    await navigation.promise;
    await waitForContentRuntimeTab(tabId, deadline);
    await requirePage(page);
    return await captureSnapshot(page, deadline);
  } catch (error) {
    if (error instanceof NavigationDeadlineError || Date.now() >= deadline) {
      await stopTimedOutNavigation(tabId);
      throw new NavigationDeadlineError(timeoutMs);
    }
    throw error;
  } finally {
    navigation.cleanup();
  }
}

async function navigateTarget(page, params) {
  const url = requireHttpUrl(params.url);
  const tab = await chrome.tabs.get(page.tabId);
  return navigateAndCapture(
    page,
    async () => {
      if (tab.url === url) {
        await chrome.tabs.reload(tab.id);
      } else {
        await chrome.tabs.update(tab.id, { url });
      }
    },
    "navigate",
    params.videoFilename === undefined
      ? NAVIGATION_TIMEOUT_MS
      : RECORDED_NAVIGATION_TIMEOUT_MS,
  );
}

async function goBackTarget(page, params) {
  return navigateAndCapture(
    page,
    () => chrome.tabs.goBack(page.tabId),
    "go back",
    params.videoFilename === undefined
      ? NAVIGATION_TIMEOUT_MS
      : RECORDED_NAVIGATION_TIMEOUT_MS,
  );
}

async function goForwardTarget(page, params) {
  return navigateAndCapture(
    page,
    () => chrome.tabs.goForward(page.tabId),
    "go forward",
    params.videoFilename === undefined
      ? NAVIGATION_TIMEOUT_MS
      : RECORDED_NAVIGATION_TIMEOUT_MS,
  );
}

async function waitTarget(page, params) {
  if (
    typeof params.time !== "number" ||
    !Number.isFinite(params.time) ||
    params.time < 0 ||
    params.time > MAX_WAIT_SECONDS
  ) {
    throw new Error(`time must be between 0 and ${MAX_WAIT_SECONDS} seconds`);
  }
  await requirePage(page);
  await waitMilliseconds(params.time * 1_000);
  await requirePage(page);
  return { waited: true, time: params.time };
}

async function waitForTarget(page, params) {
  if (typeof params.text !== "string" || !params.text.trim()) {
    throw new Error("text must contain non-whitespace characters");
  }
  if (!["visible", "hidden"].includes(params.state)) {
    throw new Error("state must be visible or hidden");
  }
  if (
    typeof params.timeout !== "number" ||
    !Number.isFinite(params.timeout) ||
    params.timeout < 0 ||
    params.timeout > MAX_WAIT_SECONDS
  ) {
    throw new Error(`timeout must be between 0 and ${MAX_WAIT_SECONDS} seconds`);
  }
  const tab = await waitForContentRuntimeTab(page.tabId);
  await requirePage(page);
  await ensureContentRuntime(tab.id);
  await sendContentMessage(tab.id, {
    type: "chrome-bridge.dom.waitForText",
    text: params.text,
    waitState: params.state,
    timeoutMs: params.timeout * 1_000,
  });
  await requirePage(page);
  return captureSnapshot(page);
}

function outcomeDetail(outcome) {
  if (outcome.status === "fulfilled") return null;
  return outcome.reason instanceof Error
    ? outcome.reason.message
    : String(outcome.reason);
}

async function downloadFileTarget(page, params, suppliedSession = undefined) {
  const timeout = validateDownloadTimeout(params.timeout);
  const tab = await getCurrentRefTarget(page, params);
  const point = await prepareRefPoint(
    page,
    "chrome-bridge.click.prepare",
    params.ref,
  );
  const session = suppliedSession || (await openDebuggerSession(tab.id));
  const ownsSession = suppliedSession === undefined;
  let observer;
  let clickStarted = false;
  try {
    observer = observeTargetDownload(session.debuggee, timeout);
    await session.run(
      (debuggee) => chrome.debugger.sendCommand(debuggee, "Page.enable"),
      { emulateFocus: false },
    );
    await showCursorPress(tab.id);
    await session.run(
      (debuggee) => {
        observer.start();
        clickStarted = true;
        return dispatchTrustedClick(debuggee, point);
      },
      { emulateFocus: true },
    );
    const snapshotPromise = finishSnapshotOperation(page);
    const [downloadOutcome, snapshotOutcome] = await Promise.allSettled([
      observer.promise,
      snapshotPromise,
    ]);
    let targetError;
    try {
      await requirePage(page);
    } catch (error) {
      targetError = error;
    }
    if (
      downloadOutcome.status === "fulfilled" &&
      snapshotOutcome.status === "fulfilled" &&
      !targetError
    ) {
      return {
        download: downloadOutcome.value,
        snapshot: snapshotOutcome.value,
      };
    }
    const details = [];
    if (downloadOutcome.status === "fulfilled") {
      details.push(
        `Download completed with suggested filename ${JSON.stringify(downloadOutcome.value.suggestedFilename)}.`,
      );
    } else {
      details.push(`Download failed: ${outcomeDetail(downloadOutcome)}.`);
    }
    const snapshotDetail = outcomeDetail(snapshotOutcome);
    if (snapshotDetail) details.push(`Post-download snapshot failed: ${snapshotDetail}.`);
    if (targetError) {
      details.push(
        `Target changed: ${targetError instanceof Error ? targetError.message : String(targetError)}.`,
      );
    }
    throw new Error(
      `Operation outcome unknown: ${details.join(" ")} Inspect current page state and Downloads before retrying.`,
    );
  } catch (error) {
    if (
      clickStarted &&
      !(error instanceof Error && error.message.startsWith("Operation outcome unknown:"))
    ) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Operation outcome unknown: ${detail} Inspect current page state and Downloads before retrying.`,
      );
    }
    throw error;
  } finally {
    observer?.cleanup();
    if (ownsSession) {
      try {
        await session.run(
          (debuggee) => chrome.debugger.sendCommand(debuggee, "Page.disable"),
          { emulateFocus: false },
        );
      } catch {
        // Navigation, target closure, or external detach can disable Page first.
      }
      await session.close();
    }
  }
}

async function screenshotTarget(page) {
  const tab = await waitForContentRuntimeTab(page.tabId);
  await requirePage(page);
  await ensureContentRuntime(tab.id);
  await sendContentMessage(tab.id, { type: "chrome-bridge.repaint", active: true });
  const captured = await runWithDebugger(
    tab.id,
    async (debuggee) => {
      const metrics = await chrome.debugger.sendCommand(
        debuggee,
        "Page.getLayoutMetrics",
      );
      const viewport = metrics?.cssVisualViewport;
      const width = Math.ceil(viewport?.clientWidth || 0);
      const height = Math.ceil(viewport?.clientHeight || 0);
      if (width <= 0 || height <= 0) {
        throw new Error("Chrome returned invalid viewport metrics");
      }
      const output = fitWithinMediaBounds(width, height);
      // Unanswered, it would keep the tab in use for good.
      const result = await boundCapture(
        chrome.debugger.sendCommand(
          debuggee,
          "Page.captureScreenshot",
          currentViewportScreenshotParams({
            format: "png",
          }),
        ),
        SCREENSHOT_TIMEOUT_MS,
      );
      if (typeof result?.data !== "string" || !result.data) {
        throw new Error("Chrome returned an invalid PNG screenshot");
      }
      return { data: result.data, output };
    },
    false,
  ).finally(() =>
    sendContentMessage(tab.id, {
      type: "chrome-bridge.repaint",
      active: false,
    }).catch(() => {}),
  );
  const response = await sendContentMessage(tab.id, {
    type: "chrome-bridge.image.resize",
    data: captured.data,
    maxWidth: captured.output.width,
    maxHeight: captured.output.height,
  });
  const resized = response.result;
  if (
    typeof resized?.data !== "string" ||
    !resized.data ||
    !Number.isInteger(resized.width) ||
    resized.width <= 0 ||
    resized.width > captured.output.width ||
    !Number.isInteger(resized.height) ||
    resized.height <= 0 ||
    resized.height > captured.output.height
  ) {
    throw new Error("Content runtime returned an invalid resized screenshot");
  }
  await requirePage(page);
  return { ...resized, mimeType: "image/png" };
}

function consoleArgumentText(argument) {
  if (Object.hasOwn(argument, "value")) {
    if (typeof argument.value === "string") return argument.value;
    try {
      return JSON.stringify(argument.value);
    } catch {
      return String(argument.value);
    }
  }
  if (typeof argument.unserializableValue === "string") {
    return argument.unserializableValue;
  }
  if (argument.preview) return JSON.stringify(argument.preview);
  return argument.description || JSON.stringify(argument);
}

async function consoleLogsTarget(page) {
  const tab = await waitForContentRuntimeTab(page.tabId);
  await requirePage(page);
  return runWithDebugger(
    tab.id,
    async (debuggee) => {
      const entries = [];
      const onEvent = (source, method, params) => {
        if (source.targetId !== debuggee.targetId) return;
        if (method === "Runtime.consoleAPICalled") {
          entries.push({
            type: params.type,
            timestamp: params.timestamp,
            message: params.args.map(consoleArgumentText).join(" "),
          });
        } else if (method === "Runtime.exceptionThrown") {
          entries.push({
            type: "exception",
            timestamp: params.timestamp,
            message:
              params.exceptionDetails?.exception?.description ||
              JSON.stringify(params.exceptionDetails),
          });
        }
        if (entries.length > MAX_CONSOLE_ENTRIES) entries.shift();
      };
      chrome.debugger.onEvent.addListener(onEvent);
      try {
        await chrome.debugger.sendCommand(debuggee, "Runtime.enable");
        await new Promise((resolve) =>
          setTimeout(resolve, CONSOLE_REPLAY_WAIT_MS),
        );
      } finally {
        try {
          await chrome.debugger.sendCommand(debuggee, "Runtime.disable");
        } catch {
          // Navigation or tab closure can invalidate the Runtime domain.
        }
        chrome.debugger.onEvent.removeListener(onEvent);
      }
      await requirePage(page);
      return entries;
    },
    false,
  );
}

function stopHeartbeat() {
  clearInterval(heartbeatTimer);
  heartbeatTimer = undefined;
}

function startHeartbeat() {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (socket?.readyState === WebSocket.OPEN) {
      sendRuntimeMessage({ type: "ping" });
    }
  }, HEARTBEAT_INTERVAL_MS);
}

function scheduleReconnect() {
  if (intentionallyDisconnected || reconnectTimer) {
    return;
  }
  const delay = Math.min(500 * 2 ** reconnectAttempt, MAX_RECONNECT_DELAY_MS);
  reconnectAttempt += 1;
  void chrome.alarms.create(RECONNECT_ALARM_NAME, {
    when: Date.now() + delay,
  });
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    void chrome.alarms.clear(RECONNECT_ALARM_NAME);
    void connect();
  }, delay);
}

function clearReconnectSchedule() {
  clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  void chrome.alarms.clear(RECONNECT_ALARM_NAME);
}

function connect() {
  if (connectPromise) {
    return connectPromise;
  }
  connectPromise = connectOnce().finally(() => {
    connectPromise = undefined;
  });
  return connectPromise;
}

async function connectOnce() {
  intentionallyDisconnected = false;
  const { serverUrl, browserId, browserLabel } = await loadConfig();

  if (
    socket &&
    [WebSocket.CONNECTING, WebSocket.OPEN].includes(socket.readyState)
  ) {
    return;
  }

  const url = new URL(serverUrl);
  if (!(await serverIsReachable(serverUrl))) {
    await setConnectionStatus("disconnected", `Server unavailable at ${serverUrl}`);
    scheduleReconnect();
    return;
  }
  await setConnectionStatus("connecting");
  const connectingSocket = new WebSocket(url.toString());
  socket = connectingSocket;

  connectingSocket.addEventListener("open", async () => {
    if (socket !== connectingSocket) {
      return;
    }
    clearReconnectSchedule();
    reconnectAttempt = 0;
    sendInitialMessage({
      type: "hello",
      protocolVersion: PROTOCOL_VERSION,
      extensionVersion: chrome.runtime.getManifest().version,
      browserId,
      browserLabel,
    });
    startHeartbeat();
    await setConnectionStatus("connected", serverUrl);
  });

  connectingSocket.addEventListener("message", (event) => {
    if (socket !== connectingSocket) {
      return;
    }
    void handleMessage(event.data, connectingSocket);
  });

  connectingSocket.addEventListener("close", async () => {
    if (socket !== connectingSocket) {
      return;
    }
    stopHeartbeat();
    socket = undefined;
    await setConnectionStatus("disconnected", serverUrl);
    scheduleReconnect();
  });

  connectingSocket.addEventListener("error", async () => {
    if (socket !== connectingSocket) {
      return;
    }
    await setConnectionStatus("disconnected", `Server unavailable at ${serverUrl}`);
  });
}

async function handleMessage(rawMessage, source) {
  // The answer goes to the server that asked. Another one, connected while the
  // command ran, does not know its ID and would close the connection.
  const sendResponse = (response) => {
    if (socket === source) sendRuntimeMessage(response);
  };
  let message;
  try {
    message = JSON.parse(rawMessage);
  } catch {
    await closeForProtocolError("Malformed server JSON");
    return;
  }
  const validationError = validateServerMessage(message);
  if (validationError) {
    if (hasValidRequestId(message)) {
      sendResponse({
        id: message.id,
        ok: false,
        error: `Invalid protocol request: ${validationError}`,
      });
    } else {
      await closeForProtocolError(validationError);
    }
    return;
  }
  if (message.type === "pong") {
    return;
  }

  const { id, type, params = {} } = message;
  if (typeof id !== "string") {
    return;
  }
  try {
    const result = await withTabId(await executeCommand(type, params), type, params);
    sendResponse({ id, ok: true, result });
  } catch (error) {
    sendResponse({
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function sendInitialMessage(message) {
  const error = validateExtensionInitialMessage(message);
  if (error) throw new Error(error);
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

function sendRuntimeMessage(message) {
  const error = validateExtensionRuntimeMessage(message);
  if (error) throw new Error(error);
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

async function closeForProtocolError(detail) {
  await setConnectionStatus("error", detail);
  if (socket?.readyState === WebSocket.OPEN) {
    socket.close(1002, detail.slice(0, 123));
  }
}

// An operation that a browser dialog may interrupt and a video may record.
function runRecordedPageOperation(params, operation, options) {
  return runPageOperation(
    params,
    (page) =>
      runDialogAware(page, (session) =>
        runOptionallyRecorded(
          page,
          params,
          (currentSession, captureFrame) =>
            operation(page, currentSession, captureFrame),
          session,
        ),
      ),
    options,
  );
}

// A page operation that named its tab says which tab it acted on: its current ID.
async function withTabId(result, type, params) {
  if (!type.startsWith("page.") || params.tabId === undefined) return result;
  if (typeof result !== "object" || Array.isArray(result)) return result;
  const tabId = await currentTabId(params.tabId);
  if (result.operation && result.recording) {
    return { ...result, operation: { ...result.operation, tabId } };
  }
  if (result.download && !("generation" in result)) {
    return { ...result, snapshot: { ...result.snapshot, tabId } };
  }
  return type === "page.recordVideo" ? result : { ...result, tabId };
}

async function executeCommand(type, params) {
  switch (type) {
    case "tabs.list": {
      const targetTabId = await getTargetTabId();
      const replaced = await getReplacedTabs();
      return (await chrome.tabs.query({})).map((tab) => {
        const previousIds = replaced
          .filter(({ tabId }) => tabId === tab.id)
          .map(({ previousId }) => previousId);
        return {
          ...summarizeTab(tab, tab.id === targetTabId),
          ...(previousIds.length ? { previousIds } : {}),
        };
      });
    }
    case "tabs.open": {
      const tab = await chrome.tabs.create({
        url: params.url,
        active: params.active !== false,
      });
      const targetedTab =
        params.setTarget === false ? null : await setTargetTabIfUnset(tab.id);
      return summarizeTab(targetedTab || tab, targetedTab !== null);
    }
    case "tabs.close": {
      const tab = await chrome.tabs.get(await currentTabId(params.tabId));
      const close = async () => {
        await chrome.tabs.remove(tab.id);
        await clearTargetTabIfClosed(tab.id);
        await discardRetainedDialog(tab.id);
        return { closed: true, tabId: tab.id };
      };
      // Lets a running operation finish, but a stuck one cannot keep the tab open.
      try {
        const deadline = Date.now() + TAB_WAIT_MS;
        return await tabLanes.run(tab.id, `tab ${tab.id}`, deadline, close);
      } catch (error) {
        if (error instanceof BusyError) return close();
        throw error;
      }
    }
    case "tabs.select": {
      if ((await sharedDialogTabId()) !== null) {
        throw new Error(
          "A browser dialog is open. Respond to it or close its target tab before selecting another target.",
        );
      }
      const tab = await setTargetTabId(await currentTabId(params.tabId));
      return summarizeTab(tab, true);
    }
    case "tabs.activate": {
      const setTarget = params.setTarget !== false;
      if (setTarget && (await sharedDialogTabId()) !== null) {
        throw new Error(
          "A browser dialog is open. Respond to it or close its target tab before activating another target.",
        );
      }
      const tabId = await currentTabId(params.tabId);
      if (setTarget) await setTargetTabId(tabId);
      const tab = await chrome.tabs.update(tabId, { active: true });
      if (typeof tab.windowId === "number") {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
      return summarizeTab(tab, (await getTargetTabId()) === tab.id);
    }
    case "page.snapshot": {
      const dialogTabId = async () =>
        params.tabId === undefined
          ? sharedDialogTabId()
          : (await hasRetainedDialog(await currentTabId(params.tabId)))
            ? currentTabId(params.tabId)
            : null;
      const open = await dialogTabId();
      const state = open === null ? null : await retainedDialogState(open);
      if (state) return state;
      try {
        return await runPageOperation(params, (page) => captureSnapshot(page));
      } catch (error) {
        // The operation this one waited for opened a dialog.
        const opened =
          error instanceof DialogOpenError ? await dialogTabId() : null;
        const shown =
          opened === null ? null : await retainedDialogState(opened);
        if (!shown) throw error;
        return shown;
      }
    }
    case "page.click": {
      return runRecordedPageOperation(params, (page, session) =>
        clickTarget(page, params, session),
      );
    }
    case "page.hover": {
      return runRecordedPageOperation(params, (page, session) =>
        hoverTarget(page, params, session),
      );
    }
    case "page.type": {
      return runRecordedPageOperation(params, (page, session) =>
        typeTarget(page, params, session),
      );
    }
    case "page.selectOption": {
      return runRecordedPageOperation(params, (page) =>
        selectOptionTarget(page, params),
      );
    }
    case "page.uploadFile": {
      return runRecordedPageOperation(params, (page, session, captureFrame) =>
        uploadFilesTarget(page, params, session, captureFrame),
      );
    }
    case "page.pressKey": {
      return runRecordedPageOperation(params, (page, session) =>
        pressKeyTarget(page, params, session),
      );
    }
    case "page.navigate": {
      return runRecordedPageOperation(params, (page) =>
        navigateTarget(page, params),
        { ensureTarget: true },
      );
    }
    case "page.goBack": {
      return runRecordedPageOperation(params, (page) =>
        goBackTarget(page, params),
      );
    }
    case "page.goForward": {
      return runRecordedPageOperation(params, (page) =>
        goForwardTarget(page, params),
      );
    }
    case "page.wait": {
      return runRecordedPageOperation(params, (page) =>
        waitTarget(page, params),
      );
    }
    case "page.waitFor": {
      return runRecordedPageOperation(params, (page) =>
        waitForTarget(page, params),
      );
    }
    case "page.drag": {
      return runRecordedPageOperation(params, (page, session, captureFrame) =>
        dragTarget(page, params, session, captureFrame),
      );
    }
    case "page.downloadFile": {
      return runPageOperation(params, (page) =>
        runDialogAware(page, (session) =>
          downloadFileTarget(page, params, session),
        ),
      );
    }
    case "page.dialogRespond": {
      return respondToBrowserDialog(params);
    }
    case "page.screenshot": {
      return runPageOperation(params, (page) => screenshotTarget(page));
    }
    case "page.getConsoleLogs": {
      return runPageOperation(params, (page) => consoleLogsTarget(page));
    }
    case "page.recordVideo": {
      try {
        return await runPageOperation(params, (page) =>
          recordTargetVideo({
            tabId: page.tabId,
            deadline: page.deadline,
            filename: params.filename,
            duration: params.duration,
          }),
        );
      } catch (error) {
        if (error instanceof BusyError || error instanceof DialogOpenError) {
          throw error;
        }
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`Recording failed: ${detail}`);
      }
    }
    default:
      throw new Error(`Unsupported command: ${type}`);
  }
}

function requireTabId(value) {
  if (!Number.isInteger(value)) {
    throw new Error("tabId must be an integer returned by browser_tabs");
  }
  return value;
}

function summarizeTab(tab, targeted = false) {
  return {
    id: tab.id,
    windowId: tab.windowId,
    index: tab.index,
    active: tab.active,
    pinned: tab.pinned,
    incognito: tab.incognito,
    title: tab.title || "",
    url: tab.url || "",
    targeted,
  };
}

async function reconnectWithNewSettings() {
  intentionallyDisconnected = true;
  clearReconnectSchedule();
  stopHeartbeat();
  if (socket) {
    socket.close(1000, "Settings changed");
    socket = undefined;
  }
  intentionallyDisconnected = false;
  await connect();
}

chrome.runtime.onInstalled.addListener(() => void connect());
chrome.runtime.onStartup.addListener(() => {
  // Native dialogs cannot survive a complete browser shutdown. A local marker is
  // retained only to bridge extension reload/update, so discard it at browser start.
  void clearAllRetainedDialogMarkers().then(() => connect());
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === IN_USE_ALARM_NAME) void sweepTabsInUse();
  if (alarm.name !== RECONNECT_ALARM_NAME) return;
  clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  void connect();
});
chrome.tabs.onRemoved.addListener((tabId) => void handleTabRemoved(tabId));
chrome.tabs.onReplaced.addListener(
  (tabId, previousId) => void handleTabReplaced(tabId, previousId),
);
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "chrome-bridge.ui.getState") return false;
  const tabId = sender.tab?.id;
  if (!Number.isInteger(tabId)) {
    sendResponse({ ok: false, error: "Agent UI state requires a tab sender" });
    return false;
  }
  void agentUiStateForTab(tabId).then(
    (state) => sendResponse({ ok: true, state }),
    (error) =>
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }),
  );
  return true;
});
chrome.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) {
    return;
  }
  // Any tab's new document (also in the background) makes its refs stale.
  void clearRefEpoch(details.tabId);
});
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (
    areaName === "local" &&
    (changes.serverUrl ||
      shouldReconnectForIdentityChange(changes, areaName))
  ) {
    void reconnectWithNewSettings();
  }
});

void recoverAgentUiState();
void connect();
