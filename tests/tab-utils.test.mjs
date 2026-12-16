import assert from "node:assert/strict";
import test from "node:test";
import { activateBrowserTab, moveBrowserTab } from "../lib/chrome-actions.js";
import { getCurrentTabId, getDuplicatePlan, getPreviousActiveTabId, getTabLabel, getTitlePreview, matchesSearch, normalizeTitle, normalizeUrl } from "../lib/tab-utils.js";

test("normalizeTitle handles whitespace, width, and case", () => {
  assert.equal(normalizeTitle("  Ｔｅｓｔ   Page  "), "test page");
});

test("normalizeUrl canonicalizes host and empty fragment while preserving hash routes", () => {
  assert.equal(normalizeUrl("https://EXAMPLE.com:443/docs#"), "https://example.com/docs");
  assert.equal(normalizeUrl("https://EXAMPLE.com/app#/cluster-a"), "https://example.com/app#/cluster-a");
  assert.equal(normalizeUrl("https://EXAMPLE.com/docs#intro"), "https://example.com/docs#intro");
  assert.equal(normalizeUrl("not a URL"), "");
});

test("duplicate plan keeps the most recently accessed tab", () => {
  const plan = getDuplicatePlan([
    { id: 1, title: "Docs", url: "https://example.com/docs", active: false, pinned: true, lastAccessed: 100 },
    { id: 2, title: " docs ", url: "https://EXAMPLE.com/docs#", active: true, pinned: false, lastAccessed: 90 },
    { id: 3, title: "Other", url: "https://example.com/other", active: false }
  ]);
  assert.deepEqual(plan.keepIds, [1]);
  assert.deepEqual(plan.removeIds, [2]);
});

test("duplicate plan closes older inactive tabs before the newest tab", () => {
  const plan = getDuplicatePlan([
    { id: 4, title: "Inbox", url: "https://mail.example.com/inbox", pinned: false, lastAccessed: 300 },
    { id: 5, title: "Inbox", url: "https://mail.example.com/inbox", pinned: true, lastAccessed: 100 },
    { id: 6, title: "Inbox", url: "https://mail.example.com/inbox", pinned: false, lastAccessed: 400 }
  ]);
  assert.deepEqual(plan.keepIds, [6]);
  assert.deepEqual(plan.removeIds, [4, 5]);
});

test("duplicate plan uses active and pinned states only to break access-time ties", () => {
  const plan = getDuplicatePlan([
    { id: 7, title: "Tasks", url: "https://tasks.example.com/list", active: false, pinned: true, lastAccessed: 500 },
    { id: 8, title: "Tasks", url: "https://tasks.example.com/list", active: true, pinned: false, lastAccessed: 500 }
  ]);
  assert.deepEqual(plan.keepIds, [8]);
  assert.deepEqual(plan.removeIds, [7]);
});

test("duplicate plan detects the same Edge page when dynamic titles differ", () => {
  const plan = getDuplicatePlan([
    { id: 9, title: "(2) Inbox", url: "https://mail.example.com/inbox", lastAccessed: 100 },
    { id: 10, title: "Inbox", url: "https://mail.example.com/inbox", lastAccessed: 300 }
  ]);
  assert.deepEqual(plan.keepIds, [10]);
  assert.deepEqual(plan.removeIds, [9]);
});

test("duplicate plan does not close tabs with matching titles across different URLs", () => {
  const plan = getDuplicatePlan([
    { id: 11, title: "Documentation", url: "https://a.example/docs", lastAccessed: 200 },
    { id: 12, title: " documentation ", url: "https://b.example/docs", lastAccessed: 100 }
  ]);
  assert.deepEqual(plan.keepIds, []);
  assert.deepEqual(plan.removeIds, []);
});

test("duplicate plan keeps tabs with different hash routes or fragments", () => {
  const plan = getDuplicatePlan([
    { id: 13, title: "Console", url: "https://console.example.com/#/service-a", lastAccessed: 200 },
    { id: 14, title: "Console", url: "https://console.example.com/#/service-b", lastAccessed: 100 },
    { id: 15, title: "Sheet", url: "https://sheets.example.com/doc#gid=1", lastAccessed: 200 },
    { id: 16, title: "Sheet", url: "https://sheets.example.com/doc#gid=2", lastAccessed: 100 }
  ]);
  assert.deepEqual(plan.keepIds, []);
  assert.deepEqual(plan.removeIds, []);
});

