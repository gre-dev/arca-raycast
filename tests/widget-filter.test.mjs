import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const api = require("@raycast/api");
const {
  WIDGET_OPTIONS,
  filterTasksByWidgetFilter,
  getCachedWidgetFilter,
  loadWidgetFilter,
  setWidgetFilter,
  subscribeWidgetFilter,
} = require("../.test-build/widget-filter.js");

const API_KEY = "  test-api-key  ";
const fingerprint = createHash("sha256").update(API_KEY.trim()).digest("hex").slice(0, 16);
const storageKey = (widgetName) => `widget-filter:${fingerprint}:${widgetName}`;
const cacheKey = (widgetName) => `widget-filter-state:${fingerprint}:${widgetName}`;

const defaultFilter = {
  workspaces: { mode: "all" },
  lists: { mode: "all" },
  statuses: { mode: "all" },
  priorities: { mode: "all" },
  labels: { mode: "all" },
};

beforeEach(() => {
  api.__resetRaycastStubs();
});

test("exposes the widget catalog used by filter preferences", () => {
  assert.deepEqual(
    WIDGET_OPTIONS.map((option) => option.name),
    [
      "planned-tasks",
      "my-tasks",
      "task-pulse",
      "today",
      "upcoming-load",
      "task-breakdown",
      "next-deadline",
    ],
  );
});

test("returns the default filter when nothing is stored", async () => {
  assert.deepEqual(getCachedWidgetFilter(undefined, "today"), defaultFilter);
  assert.deepEqual(await loadWidgetFilter(API_KEY, "today"), defaultFilter);
  assert.deepEqual(getCachedWidgetFilter(API_KEY, "today"), defaultFilter);
  assert.equal(await api.LocalStorage.getItem(storageKey("today")), undefined);
});

test("persists filters under an account-scoped hashed key and updates the cache", async () => {
  const filter = {
    workspaces: { mode: "specific", ids: [1, 2] },
    lists: { mode: "all" },
    statuses: { mode: "specific", ids: [7] },
    priorities: { mode: "specific", values: ["high", "urgent"] },
    labels: { mode: "all" },
  };

  await setWidgetFilter(API_KEY, "planned-tasks", filter);

  const storedRaw = await api.LocalStorage.getItem(storageKey("planned-tasks"));
  assert.deepEqual(JSON.parse(storedRaw), filter);
  const storedKeys = [...(await api.__getStubCacheKeys())];
  assert.ok(storedKeys.includes(cacheKey("planned-tasks")));
  assert.ok(!storedKeys.some((key) => key.includes("test-api-key")));
  assert.ok(!storageKey("planned-tasks").includes("test-api-key"));
  assert.deepEqual(getCachedWidgetFilter(API_KEY, "planned-tasks"), filter);
  assert.deepEqual(getCachedWidgetFilter("another-key", "planned-tasks"), defaultFilter);
});

test("migrates legacy per-widget local storage entries to the scoped key", async () => {
  await api.LocalStorage.setItem(
    "widget-filter:planned-tasks",
    JSON.stringify({ workspaces: { mode: "specific", ids: [1, 2] }, unknown: true }),
  );

  const loaded = await loadWidgetFilter(API_KEY, "planned-tasks");
  assert.deepEqual(loaded, {
    ...defaultFilter,
    workspaces: { mode: "specific", ids: [1, 2] },
  });
  assert.equal(await api.LocalStorage.getItem("widget-filter:planned-tasks"), undefined);
  assert.deepEqual(JSON.parse(await api.LocalStorage.getItem(storageKey("planned-tasks"))), loaded);
});

test("falls back to the default filter for unusable legacy local storage entries", async () => {
  await api.LocalStorage.setItem("widget-filter:today", "{broken");
  await api.LocalStorage.setItem("widget-workspace-filter:today", "not-json");
  assert.deepEqual(await loadWidgetFilter(API_KEY, "today"), defaultFilter);
});

test("falls back to legacy cached snapshots when local storage is empty", async () => {
  const cache = new api.Cache();
  cache.set("widget-workspace-filter:next-deadline", JSON.stringify({ mode: "specific", ids: [9] }));

  const loaded = await loadWidgetFilter(API_KEY, "next-deadline");
  assert.deepEqual(loaded, { ...defaultFilter, workspaces: { mode: "specific", ids: [9] } });
  assert.ok(!api.__getStubCacheKeys().includes("widget-workspace-filter:next-deadline"));
  assert.deepEqual(JSON.parse(await api.LocalStorage.getItem(storageKey("next-deadline"))), loaded);
});

test("sanitizes stored filters and rejects corrupt stored JSON", async () => {
  await api.LocalStorage.setItem(
    storageKey("today"),
    JSON.stringify({
      workspaces: { mode: "specific", ids: ["3", "bad", null, 4] },
      lists: { mode: "specific", ids: [] },
      statuses: { mode: "specific", ids: ["not-a-number"] },
      priorities: { mode: "specific", values: ["High", "", "low", 2] },
      labels: { mode: "specific", values: ["ignored"] },
    }),
  );

  assert.deepEqual(await loadWidgetFilter(API_KEY, "today"), {
    workspaces: { mode: "specific", ids: [3, 0, 4] },
    lists: { mode: "all" },
    statuses: { mode: "all" },
    priorities: { mode: "specific", values: ["High", "low", "2"] },
    labels: { mode: "all" },
  });

  await api.LocalStorage.setItem(storageKey("today"), "{broken");
  await assert.rejects(() => loadWidgetFilter(API_KEY, "today"), /Saved widget filters could not be read\./);
});

