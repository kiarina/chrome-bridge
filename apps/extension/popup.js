const status = document.querySelector("#status");
const detail = document.querySelector("#detail");
const identity = document.querySelector("#identity");
const target = document.querySelector("#target");
const tabsInUse = document.querySelector("#tabs-in-use");
const { connectionStatus, browserId, browserLabel } =
  await chrome.storage.local.get([
    "connectionStatus",
    "browserId",
    "browserLabel",
  ]);
status.textContent = connectionStatus?.status || "not configured";
detail.textContent =
  connectionStatus?.detail || "Start the local chrome-bridge server.";
identity.textContent = browserId
  ? `Browser: ${browserLabel || "Unlabeled"} (${browserId})`
  : "Browser identity is initializing.";
async function tabLabel(tabId) {
  const tab = await chrome.tabs.get(tabId);
  return `${tab.title || tab.url || `Tab ${tabId}`} (${tabId})`;
}

async function renderTarget({ targetTabId, ...stored }) {
  delete target.dataset.state;
  if (!Number.isInteger(targetTabId)) {
    target.textContent = "Target: not selected";
    return;
  }
  try {
    const state = stored[`operating:${targetTabId}`] ? "Operating" : "Target";
    const label = await tabLabel(targetTabId);
    target.dataset.state = state.toLowerCase();
    target.textContent = `${state}: ${label}`;
  } catch {
    await chrome.storage.session.remove("targetTabId");
    target.textContent = "Target: not selected";
  }
}

// The other tabs that operations named: at work now, or a short while ago.
async function renderTabsInUse(stored) {
  const items = [];
  for (const key of Object.keys(stored)) {
    const tabId = Number(/^inUse:(\d+)$/.exec(key)?.[1]);
    if (!Number.isInteger(tabId) || tabId === stored.targetTabId) continue;
    try {
      const state = stored[`operating:${tabId}`] ? "Operating" : "In use";
      const item = document.createElement("li");
      item.textContent = `${state}: ${await tabLabel(tabId)}`;
      items.push(item);
    } catch {
      // The tab was closed.
    }
  }
  tabsInUse.replaceChildren(...items);
  tabsInUse.hidden = items.length === 0;
}

async function render() {
  const stored = await chrome.storage.session.get(null);
  await Promise.all([renderTarget(stored), renderTabsInUse(stored)]);
}

await render();
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (
    areaName === "session" &&
    Object.keys(changes).some((key) => /^(targetTabId$|operating:|inUse:)/.test(key))
  ) {
    void render();
  }
});
document.querySelector("#open-options").addEventListener("click", () => {
  void chrome.runtime.openOptionsPage();
});
