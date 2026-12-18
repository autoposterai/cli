import { test } from "node:test";
import assert from "node:assert/strict";
import { AutoPoster, AutoPosterError } from "@autoposter/sdk";
import { main, resolveTargets } from "../packages/cli/src/cli.js";

const accounts = [
  { id: "a1", provider: "twitter", username: "acme", name: "Acme" },
  { id: "a2", provider: "linkedin", username: "acme-co", name: "Acme Co" },
  { id: "a3", provider: "instagram", username: "acme.ig", name: "Acme IG" },
  { id: "a4", provider: "instagram", username: "acme.shop", name: "Acme Shop" },
];

function fakeFetch(routes, calls = []) {
  return async (url, init = {}) => {
    calls.push({ url, ...init, body: init.body && JSON.parse(init.body) });
    const { pathname } = new URL(url);
    const [status, body] = routes[`${init.method} ${pathname}`] ?? [404, { error: "not found" }];
    return new Response(JSON.stringify(body), { status });
  };
}

test("resolveTargets: aliases, ids, handles, all", () => {
  assert.deepEqual(resolveTargets("x, linkedin", accounts), ["a1", "a2"]);
  assert.deepEqual(resolveTargets("a3,@acme.shop", accounts), ["a3", "a4"]);
  assert.deepEqual(resolveTargets("all", accounts), ["a1", "a2", "a3", "a4"]);
  assert.deepEqual(resolveTargets("x,twitter", accounts), ["a1"]);
});

test("resolveTargets: ambiguous, unknown and empty targets fail", () => {
  assert.throws(() => resolveTargets("instagram", accounts), /several accounts/);
  assert.throws(() => resolveTargets("tiktok", accounts), /No connected account/);
  assert.throws(() => resolveTargets("", accounts), /--to is required/);
});

test("SDK sends bearer auth, drops empty query params, raises API errors", async () => {
  const calls = [];
  const api = new AutoPoster({
    apiKey: "k_test",
    baseUrl: "https://example.test/",
    fetch: fakeFetch({
      "GET /v1/posts": [200, { posts: [] }],
      "GET /v1/posts/bad": [403, { error: "Forbidden" }],
      "GET /v1/accounts": [401, { error: { code: "unauthorized", message: "Valid API key required" } }],
    }, calls),
  });
  await api.listPosts({ status: "draft", limit: undefined });
  assert.equal(calls[0].url, "https://example.test/v1/posts?status=draft");
  assert.equal(calls[0].headers.Authorization, "Bearer k_test");
  await assert.rejects(api.getPost("bad"), (e) => e instanceof AutoPosterError && e.status === 403 && e.message === "Forbidden");
  await assert.rejects(api.listAccounts(), { status: 401, message: "Valid API key required" });
  assert.throws(() => new AutoPoster({ apiKey: "", fetch() {} }), /Missing API key/);
});

test("post command schedules to resolved accounts in the local timezone", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", fakeFetch({
    "GET /v1/accounts": [200, { workspace: { id: "w", name: "W" }, accounts }],
    "POST /v1/posts": [201, { success: true, postIds: ["p1", "p2"], status: "scheduled", message: "Scheduled 2 posts" }],
  }, calls));
  process.env.AUTOPOSTER_API_KEY = "k_test";
  const out = [];
  await main(["post", "Hello", "world", "--to", "x,linkedin", "--at", "2027-01-05T09:00", "--tz", "Europe/Berlin"], (s) => out.push(s));
  assert.deepEqual(calls[1].body, {
    accountIds: ["a1", "a2"],
    content: "Hello world",
    publishMode: "schedule",
    scheduledAt: "2027-01-05T09:00",
    timezone: "Europe/Berlin",
  });
  assert.equal(out[0], "Scheduled 2 posts\n  p1\n  p2");

  await main(["post", "Draft me", "--to", "a3", "--draft", "--json"], (s) => out.push(s));
  assert.equal(calls[3].body.publishMode, "draft");
  assert.equal(JSON.parse(out[1]).success, true);
});

test("SDK: inbox, flows, AI jobs and competitors hit the right routes", async () => {
  const calls = [];
  let polls = 0;
  const api = new AutoPoster({
    apiKey: "k_test",
    baseUrl: "https://example.test",
    fetch: async (url, init = {}) => {
      calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body) });
      if (url.includes("/v1/ai/jobs/j1")) return new Response(JSON.stringify({ jobId: "j1", status: ++polls < 2 ? "processing" : "completed" }));
      return new Response("{}");
    },
  });
  await api.listComments({ accountIds: ["a", "b"], tab: "unread" });
  await api.replyToComment("c/1", "hi");
  await api.sendDm("acc", "p1", "yo");
  await api.updateFlow("f1", { status: "paused" });
  await api.setTimeSlots("acc", ["mon"], ["09:00"]);
  await api.removeCompetitor("k1");
  const job = await api.waitForAiJob("j1", { intervalMs: 1 });
  assert.deepEqual(calls.slice(0, 6).map((c) => `${c.method} ${c.url.replace("https://example.test", "")}`), [
    "GET /v1/comments?accountIds=a%2Cb&tab=unread",
    "POST /v1/comments/c%2F1/reply",
    "POST /v1/conversations/acc/p1/messages",
    "PATCH /v1/flows/f1",
    "PUT /v1/accounts/acc/time-slots",
    "DELETE /v1/competitors/k1",
  ]);
  assert.deepEqual(calls[1].body, { text: "hi" });
  assert.deepEqual(calls[4].body, { days: ["mon"], times: ["09:00"] });
  assert.equal(job.status, "completed");
  assert.equal(polls, 2);
});

test("CLI: comments, flow pause and api passthrough", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", fakeFetch({
    "GET /v1/comments": [200, { comments: [{ id: "c1", platform: "instagram", author: "ann", text: "Love\nit" }] }],
    "PATCH /v1/flows/f1": [200, { flow: { id: "f1", status: "paused" } }],
    "GET /v1/insights": [200, { totals: [{ name: "Followers", total: "10", change: "+1%" }], topPosts: [] }],
  }, calls));
  process.env.AUTOPOSTER_API_KEY = "k_test";
  const out = [];
  await main(["comments", "--unread", "--limit", "5"], (s) => out.push(s));
  assert.equal(out[0], "c1  instagram  ann  Love it");
  assert.match(calls[0].url, /tab=unread&limit=5/);
  await main(["flow", "pause", "f1"], (s) => out.push(s));
  assert.deepEqual(calls[1].body, { status: "paused" });
  assert.equal(out[1], "Flow paused.");
  await main(["api", "get", "/v1/insights"], (s) => out.push(s));
  assert.equal(JSON.parse(out[2]).totals[0].name, "Followers");
  await assert.rejects(main(["flow", "stop", "f1"]), /Usage/);
});
