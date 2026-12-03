import assert from "node:assert/strict";
import {
  blockingStatus,
  hostMatches,
  hostRegex,
  isInPeriod,
  normalizeSite,
  safeHttpUrl,
} from "../extension/core.js";

const mondayMorning = new Date(2026, 2, 2, 9, 30, 0);
const weekday = {
  enabled: true,
  days: [1, 2, 3, 4, 5],
  start: "09:00",
  end: "12:00",
};
const overnight = {
  enabled: true,
  days: [1],
  start: "22:00",
  end: "07:00",
};

assert.equal(isInPeriod(mondayMorning, weekday), true);
assert.equal(isInPeriod(new Date(2026, 2, 2, 12, 0, 0), weekday), false);
assert.equal(isInPeriod(new Date(2026, 2, 7, 10, 0, 0), weekday), false);
assert.equal(isInPeriod(new Date(2026, 2, 2, 23, 0, 0), overnight), true);
assert.equal(isInPeriod(new Date(2026, 2, 3, 6, 30, 0), overnight), true);
assert.equal(isInPeriod(new Date(2026, 2, 3, 22, 30, 0), overnight), false);

const site = normalizeSite("https://www.YouTube.com/watch?v=1");
assert.equal(site.host, "youtube.com");
assert.equal(normalizeSite("chrome://extensions").error.includes("http"), true);
assert.equal(hostMatches("m.youtube.com", "youtube.com"), true);
assert.equal(hostMatches("notyoutube.com", "youtube.com"), false);
assert.equal(hostMatches("youtube.com.evil.com", "youtube.com"), false);
assert.match("https://music.youtube.com/feed", new RegExp(hostRegex("youtube.com"), "i"));
assert.doesNotMatch("https://notyoutube.com/", new RegExp(hostRegex("youtube.com"), "i"));
assert.equal(safeHttpUrl("javascript:alert(1)"), null);

const state = {
  enabled: true,
  mode: "schedule",
  sites: [{ host: "youtube.com", enabled: true }],
  periods: [{ ...weekday, name: "上午" }],
  bypasses: [],
};
assert.equal(blockingStatus(state, mondayMorning).active, true);
assert.equal(blockingStatus({ ...state, enabled: false }, mondayMorning).active, false);
assert.equal(blockingStatus({
  ...state,
  bypasses: [{ host: "youtube.com", until: mondayMorning.getTime() + 60000 }],
}, mondayMorning).active, false);

console.log("core tests passed");
