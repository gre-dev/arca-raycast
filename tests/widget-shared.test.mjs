import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const api = require("@raycast/api");
const {
  BASE_URL,
  formatBucketDate,
  taskRef,
  toDateStr,
} = require("../.test-build/shared.js");
const {
  buildTaskPrompt,
  errorAccessory,
  errorSubtitle,
  fetchAssignedTasksCached,
  priorityIcon,
  priorityRank,
  statusAccessory,
  taskDateAccessory,
  todayStrings,
} = require("../.test-build/widget-shared.js");

const originalFetch = globalThis.fetch;

beforeEach(() => {
  api.__resetRaycastStubs();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  mock.timers.reset();
});

const makeTask = (overrides = {}) => ({
  id: 1,
  workspace_id: 1,
  list_id: null,
  title: "Task",
  description: null,
  priority: "none",
  identifier: 5,
  due_date: null,
  start_date: null,
  created_at: "2026-05-01T10:00:00.000Z",
  status: null,
  assignees: [],
  ...overrides,
});

test("priorityRank orders priorities and defaults unknown values to none", () => {
  assert.equal(priorityRank(makeTask({ priority: "urgent" })), 0);
  assert.equal(priorityRank(makeTask({ priority: "high" })), 1);
  assert.equal(priorityRank(makeTask({ priority: "medium" })), 2);
  assert.equal(priorityRank(makeTask({ priority: "low" })), 3);
  assert.equal(priorityRank(makeTask({ priority: "none" })), 4);
  assert.equal(priorityRank(makeTask({ priority: "" })), 4);
  assert.equal(priorityRank(makeTask({ priority: "unknown" })), 4);
});

test("priorityIcon maps priority to icon and tint with a fallback", () => {
  assert.deepEqual(priorityIcon(makeTask({ priority: "urgent" })), {
    source: "FullSignal",
    tintColor: "Red",
  });
  assert.deepEqual(priorityIcon(makeTask({ priority: "high" })), {
    source: "Signal3",
    tintColor: "SecondaryText",
  });
  assert.deepEqual(priorityIcon(makeTask({ priority: "low" })), {
    source: "Signal1",
    tintColor: "SecondaryText",
  });
  assert.deepEqual(priorityIcon(makeTask({ priority: "not-real" })), {
    source: "Signal0",
    tintColor: "SecondaryText",
  });
});

test("taskDateAccessory formats overdue counts and today", () => {
  const today = "2026-05-10";
  const tomorrow = "2026-05-11";
  const accessory = (overrides) => taskDateAccessory(makeTask(overrides), today, tomorrow);

  assert.deepEqual(accessory({ due_date: "2026-05-08" }), {
    text: { value: "-2d", color: "Red" },
    tooltip: `Overdue by 2 days — was due ${formatBucketDate("2026-05-08")}`,
  });
  assert.deepEqual(accessory({ due_date: "2026-05-09" }), {
    text: { value: "-1d", color: "Red" },
    tooltip: `Overdue by 1 day — was due ${formatBucketDate("2026-05-09")}`,
  });
  assert.deepEqual(accessory({ due_date: today }), {
    text: { value: "Today", color: "Orange" },
    tooltip: `Due ${formatBucketDate(today)}`,
  });
  assert.deepEqual(accessory({ start_date: today }), {
    text: { value: "Today", color: "Orange" },
    tooltip: `Starts ${formatBucketDate(today)}`,
  });
});

test("taskDateAccessory describes started and upcoming tasks", () => {
  const today = "2026-05-10";
  const tomorrow = "2026-05-11";
  const accessory = (overrides) => taskDateAccessory(makeTask(overrides), today, tomorrow);

  assert.deepEqual(accessory({ start_date: "2026-05-02" }), {
    text: "Started",
    tooltip: `Started ${formatBucketDate("2026-05-02")}`,
  });
  assert.deepEqual(accessory({ start_date: "2026-05-02", due_date: "2026-05-20" }), {
    text: "Started",
    tooltip: `Started ${formatBucketDate("2026-05-02")} · due ${formatBucketDate("2026-05-20")}`,
  });
  assert.deepEqual(accessory({ due_date: tomorrow }), {
    text: { value: "Tomorrow" },
    tooltip: `Due ${formatBucketDate(tomorrow)}`,
  });
  assert.deepEqual(accessory({ start_date: tomorrow }), {
    text: { value: "Tomorrow" },
    tooltip: `Starts ${formatBucketDate(tomorrow)}`,
  });
  assert.deepEqual(accessory({ due_date: "2026-05-20" }), {
    text: formatBucketDate("2026-05-20"),
    tooltip: `Due ${formatBucketDate("2026-05-20")}`,
  });
  assert.deepEqual(accessory({ start_date: "2026-05-20" }), {
    text: formatBucketDate("2026-05-20"),
    tooltip: `Starts ${formatBucketDate("2026-05-20")}`,
  });
  assert.equal(accessory({}), undefined);
});

test("statusAccessory maps status categories to colors", () => {
  assert.equal(statusAccessory(makeTask()), undefined);
  assert.deepEqual(statusAccessory(makeTask({ status: { name: "Todo", category: "pending" } })), {
    text: { value: "Todo", color: "SecondaryText" },
  });
  assert.deepEqual(statusAccessory(makeTask({ status: { name: "Doing", category: "in_progress" } })), {
    text: { value: "Doing", color: "Orange" },
  });
  assert.deepEqual(statusAccessory(makeTask({ status: { name: "Done", category: "completed" } })), {
    text: { value: "Done", color: "Green" },
  });
  assert.deepEqual(statusAccessory(makeTask({ status: { name: "Dropped", category: "cancelled" } })), {
    text: { value: "Dropped", color: "Red" },
  });
  assert.deepEqual(statusAccessory(makeTask({ status: { name: "Other", category: "custom" } })), {
    text: { value: "Other", color: "SecondaryText" },
  });
});