test("duplicate plan prefers pendingUrl while a tab is navigating or loading", () => {
  const plan = getDuplicatePlan([
    { id: 17, title: "Console", url: "https://console.example.com/a", lastAccessed: 200 },
    { id: 18, title: "Console", url: "https://console.example.com/a", pendingUrl: "https://console.example.com/b", lastAccessed: 100 },
    { id: 19, title: "", url: "about:blank", pendingUrl: "https://example.com/one", lastAccessed: 100 },
    { id: 20, title: "", url: "about:blank", pendingUrl: "https://example.com/two", lastAccessed: 200 }
  ]);
  assert.deepEqual(plan.keepIds, []);
  assert.deepEqual(plan.removeIds, []);
});

test("tabs without valid URLs do not count as duplicates", () => {
  assert.equal(getDuplicatePlan([{ id: 1, title: "Same" }, { id: 2, title: "Same", url: "not-a-url" }]).removeIds.length, 0);
});

test("search matches both title and URL without case sensitivity", () => {
  const tab = { title: "Project Dashboard", url: "https://example.com/alpha" };
  assert.equal(matchesSearch(tab, "DASH"), true);
  assert.equal(matchesSearch(tab, "alpha"), true);
  assert.equal(matchesSearch(tab, "beta"), false);
});

test("tab labels use hostname and handle internal pages", () => {
  assert.equal(getTabLabel({ url: "https://www.example.com/path" }), "example.com");
  assert.equal(getTabLabel({ url: "chrome://settings/" }), "chrome");
  assert.equal(getTabLabel({ url: "not-a-url" }), "New tab");
  assert.equal(getTabLabel({ url: "not-a-url" }, "新标签页"), "新标签页");
});

test("title preview keeps the first characters without splitting emoji", () => {
  assert.equal(getTitlePreview("产品路线图 · Notion"), "产品路线图 · No…");
  assert.equal(getTitlePreview("😀标签页", 2), "😀标…");
  assert.equal(getTitlePreview("短标题"), "短标题");
  assert.equal(getTitlePreview("\u2063".repeat(20) + "物流监控需求", Infinity), "物流监控需求");
  assert.equal(getTitlePreview("👩‍💻开发文档", Infinity), "👩‍💻开发文档");
  assert.equal(getTitlePreview("这是一个超过十个字符的完整标题", Infinity), "这是一个超过十个字符的完整标题");
  assert.equal(getTitlePreview(" \u200B\u200E\uFEFF          【物流监控】隔日达/三日达"), "【物流监控】隔日达/…");
  assert.equal(getTitlePreview("\u200B   "), "Untitled");
});

test("previous active tab follows usage history rather than visual order", () => {
  const tabs = [
    { id: 1, index: 0, lastAccessed: 100 },
    { id: 2, index: 1, lastAccessed: 300 },
    { id: 3, index: 2, lastAccessed: 200 }
  ];
  assert.equal(getPreviousActiveTabId([1, 3, 2], 1, tabs), 3);
  assert.equal(getPreviousActiveTabId([1, 99, 2], 1, tabs), 2);
});

test("previous active tab falls back to lastAccessed when history is empty", () => {
  assert.equal(getPreviousActiveTabId([], 1, [
    { id: 1, lastAccessed: 500 },
    { id: 2, lastAccessed: 200 },
    { id: 3, lastAccessed: 400 }
  ]), 3);
  assert.equal(getPreviousActiveTabId([], 1, [{ id: 1, lastAccessed: 500 }]), null);
});

test("tab activation completes before focusing another window", async () => {
  const calls = [];
  const chromeApi = {
    tabs: { async update(id, options) { calls.push(["tab", id, options]); } },
    windows: { async update(id, options) { calls.push(["window", id, options]); } }
  };
  await activateBrowserTab(chromeApi, { id: 8, windowId: 12 });
  assert.deepEqual(calls, [
    ["tab", 8, { active: true }],
    ["window", 12, { focused: true }]
  ]);
});

test("tab movement appends a tab to the selected window", async () => {
  const calls = [];
  const chromeApi = {
    tabs: { async move(id, options) { calls.push([id, options]); return { id, ...options }; } }
  };
  const moved = await moveBrowserTab(chromeApi, 8, 12);
  assert.deepEqual(calls, [[8, { windowId: 12, index: -1 }]]);
  assert.deepEqual(moved, { id: 8, windowId: 12, index: -1 });
});

test("current tab is resolved from the window that opened the popup", () => {
  const tabs = [
    { id: 1, windowId: 10, active: true },
    { id: 2, windowId: 20, active: true },
    { id: 3, windowId: 20, active: false }
  ];
  assert.equal(getCurrentTabId(tabs, 20), 2);
  assert.equal(getCurrentTabId(tabs, 30), null);
});
