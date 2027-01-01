import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  BASE_URL,
  DONE_CATEGORIES,
  addDaysToDateStr,
  bucketLabel,
  dateValueTimestamp,
  fetchAssignedTasks,
  fetchTaskDescription,
  fetchWorkspaceFolders,
  fetchWorkspaceLabels,
  fetchWorkspaceLists,
  fetchWorkspaceStatuses,
  fetchWorkspaces,
  formatBucketDate,
  formatDate,
  getTaskBucket,
  htmlToMarkdown,
  isDone,
  taskCompletedDateStr,
  taskDateStr,
  taskDeadlineTimestamp,
  taskDueDateStr,
  taskDueTimestamp,
  taskRef,
  taskStartDateStr,
  taskStartTimestamp,
  toDateStr,
  toLocalDateStr,
} = require("../.test-build/shared.js");

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
  return calls;
}

const jsonResponse = (payload, init = {}) => ({
  ok: init.ok ?? true,
  status: init.status ?? 200,
  json: async () => payload,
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

test("taskRef uses workspace slugs and falls back to the identifier", () => {
  const slugMap = new Map([[7, "demo"]]);
  assert.equal(taskRef(makeTask({ workspace_id: 7, identifier: 42 }), slugMap), "DEMO-42");
  assert.equal(taskRef(makeTask({ workspace_id: 9, identifier: 42 }), slugMap), "#42");
  assert.equal(BASE_URL, "https://api.getarca.app/api/v1");
});

test("isDone recognizes completed, done, and cancelled statuses", () => {
  assert.deepEqual([...DONE_CATEGORIES], ["done", "completed", "cancelled"]);
  assert.equal(isDone(makeTask({ status: { category: "done" } })), true);
  assert.equal(isDone(makeTask({ status: { category: "completed" } })), true);
  assert.equal(isDone(makeTask({ status: { category: "cancelled" } })), true);
  assert.equal(isDone(makeTask({ status: { category: "pending" } })), false);
  assert.equal(isDone(makeTask({ status: null })), false);
});

test("date conversion helpers keep local calendar dates", () => {
  assert.equal(toDateStr(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(toDateStr(new Date(2026, 10, 30)), "2026-11-30");
  assert.equal(toLocalDateStr(null), null);
  assert.equal(toLocalDateStr(undefined), null);
  assert.equal(toLocalDateStr("2026-05-09"), "2026-05-09");
  assert.equal(toLocalDateStr("not-a-date"), null);
  const localNoon = new Date(2026, 4, 9, 12, 30).toISOString();
  assert.equal(toLocalDateStr(localNoon), "2026-05-09");

  assert.equal(addDaysToDateStr("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysToDateStr("2026-03-01", -1), "2026-02-28");
  assert.equal(addDaysToDateStr("2024-02-28", 2), "2024-03-01");
});

test("task date helpers prefer due dates and fall back to start dates", () => {
  const task = makeTask({
    due_date: "2026-05-10T15:00:00.000Z",
    start_date: "2026-05-01",
    completed_at: "2026-05-11T08:00:00.000Z",
  });
  assert.equal(taskDueDateStr(task), toLocalDateStr(task.due_date));
  assert.equal(taskStartDateStr(task), "2026-05-01");
  assert.equal(taskCompletedDateStr(task), toLocalDateStr(task.completed_at));
  assert.equal(taskDateStr(task), taskDueDateStr(task));
  assert.equal(taskDateStr(makeTask({ start_date: "2026-05-01" })), "2026-05-01");
  assert.equal(taskDateStr(makeTask()), null);
});

test("dateValueTimestamp applies start/end boundaries to date-only values", () => {
  assert.equal(dateValueTimestamp(null), null);
  assert.equal(dateValueTimestamp(""), null);
  assert.equal(dateValueTimestamp("not-a-date"), null);
  assert.equal(
    dateValueTimestamp("2026-05-01"),
    new Date("2026-05-01T23:59:59.999").getTime(),
  );
  assert.equal(
    dateValueTimestamp("2026-05-01", "start"),
    new Date("2026-05-01T00:00:00.000").getTime(),
  );
  const iso = "2026-05-01T10:00:00.000Z";
  assert.equal(dateValueTimestamp(iso, "start"), new Date(iso).getTime());
  assert.equal(dateValueTimestamp(iso, "end"), new Date(iso).getTime());

  const task = makeTask({ due_date: "2026-05-02", start_date: "2026-05-01" });
  assert.equal(taskDueTimestamp(task), new Date("2026-05-02T23:59:59.999").getTime());
  assert.equal(taskStartTimestamp(task), new Date("2026-05-01T00:00:00.000").getTime());
  assert.equal(taskDeadlineTimestamp(task), taskDueTimestamp(task));
  assert.equal(taskDeadlineTimestamp(makeTask({ start_date: "2026-05-01" })), new Date("2026-05-01T00:00:00.000").getTime());
  assert.equal(taskDeadlineTimestamp(makeTask()), null);
});

test("getTaskBucket classifies overdue, active, upcoming, and unscheduled tasks", () => {
  const today = "2026-05-10";
  const tomorrow = "2026-05-11";
  const bucket = (overrides) => getTaskBucket(makeTask(overrides), today, tomorrow);

  assert.equal(bucket({ due_date: "2026-05-09" }), "overdue");
  assert.equal(bucket({ due_date: "2026-05-10" }), "today");
  assert.equal(bucket({ start_date: "2026-05-08" }), "today");
  assert.equal(bucket({ start_date: "2026-05-08", due_date: "2026-05-12" }), "today");
  assert.equal(bucket({ start_date: "2026-05-08", due_date: "2026-05-09" }), "overdue");
  assert.equal(bucket({ start_date: "2026-05-10" }), "today");
  assert.equal(bucket({ due_date: "2026-05-11" }), "tomorrow");
  assert.equal(bucket({ start_date: "2026-05-11" }), "tomorrow");
  assert.equal(bucket({ due_date: "2026-05-20", start_date: "2026-05-12" }), "2026-05-12");
  assert.equal(bucket({ due_date: "2026-05-20", start_date: "2026-05-02" }), "today");
  assert.equal(bucket({}), "no_due_date");
});

test("bucketLabel maps special buckets and formats concrete dates", () => {
  assert.equal(bucketLabel("overdue"), "Overdue");
  assert.equal(bucketLabel("today"), "Today");
  assert.equal(bucketLabel("tomorrow"), "Tomorrow");
  assert.equal(bucketLabel("no_due_date"), "No Due Date");
  assert.equal(bucketLabel("2026-05-20"), formatBucketDate("2026-05-20"));
  assert.equal(
    formatBucketDate("2026-05-20"),
    new Date("2026-05-20T00:00:00").toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    }),
  );
});

test("formatDate returns a placeholder or a locale date with optional time", () => {
  assert.equal(formatDate(null), "—");
  assert.equal(formatDate(undefined), "—");
  const iso = "2026-05-01T10:05:00.000Z";
  assert.equal(
    formatDate(iso),
    new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }),
  );
  assert.equal(
    formatDate(iso, true),
    new Date(iso).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  );
});

test("htmlToMarkdown converts rich task descriptions and embedded resources", () => {
  assert.equal(
    htmlToMarkdown("<h2>Hello</h2><p>Some <strong>bold</strong> and <em>italic</em>.</p>"),
    "## Hello\n\nSome **bold** and _italic_.",
  );
  assert.equal(
    htmlToMarkdown(
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>done item</p></li>' +
        '<li data-type="taskItem" data-checked="false"><p>open item</p></li></ul>',
    ),
    "- [x] done item\n- [ ] open item",
  );
  assert.equal(htmlToMarkdown("<p><s>old</s> <mark>bright</mark></p>"), "~~old~~ ==bright==");
  assert.equal(
    htmlToMarkdown('<div data-callout="true" data-callout-type="warning"><p>Careful now</p></div>'),
    "> [!WARNING]\n> Careful now",
  );
  assert.equal(
    htmlToMarkdown('<div data-type="collapsible"><p>Hidden details</p></div>'),
    "<details>\nHidden details\n</details>",
  );
  assert.equal(
    htmlToMarkdown(
      '<a data-type="link-preview-card" data-url="https://example.com/post" data-title="Example Post">x</a>',
    ),
    "[Example Post](https://example.com/post)",
  );
  assert.equal(
    htmlToMarkdown(
      '<p><span data-type="task-mention" data-identifier="42" data-title="Fix login" ' +
        'data-workspace-slug="demo">Fix login</span> <span data-type="task-mention" data-identifier="7">#7</span></p>',
    ),
    "Fix login (#DEMO-42) #7",
  );
  assert.equal(
    htmlToMarkdown(
      '<div data-type="document-embed" data-document-id="doc 1/2"></div>' +
        '<div data-type="mindmap-embed" data-mindmap-id="m-1"></div>' +
        '<div data-type="unknown-embed" data-id="x"></div>',
    ),
    "[Document](https://web.getarca.app/documents/editor?id=doc%201%2F2)\n\n" +
      "[Mindmap](https://web.getarca.app/mindmaps/editor?id=m-1)",
  );
  assert.equal(
    htmlToMarkdown('<div data-type="project-embed"></div>'),
    "",
  );
  assert.equal(
    htmlToMarkdown('<div data-type="mermaid" data-code="graph%20TD%3B%0A%20%20A--%3EB"></div>'),
    "```mermaid\ngraph TD;\n  A-->B\n```",
  );
  assert.equal(
    htmlToMarkdown('<div data-type="mermaid" data-code="%E0%A4%A"></div>'),
    "```mermaid\n%E0%A4%A\n```",
  );
});

test("API helpers send bearer auth and map errors consistently", async () => {
  const calls = mockFetch(async (url) => {
    if (url === `${BASE_URL}/me`) return jsonResponse({ id: 7, name: "Test User" });
    if (url === `${BASE_URL}/workspaces`) {
      return jsonResponse([{ id: 1, name: "Alpha", slug: "alpha" }]);
    }
    if (url === `${BASE_URL}/tasks/5`) return jsonResponse({ description: "<p>Details</p>" });
    if (url === `${BASE_URL}/tasks/6`) return jsonResponse({});
    if (url === `${BASE_URL}/tasks/7`) return jsonResponse({}, { ok: false, status: 404 });
    if (url === `${BASE_URL}/workspaces/1/lists`) return jsonResponse([{ id: 10, name: "Inbox" }]);
    if (url === `${BASE_URL}/workspaces/1/folders`) return jsonResponse([], { ok: false, status: 500 });
    if (url === `${BASE_URL}/workspaces/1/statuses`) return jsonResponse([], { ok: false, status: 500 });
    if (url === `${BASE_URL}/workspaces/1/labels`) return jsonResponse([], { ok: false, status: 500 });
    if (url === `${BASE_URL}/workspaces/2/lists`) return jsonResponse({}, { ok: false, status: 500 });
    throw new Error(`Unexpected URL ${url}`);
  });

  assert.deepEqual(await fetchWorkspaces("secret-token"), [{ id: 1, name: "Alpha", slug: "alpha" }]);
  assert.equal(await fetchTaskDescription(5, "secret-token"), "<p>Details</p>");
  assert.equal(await fetchTaskDescription(6, "secret-token"), null);
  assert.equal(await fetchTaskDescription(7, "secret-token"), null);
  assert.deepEqual(await fetchWorkspaceLists("secret-token", 1), [{ id: 10, name: "Inbox" }]);
  await assert.rejects(() => fetchWorkspaceLists("secret-token", 2), /Failed to fetch lists \(500\)/);
  assert.deepEqual(await fetchWorkspaceFolders("secret-token", 1), []);
  await assert.rejects(() => fetchWorkspaceStatuses("secret-token", 1), /Failed to fetch statuses \(500\)/);
  await assert.rejects(() => fetchWorkspaceLabels("secret-token", 1), /Failed to fetch labels \(500\)/);

  assert.equal(calls.length, 9);
  for (const call of calls) {
    assert.equal(call.init.headers.Authorization, "Bearer secret-token");
  }
  assert.equal(calls[0].url, `${BASE_URL}/workspaces`);
});

test("fetchWorkspaces rejects failed requests and accepts only arrays", async () => {
  mockFetch(async () => jsonResponse({}, { ok: false, status: 401 }));
  await assert.rejects(() => fetchWorkspaces("secret-token"), /Failed to fetch workspaces/);

  mockFetch(async () => jsonResponse({ not: "an array" }));
  assert.deepEqual(await fetchWorkspaces("secret-token"), []);
});

test("fetchAssignedTasks paginates workspace tasks and reports failed workspaces", async () => {
  const calls = mockFetch(async (url) => {
    if (url === `${BASE_URL}/me`) return jsonResponse({ id: 7, name: "Test User" });
    if (url === `${BASE_URL}/workspaces`) {
      return jsonResponse([
        { id: 1, name: "Alpha", slug: "alpha" },
        { id: 2, name: "Beta", slug: "beta" },
      ]);
    }
    if (url === `${BASE_URL}/workspaces/1/tasks?assignee_id=7&limit=100&page=1`) {
      return jsonResponse({ data: [makeTask({ id: 1, workspace_id: 1 })], total_pages: 2 });
    }
    if (url === `${BASE_URL}/workspaces/1/tasks?assignee_id=7&limit=100&page=2`) {
      return jsonResponse({ data: [makeTask({ id: 2, workspace_id: 1 })], total_pages: 2 });
    }
    if (url === `${BASE_URL}/workspaces/2/tasks?assignee_id=7&limit=100&page=1`) {
      return jsonResponse({}, { ok: false, status: 500 });
    }
    throw new Error(`Unexpected URL ${url}`);
  });

  const data = await fetchAssignedTasks("secret-token");
  assert.deepEqual(data.me, { id: 7, name: "Test User" });
  assert.deepEqual(data.workspaces.map((workspace) => workspace.id), [1, 2]);
  assert.deepEqual([...data.slugMap.entries()], [
    [1, "alpha"],
    [2, "beta"],
  ]);
  assert.deepEqual(data.tasks.map((task) => task.id).sort(), [1, 2]);
  assert.deepEqual(data.failedWorkspaces, ["Beta"]);
  assert.equal(calls.length, 5);
  for (const call of calls) {
    assert.equal(call.init.headers.Authorization, "Bearer secret-token");
  }
});