test("error helpers expose fallbacks for cards and accessories", () => {
  assert.equal(errorAccessory(null), undefined);
  assert.equal(errorAccessory(""), undefined);
  assert.deepEqual(errorAccessory("Request failed"), {
    icon: { source: "ExclamationMark", tintColor: "Orange" },
    tooltip: "Request failed",
  });
  assert.equal(errorSubtitle(null), "Something went wrong");
  assert.equal(errorSubtitle("Request failed"), "Request failed");
});

test("todayStrings returns consecutive local calendar dates", () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(2026, 11, 31, 12, 0, 0) });
  assert.deepEqual(todayStrings(), { todayStr: "2026-12-31", tomorrowStr: "2027-01-01" });
});

test("buildTaskPrompt includes the task reference, title, and description", () => {
  const prompt = buildTaskPrompt(
    makeTask({ workspace_id: 7, identifier: 42, title: "Fix the login bug" }),
    new Map([[7, "demo"]]),
    "Open the login form and handle expired sessions.",
  );
  assert.equal(
    prompt,
    "Start implementation of the following Arca task:\n\n" +
      "Task ID: DEMO-42\n" +
      "Task Title: Fix the login bug\n\n" +
      "Description:\n" +
      "Open the login form and handle expired sessions.",
  );
  assert.equal(toDateStr(new Date(2026, 11, 31)), "2026-12-31");
  assert.equal(taskRef(makeTask({ identifier: 3 }), new Map()), "#3");
});

test("fetchAssignedTasksCached caches successful responses with a hashed key and expires after TTL", async () => {
  let fetchCount = 0;
  globalThis.fetch = async (url) => {
    fetchCount++;
    if (String(url) === `${BASE_URL}/me`) return { ok: true, json: async () => ({ id: 7, name: "Test User" }) };
    if (String(url) === `${BASE_URL}/workspaces`) {
      return { ok: true, json: async () => [{ id: 1, name: "Alpha", slug: "alpha" }] };
    }
    if (String(url).includes("/workspaces/1/tasks")) {
      return { ok: true, json: async () => ({ data: [makeTask({ id: 11 })], total_pages: 1 }) };
    }
    throw new Error(`Unexpected URL ${url}`);
  };
  mock.timers.enable({ apis: ["Date"], now: 1_000_000 });

  const apiKey = "test-api-key";
  const first = await fetchAssignedTasksCached(apiKey);
  assert.equal(fetchCount, 3);
  assert.deepEqual(first.tasks.map((task) => task.id), [11]);
  assert.deepEqual([...first.slugMap.entries()], [[1, "alpha"]]);

  const second = await fetchAssignedTasksCached(apiKey);
  assert.equal(fetchCount, 3);
  assert.deepEqual(second.tasks.map((task) => task.id), [11]);

  const fingerprint = createHash("sha256").update(apiKey).digest("hex").slice(0, 16);
  const keys = api.__getStubCacheKeys();
  assert.ok(keys.includes(`widget-assigned-tasks-v1:${fingerprint}`));
  assert.ok(!keys.some((key) => key.includes(apiKey)));

  mock.timers.tick(30_001);
  await fetchAssignedTasksCached(apiKey);
  assert.equal(fetchCount, 6);
});

test("fetchAssignedTasksCached does not cache responses with failed workspaces or recover from corrupt cache", async () => {
  let fetchCount = 0;
  globalThis.fetch = async (url) => {
    fetchCount++;
    if (String(url) === `${BASE_URL}/me`) return { ok: true, json: async () => ({ id: 7, name: "Test User" }) };
    if (String(url) === `${BASE_URL}/workspaces`) {
      return { ok: true, json: async () => [{ id: 1, name: "Alpha", slug: "alpha" }] };
    }
    if (String(url).includes("/workspaces/1/tasks")) {
      return { ok: false, status: 500, json: async () => ({}) };
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  const first = await fetchAssignedTasksCached("failed-key");
  assert.deepEqual(first.failedWorkspaces, ["Alpha"]);
  assert.equal(fetchCount, 3);
  const fingerprint = createHash("sha256").update("failed-key").digest("hex").slice(0, 16);
  assert.ok(!api.__getStubCacheKeys().includes(`widget-assigned-tasks-v1:${fingerprint}`));
  await fetchAssignedTasksCached("failed-key");
  assert.equal(fetchCount, 6);

  // Corrupt cached data is discarded and replaced by a fresh successful fetch.
  const cache = new api.Cache();
  cache.set(`widget-assigned-tasks-v1:${fingerprint}`, "{broken");
  globalThis.fetch = async (url) => {
    if (String(url) === `${BASE_URL}/me`) return { ok: true, json: async () => ({ id: 8, name: "Test User" }) };
    if (String(url) === `${BASE_URL}/workspaces`) return { ok: true, json: async () => [] };
    throw new Error(`Unexpected URL ${url}`);
  };
  const recovered = await fetchAssignedTasksCached("failed-key");
  assert.deepEqual(recovered.workspaces, []);
  assert.ok(api.__getStubCacheKeys().includes(`widget-assigned-tasks-v1:${fingerprint}`));
});
