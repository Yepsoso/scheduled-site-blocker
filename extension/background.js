import { blockingStatus, hostMatches, hostRegex, nextChange, safeHttpUrl } from "./core.js";
import { loadState, saveState } from "./store.js";

const RULE_BASE = 1000;

async function redirectOpenTabs(sites) {
  const blockedPrefix = chrome.runtime.getURL("blocked.html");
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map(async (tab) => {
    if (!tab.id || !tab.url || tab.url.startsWith(blockedPrefix)) return;
    const target = safeHttpUrl(tab.url);
    if (!target) return;
    let hostname = "";
    try {
      hostname = new URL(target).hostname;
    } catch {
      return;
    }
    if (!sites.some((site) => hostMatches(hostname, site.host))) return;
    await chrome.tabs.update(tab.id, { url: `${blockedPrefix}#${target}` });
  }));
}

async function applyRules(state) {
  const status = blockingStatus(state, new Date());
  const addRules = status.sites.map((site, index) => ({
    id: RULE_BASE + index,
    priority: 1,
    action: {
      type: "redirect",
      redirect: { regexSubstitution: `${chrome.runtime.getURL("blocked.html")}#\\0` },
    },
    condition: {
      regexFilter: hostRegex(site.host),
      resourceTypes: ["main_frame"],
      isUrlFilterCaseSensitive: false,
    },
  }));
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  try {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map((rule) => rule.id),
      addRules,
    });
  } catch (error) {
    console.error("时段拦截规则更新失败", error);
  }
  await chrome.action.setBadgeBackgroundColor({ color: "#9a3412" });
  await chrome.action.setBadgeText({ text: status.active ? "拦" : "" });
  const title = status.active
    ? `正在拦截 ${status.sites.length} 个网站`
    : "时段拦截：当前没有拦截";
  await chrome.action.setTitle({ title });
  if (status.active) await redirectOpenTabs(status.sites);
  await scheduleNext(state);
}

async function scheduleNext(state) {
  await chrome.alarms.clear("boundary");
  const when = nextChange(state, new Date());
  if (when) await chrome.alarms.create("boundary", { when: when.getTime() });
  await chrome.alarms.create("tick", { periodInMinutes: 1 });
}

async function refresh() {
  const state = await loadState();
  const liveBypasses = state.bypasses.filter((item) => item.until > Date.now());
  if (liveBypasses.length !== state.bypasses.length) {
    state.bypasses = liveBypasses;
    await saveState(state);
  }
  await applyRules(state);
}

chrome.runtime.onInstalled.addListener(() => {
  refresh();
});

chrome.runtime.onStartup.addListener(() => {
  refresh();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.state) refresh();
});

chrome.alarms.onAlarm.addListener(() => {
  refresh();
});

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (!info.url && info.status !== "loading") return;
  const url = info.url || tab.url;
  const target = safeHttpUrl(url);
  if (!target) return;
  const state = await loadState();
  const status = blockingStatus(state, new Date());
  if (!status.active) return;
  let hostname = "";
  try {
    hostname = new URL(target).hostname;
  } catch {
    return;
  }
  if (!status.sites.some((site) => hostMatches(hostname, site.host))) return;
  await chrome.tabs.update(tabId, { url: `${chrome.runtime.getURL("blocked.html")}#${target}` });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "refresh") return undefined;
  refresh()
    .then(() => sendResponse({ ok: true }))
    .catch((error) => sendResponse({ ok: false, error: String(error) }));
  return true;
});
