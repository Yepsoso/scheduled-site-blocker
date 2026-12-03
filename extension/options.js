import { formatWhen, newId, nextChange, normalizeSite, parseWallMinutes, periodSummary, blockingStatus } from "./core.js";
import { loadState, saveState } from "./store.js";

const enabledInput = document.querySelector("#enabled");
const siteForm = document.querySelector("#site-form");
const siteInput = document.querySelector("#site");
const siteError = document.querySelector("#site-error");
const periodForm = document.querySelector("#period-form");
const periodError = document.querySelector("#period-error");
const sitesNode = document.querySelector("#sites");
const periodsNode = document.querySelector("#periods");
const bypassesNode = document.querySelector("#bypasses");
const bypassEmpty = document.querySelector("#bypass-empty");
const statusNode = document.querySelector("#status");
const dialog = document.querySelector("#confirm");
const dialogBody = document.querySelector("#confirm-body");

let state = await loadState();

function statusText() {
  const now = new Date();
  const status = blockingStatus(state, now);
  const next = formatWhen(nextChange(state, now));
  if (!state.enabled) return `已关闭。下次变化：${next}`;
  if (status.active) {
    const name = status.period ? `（${status.period.name || "时间段"}）` : "（全天）";
    return `正在拦截 ${status.sites.length} 个网站${name}。下次变化：${next}`;
  }
  if (state.mode === "schedule" && state.periods.length === 0) return "还没有时间段，所以现在不会拦截。";
  return `当前不拦截。下次变化：${next}`;
}

function render() {
  enabledInput.checked = state.enabled;
  document.querySelector(`input[name="mode"][value="${state.mode}"]`).checked = true;
  statusNode.textContent = statusText();
  statusNode.className = `status-live ${blockingStatus(state, new Date()).active ? "on" : "off"}`;
  sitesNode.replaceChildren(...state.sites.map(siteItem));
  periodsNode.replaceChildren(...state.periods.map(periodItem));
  const bypasses = state.bypasses.filter((item) => item.until > Date.now());
  bypassesNode.replaceChildren(...bypasses.map(bypassItem));
  bypassEmpty.hidden = bypasses.length > 0;
}

function siteItem(site) {
  const li = document.createElement("li");
  const text = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = site.label || site.host;
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = site.enabled ? "拦截中" : "已暂停这个网站";
  text.append(name, meta);
  const actions = document.createElement("div");
  actions.className = "row";
  const toggle = button(site.enabled ? "暂停" : "恢复", "quiet", async () => {
    site.enabled = !site.enabled;
    await persist();
  });
  const remove = button("删除", "danger", () => confirmRemove(`网站 ${site.label || site.host}`, () => {
    state.sites = state.sites.filter((item) => item.id !== site.id);
    return persist();
  }));
  actions.append(toggle, remove);
  li.append(text, actions);
  return li;
}

function periodItem(period) {
  const li = document.createElement("li");
  const text = document.createElement("div");
  const name = document.createElement("strong");
  name.textContent = periodSummary(period);
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = period.enabled ? "启用" : "已暂停";
  text.append(name, meta);
  const actions = document.createElement("div");
  actions.className = "row";
  actions.append(
    button(period.enabled ? "暂停" : "恢复", "quiet", async () => {
      period.enabled = !period.enabled;
      await persist();
    }),
    button("删除", "danger", () => confirmRemove(periodSummary(period), () => {
      state.periods = state.periods.filter((item) => item.id !== period.id);
      return persist();
    })),
  );
  li.append(text, actions);
  return li;
}

function bypassItem(item) {
  const li = document.createElement("li");
  const text = document.createElement("div");
  text.textContent = `${item.host} · 到 ${formatWhen(new Date(item.until))}`;
  li.append(text, button("提前结束", "quiet", async () => {
    state.bypasses = state.bypasses.filter((entry) => entry.host !== item.host);
    await persist();
  }));
  return li;
}

function button(label, kind, onClick) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = kind;
  node.textContent = label;
  node.addEventListener("click", onClick);
  return node;
}

async function persist() {
  await saveState(state);
  state = await loadState();
  render();
}

function confirmRemove(label, action) {
  dialogBody.textContent = label;
  dialog.showModal();
  dialog.addEventListener("close", function handleClose() {
    dialog.removeEventListener("close", handleClose);
    if (dialog.returnValue === "delete") action();
  });
}

enabledInput.addEventListener("change", async () => {
  state.enabled = enabledInput.checked;
  await persist();
});

document.querySelectorAll('input[name="mode"]').forEach((input) => {
  input.addEventListener("change", async () => {
    if (!input.checked) return;
    state.mode = input.value;
    await persist();
  });
});

siteInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && (event.isComposing || event.keyCode === 229)) event.preventDefault();
});

siteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const parsed = normalizeSite(siteInput.value);
  if (parsed.error) {
    showFieldError(siteInput, siteError, parsed.error);
    return;
  }
  if (state.sites.some((site) => site.host === parsed.host)) {
    showFieldError(siteInput, siteError, "这个网站已经在名单里。");
    return;
  }
  clearFieldError(siteInput, siteError);
  state.sites.push({ id: newId(), host: parsed.host, label: parsed.label, enabled: true });
  siteInput.value = "";
  await persist();
  siteInput.focus();
});

siteInput.addEventListener("input", () => clearFieldError(siteInput, siteError));

periodForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = new FormData(periodForm);
  const start = String(data.get("start") || "");
  const end = String(data.get("end") || "");
  const days = data.getAll("day").map(Number);
  if (parseWallMinutes(start) == null || parseWallMinutes(end) == null || parseWallMinutes(start) === parseWallMinutes(end)) {
    periodError.textContent = "开始和结束不能相同。全天请改用上面的“全天拦截”。";
    document.querySelector("#start").focus();
    return;
  }
  if (days.length === 0) {
    periodError.textContent = "至少选一个星期。";
    periodForm.querySelector('input[name="day"]').focus();
    return;
  }
  periodError.textContent = "";
  state.periods.push({
    id: newId(),
    name: String(data.get("name") || "").trim() || `时段 ${state.periods.length + 1}`,
    start,
    end,
    days,
    enabled: true,
  });
  await persist();
});

function showFieldError(input, node, message) {
  input.setAttribute("aria-invalid", "true");
  node.textContent = message;
  input.focus();
}

function clearFieldError(input, node) {
  input.removeAttribute("aria-invalid");
  node.textContent = "";
}

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "local" || !changes.state) return;
  state = await loadState();
  render();
});

render();
