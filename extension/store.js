import { DEFAULT_STATE } from "./core.js";

export function normalizeState(input) {
  const state = { ...DEFAULT_STATE, ...(input || {}) };
  state.enabled = Boolean(state.enabled);
  state.mode = state.mode === "always" ? "always" : "schedule";
  state.sites = Array.isArray(state.sites) ? state.sites : [];
  state.periods = Array.isArray(state.periods) ? state.periods : [];
  state.bypasses = Array.isArray(state.bypasses) ? state.bypasses : [];
  return state;
}

export async function loadState() {
  const stored = await chrome.storage.local.get("state");
  return normalizeState(stored.state);
}

export async function saveState(state) {
  await chrome.storage.local.set({ state: normalizeState(state) });
}
