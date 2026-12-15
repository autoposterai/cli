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
