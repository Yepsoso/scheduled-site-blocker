import { blockingStatus, formatWhen, hostMatches, nextChange, safeHttpUrl } from "./core.js";
import { loadState, saveState } from "./store.js";

const original = safeHttpUrl(location.hash.slice(1));
const reason = document.querySelector("#reason");
const until = document.querySelector("#until");
const hostHint = document.querySelector("#host-hint");
const errorNode = document.querySelector("#bypass-error");
const confirmHost = document.querySelector("#confirm-host");
const bypassForm = document.querySelector("#bypass-form");
const continueForm = document.querySelector("#continue-form");
const closeTab = document.querySelector("#close-tab");

let hostname = "";
try {
  hostname = original ? new URL(original).hostname : "";
} catch {
  hostname = "";
}

function matchedSite(state) {
  return (state.sites || []).find((site) => site.enabled && hostMatches(hostname, site.host)) || null;
}

async function paint() {
  const state = await loadState();
  const site = matchedSite(state);
  const status = blockingStatus(state, new Date());
  const stillBlocked = Boolean(site) && status.sites.some((item) => item.host === site.host);
  reason.textContent = site
    ? `${site.label || site.host} 在拦截名单里。`
    : "这个地址不在拦截名单里。";
  until.textContent = stillBlocked
    ? `拦截会在 ${formatWhen(nextChange(state, new Date()))} 变化。`
    : "现在可以打开。";
  hostHint.textContent = site ? `请输入 ${site.label || site.host}` : "";
  bypassForm.hidden = !stillBlocked;
  continueForm.hidden = !original || stillBlocked;
}

closeTab.addEventListener("click", () => {
  window.close();
});

continueForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (original) location.replace(original);
});

bypassForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const state = await loadState();
  const site = matchedSite(state);
  if (!site) return;
  const typed = confirmHost.value.trim().toLowerCase().replace(/^www\./, "");
  const expected = (site.label || site.host).toLowerCase().replace(/^www\./, "");
  if (typed !== expected && typed !== site.host) {
    confirmHost.setAttribute("aria-invalid", "true");
    errorNode.textContent = `请完整输入 ${expected}。`;
    confirmHost.focus();
    return;
  }
  confirmHost.removeAttribute("aria-invalid");
  errorNode.textContent = "";
  const minutes = Number(new FormData(bypassForm).get("minutes"));
  const untilTime = Date.now() + minutes * 60000;
  state.bypasses = state.bypasses.filter((item) => item.host !== site.host);
  state.bypasses.push({ host: site.host, until: untilTime });
  await saveState(state);
  const refreshed = await chrome.runtime.sendMessage({ type: "refresh" });
  if (!refreshed?.ok) {
    errorNode.textContent = "放行已记下，但规则还没刷新。等几秒再点继续访问。";
    continueForm.hidden = false;
    return;
  }
  if (original) location.replace(original);
});

confirmHost.addEventListener("input", () => {
  confirmHost.removeAttribute("aria-invalid");
  errorNode.textContent = "";
});

chrome.storage.onChanged.addListener(() => {
  paint();
});

paint();
