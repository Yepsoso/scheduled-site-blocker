export const DEFAULT_STATE = {
  version: 1,
  enabled: true,
  mode: "schedule",
  sites: [],
  periods: [],
  bypasses: [],
};

const DAY_NAMES = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function dayName(day) {
  return DAY_NAMES[day] || "";
}

export function parseWallMinutes(value) {
  if (typeof value !== "string") return null;
  if (typeof Temporal !== "undefined" && Temporal.PlainTime) {
    try {
      const time = Temporal.PlainTime.from(value);
      return time.hour * 60 + time.minute;
    } catch {
      return null;
    }
  }
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function wallMinutes(date) {
  return date.getHours() * 60 + date.getMinutes();
}

export function normalizeSite(raw) {
  const text = String(raw || "").trim();
  if (!text) return { error: "请输入网站。" };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url;
  try {
    url = new URL(withScheme);
  } catch {
    return { error: "这个地址无法识别。请输入域名，例如 youtube.com。" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { error: "只能拦截 http 或 https 网站。" };
  }
  const host = url.hostname.replace(/\.$/, "").toLowerCase();
  if (!host || host === "localhost" || (!host.includes(".") && !host.includes(":"))) {
    return { error: "请输入完整域名，例如 youtube.com。" };
  }
  const typedHost = text
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
    .split(/[/?#]/)[0]
    .replace(/\.$/, "");
  const label = typedHost.replace(/^www\./i, "") || host.replace(/^www\./, "");
  return { host: host.replace(/^www\./, ""), label };
}

export function hostMatches(hostname, ruleHost) {
  const host = String(hostname || "").replace(/\.$/, "").toLowerCase().replace(/^www\./, "");
  return host === ruleHost || host.endsWith(`.${ruleHost}`);
}

export function hostRegex(host) {
  const escaped = host.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `^https?://(?:[^/?#]*\\.)?${escaped}(?::\\d+)?(?:[/?#]|$)`;
}

export function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.href;
  } catch {
    return null;
  }
}

export function activeBypasses(state, date) {
  const now = date.getTime();
  return (state.bypasses || []).filter((item) => item.until > now);
}

export function isBypassed(state, host, date) {
  return activeBypasses(state, date).some((item) => item.host === host);
}

export function isInPeriod(date, period) {
  if (!period?.enabled) return false;
  const start = parseWallMinutes(period.start);
  const end = parseWallMinutes(period.end);
  if (start == null || end == null || start === end) return false;
  const days = Array.isArray(period.days) ? period.days : [];
  const now = wallMinutes(date);
  const day = date.getDay();
  if (end > start) return days.includes(day) && now >= start && now < end;
  if (now >= start) return days.includes(day);
  return days.includes((day + 6) % 7);
}

export function blockingStatus(state, date) {
  const bypasses = activeBypasses(state, date);
  const sites = (state.sites || []).filter(
    (site) => site.enabled && !bypasses.some((item) => item.host === site.host),
  );
  if (!state.enabled || sites.length === 0) {
    return { active: false, sites: [], period: null, bypasses };
  }
  if (state.mode === "always") return { active: true, sites, period: null, bypasses };
  const period = (state.periods || []).find((item) => isInPeriod(date, item)) || null;
  return { active: Boolean(period), sites: period ? sites : [], period, bypasses };
}

export function nextChange(state, now) {
  const current = blockingStatus(state, now).active;
  const start = new Date(now.getTime());
  start.setSeconds(0, 0);
  start.setMinutes(start.getMinutes() + 1);
  for (let i = 0; i < 8 * 24 * 60; i += 1) {
    const candidate = new Date(start.getTime() + i * 60000);
    if (blockingStatus(state, candidate).active !== current) return candidate;
  }
  return null;
}

export function formatWhen(date) {
  if (!date) return "近期不会变化";
  return date.toLocaleString("zh-CN", {
    weekday: "short",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function periodSummary(period) {
  const days = [...(period.days || [])].sort((a, b) => a - b).map(dayName).join("、");
  const span = `${period.start}–${period.end}`;
  const overnight = parseWallMinutes(period.end) < parseWallMinutes(period.start) ? "，跨天" : "";
  return `${period.name || "未命名时段"} · ${days || "未选星期"} · ${span}${overnight}`;
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
