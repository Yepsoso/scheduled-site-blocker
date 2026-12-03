import { blockingStatus, formatWhen, newId, nextChange, normalizeSite } from "./core.js";
import { loadState, saveState } from "./store.js";

const statusNode = document.querySelector("#status");
const form = document.querySelector("#site-form");
const input = document.querySelector("#site");
const errorNode = document.querySelector("#site-error");

let state = await loadState();

function paint() {
  const now = new Date();
  const status = blockingStatus(state, now);
  statusNode.className = `status-live ${status.active ? "on" : "off"}`;
  statusNode.textContent = status.active
    ? `正在拦截 ${status.sites.length} 个网站。${formatWhen(nextChange(state, now))} 变化。`
    : `当前不拦截。${formatWhen(nextChange(state, now))} 变化。`;
}

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.isComposing || event.keyCode === 229)) event.preventDefault();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const parsed = normalizeSite(input.value);
  if (parsed.error) {
    input.setAttribute("aria-invalid", "true");
    errorNode.textContent = parsed.error;
    input.focus();
    return;
  }
  if (state.sites.some((site) => site.host === parsed.host)) {
    input.setAttribute("aria-invalid", "true");
    errorNode.textContent = "这个网站已经在名单里。";
    input.focus();
    return;
  }
  input.removeAttribute("aria-invalid");
  errorNode.textContent = "";
  state.sites.push({ id: newId(), host: parsed.host, label: parsed.label, enabled: true });
  await saveState(state);
  input.value = "";
  state = await loadState();
  paint();
});

input.addEventListener("input", () => {
  input.removeAttribute("aria-invalid");
  errorNode.textContent = "";
});

document.querySelector("#open-options").addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes.state) return;
  state = await loadState();
  paint();
});

paint();