test("notifies only subscribers for the changed account and widget", async () => {
  const calls = [];
  const unsubscribeMatching = subscribeWidgetFilter(API_KEY, "today", () => calls.push("today"));
  const unsubscribeMatchingAgain = subscribeWidgetFilter(API_KEY, "today", () => calls.push("today-2"));
  const unsubscribeOtherWidget = subscribeWidgetFilter(API_KEY, "planned-tasks", () => calls.push("planned"));
  const unsubscribeOtherAccount = subscribeWidgetFilter("other-key", "today", () => calls.push("other"));

  await setWidgetFilter(API_KEY, "today", { ...defaultFilter, lists: { mode: "specific", ids: [5] } });
  assert.deepEqual(calls, ["today", "today-2"]);

  unsubscribeMatching();
  await setWidgetFilter(API_KEY, "today", defaultFilter);
  assert.deepEqual(calls, ["today", "today-2", "today-2"]);

  unsubscribeMatchingAgain();
  unsubscribeOtherWidget();
  unsubscribeOtherAccount();
  await setWidgetFilter(API_KEY, "today", defaultFilter);
  assert.deepEqual(calls, ["today", "today-2", "today-2"]);
});

const makeTask = (id, workspaceId, overrides = {}) => ({
  id,
  workspace_id: workspaceId,
  list_id: null,
  title: `Task ${id}`,
  description: null,
  priority: "none",
  identifier: id,
  due_date: null,
  start_date: null,
  created_at: "2026-05-01T10:00:00.000Z",
  status: null,
  assignees: [],
  ...overrides,
});

const data = {
  me: { id: 1, name: "Test User" },
  workspaces: [
    { id: 1, name: "Alpha", slug: "alpha" },
    { id: 2, name: "Beta", slug: "beta" },
    { id: 3, name: "Gamma", slug: "gamma" },
  ],
  slugMap: new Map([
    [1, "alpha"],
    [2, "beta"],
    [3, "gamma"],
  ]),
  tasks: [
    makeTask(1, 1, {
      list_id: 10,
      priority: "high",
      status: { id: 1, name: "Todo", icon: null, color: null, category: "pending" },
      labels: [{ id: 100, name: "Bug", color: "red" }],
    }),
    makeTask(2, 2, {
      list_id: 20,
      priority: "Low",
      status: { id: 2, name: "Doing", icon: null, color: null, category: "in_progress" },
      labels: [{ id: 101, name: "Feature", color: "blue" }],
    }),
    makeTask(3, 1, { priority: "" }),
    makeTask(4, 3, {
      list_id: 30,
      priority: "urgent",
      status: { id: 3, name: "Done", icon: null, color: null, category: "completed" },
      labels: [
        { id: 100, name: "Bug", color: "red" },
        { id: 101, name: "Feature", color: "blue" },
      ],
    }),
  ],
};

test("filterTasksByWidgetFilter returns all tasks when every scope is all", () => {
  const result = filterTasksByWidgetFilter(data, defaultFilter);
  assert.equal(result, data);
  assert.deepEqual(result.tasks.map((task) => task.id), [1, 2, 3, 4]);
});

test("filters by workspace and rebuilds workspaces, slugMap, and tasks", () => {
  const result = filterTasksByWidgetFilter(data, {
    ...defaultFilter,
    workspaces: { mode: "specific", ids: [1, 2] },
  });
  assert.deepEqual(result.workspaces.map((workspace) => workspace.slug), ["alpha", "beta"]);
  assert.deepEqual([...result.slugMap.entries()], [
    [1, "alpha"],
    [2, "beta"],
  ]);
  assert.deepEqual(result.tasks.map((task) => task.id), [1, 2, 3]);
  assert.equal(data.tasks.length, 4);
});

test("returns an empty dataset when selected workspaces do not exist", () => {
  const result = filterTasksByWidgetFilter(data, {
    ...defaultFilter,
    workspaces: { mode: "specific", ids: [99] },
  });
  assert.deepEqual(result.workspaces, []);
  assert.deepEqual(result.tasks, []);
  assert.equal(result.slugMap.size, 0);
});

test("filters lists, statuses, priorities, and labels including null handling", () => {
  const lists = filterTasksByWidgetFilter(data, {
    ...defaultFilter,
    lists: { mode: "specific", ids: [10, 30] },
  });
  assert.deepEqual(lists.tasks.map((task) => task.id), [1, 4]);

  const statuses = filterTasksByWidgetFilter(data, {
    ...defaultFilter,
    statuses: { mode: "specific", ids: [1, 3] },
  });
  assert.deepEqual(statuses.tasks.map((task) => task.id), [1, 4]);

  const priorities = filterTasksByWidgetFilter(data, {
    ...defaultFilter,
    priorities: { mode: "specific", values: ["HIGH", "none"] },
  });
  assert.deepEqual(priorities.tasks.map((task) => task.id), [1, 3]);

  const labels = filterTasksByWidgetFilter(data, {
    ...defaultFilter,
    labels: { mode: "specific", ids: [101] },
  });
  assert.deepEqual(labels.tasks.map((task) => task.id), [2, 4]);
});

test("combines every scope filter together", () => {
  const result = filterTasksByWidgetFilter(data, {
    workspaces: { mode: "specific", ids: [1, 2] },
    lists: { mode: "specific", ids: [10, 20] },
    statuses: { mode: "specific", ids: [1, 2] },
    priorities: { mode: "specific", values: ["high"] },
    labels: { mode: "specific", ids: [100] },
  });
  assert.deepEqual(result.tasks.map((task) => task.id), [1]);
  assert.deepEqual(result.workspaces.map((workspace) => workspace.id), [1, 2]);
});
