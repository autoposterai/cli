// Auto Poster AI SDK: a thin client for https://agent.autoposter.ai (no dependencies, Node 18+, Deno, Bun, browsers).

export const DEFAULT_BASE_URL = "https://agent.autoposter.ai";

export class AutoPosterError extends Error {
  constructor(message, status, body) {
    super(message);
    this.name = "AutoPosterError";
    this.status = status;
    this.body = body;
  }
}

export class AutoPoster {
  constructor({ apiKey, baseUrl, fetch: fetchImpl } = {}) {
    const env = globalThis.process?.env ?? {};
    this.apiKey = apiKey ?? env.AUTOPOSTER_API_KEY;
    this.baseUrl = (baseUrl ?? env.AUTOPOSTER_API_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.fetch = fetchImpl ?? globalThis.fetch.bind(globalThis);
    if (!this.apiKey) {
      throw new AutoPosterError("Missing API key. Create one at https://app.autoposter.ai/ai-agents", 0);
    }
  }

  async request(method, path, { query, body } = {}) {
    const qs = query
      ? new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString()
      : "";
    const res = await this.fetch(`${this.baseUrl}${path}${qs ? `?${qs}` : ""}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      // error is a string on some routes and { code, message } on auth failures
      const message = data.error?.message ?? data.error ?? data.message ?? `HTTP ${res.status}`;
      throw new AutoPosterError(String(message), res.status, data);
    }
    return data;
  }

  listAccounts() {
    return this.request("GET", "/v1/accounts");
  }

  getRules(query) {
    return this.request("GET", "/v1/rules", { query });
  }

  listPosts(query) {
    return this.request("GET", "/v1/posts", { query });
  }

  createPost(post) {
    return this.request("POST", "/v1/posts", { body: post });
  }

  getPost(id) {
    return this.request("GET", `/v1/posts/${encodeURIComponent(id)}`);
  }

  deletePost(id) {
    return this.request("DELETE", `/v1/posts/${encodeURIComponent(id)}`);
  }

  publishPost(id) {
    return this.request("POST", `/v1/posts/${encodeURIComponent(id)}/publish`);
  }

  getAnalytics(query) {
    return this.request("GET", "/v1/analytics", { query });
  }

  listMedia(query) {
    return this.request("GET", "/v1/media", { query });
  }

  getMediaUploadUrl(fileName, contentType) {
    return this.request("POST", "/v1/media/upload-url", { body: { fileName, contentType } });
  }

  /** Uploads bytes and returns { key, cdnUrl }; pass cdnUrl in createPost({ mediaUrls }). */
  async uploadMedia(data, fileName, contentType) {
    const { key, cdnUrl, directPutUrl } = await this.getMediaUploadUrl(fileName, contentType);
    const res = await this.fetch(directPutUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: data });
    if (!res.ok) throw new AutoPosterError(`Upload of ${fileName} failed: HTTP ${res.status}`, res.status, await res.text());
    return { key, cdnUrl };
  }

  listWebhooks() {
    return this.request("GET", "/v1/webhooks");
  }

  createWebhook(webhook) {
    return this.request("POST", "/v1/webhooks", { body: webhook });
  }

  deleteWebhook(id) {
    return this.request("DELETE", `/v1/webhooks/${encodeURIComponent(id)}`);
  }
  // Comments and DMs
  listComments(query) {
    return this.request("GET", "/v1/comments", { query: listQuery(query) });
  }

  replyToComment(id, text) {
    return this.request("POST", `/v1/comments/${enc(id)}/reply`, { body: { text } });
  }

  moderateComments(ids, action) {
    return this.request("POST", "/v1/comments/moderate", { body: { ids, action } });
  }

  draftCommentReplies(ids) {
    return this.request("POST", "/v1/comments/draft-replies", { body: { ids } });
  }

  listConversations(query) {
    return this.request("GET", "/v1/conversations", { query });
  }

  getConversation(accountId, participantId) {
    return this.request("GET", `/v1/conversations/${enc(accountId)}/${enc(participantId)}`);
  }

  sendDm(accountId, participantId, text) {
    return this.request("POST", `/v1/conversations/${enc(accountId)}/${enc(participantId)}/messages`, { body: { text } });
  }

  // Autoposting flows and scheduling
  listFlows() {
    return this.request("GET", "/v1/flows");
  }

  createFlow(flow) {
    return this.request("POST", "/v1/flows", { body: flow });
  }

  updateFlow(id, changes) {
    return this.request("PATCH", `/v1/flows/${enc(id)}`, { body: changes });
  }

  deleteFlow(id) {
    return this.request("DELETE", `/v1/flows/${enc(id)}`);
  }

  planWeek(plan) {
    return this.request("POST", "/v1/plan-week", { body: plan });
  }

  getTimeSlots(accountId) {
    return this.request("GET", `/v1/accounts/${enc(accountId)}/time-slots`);
  }

  setTimeSlots(accountId, days, times) {
    return this.request("PUT", `/v1/accounts/${enc(accountId)}/time-slots`, { body: { days, times } });
  }

  // AI media: each returns { jobId }; poll getAiJob or use waitForAiJob.
  generateImage(input) {
    return this.request("POST", "/v1/ai/images", { body: input });
  }

  generateVideo(input) {
    return this.request("POST", "/v1/ai/videos", { body: input });
  }

  editVideo(input) {
    return this.request("POST", "/v1/ai/video-edits", { body: input });
  }

  makeShorts(input) {
    return this.request("POST", "/v1/ai/shorts", { body: input });
  }

  createStoryVideo(input) {
    return this.request("POST", "/v1/ai/story-videos", { body: input });
  }

  createAdVideo(input) {
    return this.request("POST", "/v1/ai/ad-videos", { body: input });
  }

  getAiJob(jobId) {
    return this.request("GET", `/v1/ai/jobs/${enc(jobId)}`);
  }

  /** Polls getAiJob until it completes; a failed job throws (HTTP 400). */
  async waitForAiJob(jobId, { intervalMs = 5000, timeoutMs = 15 * 60 * 1000 } = {}) {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const job = await this.getAiJob(jobId);
      if (job.status === "completed") return job;
      if (Date.now() > end) throw new AutoPosterError(`AI job ${jobId} still ${job.status} after ${timeoutMs} ms`, 0, job);
      await new Promise((r) => setTimeout(r, intervalMs));
    }
  }

  // Insights, approvals, link in bio
  getInsights(query) {
    return this.request("GET", "/v1/insights", { query });
  }

  listApprovals(query) {
    return this.request("GET", "/v1/approvals", { query });
  }

  approvePosts(ids, note) {
    return this.request("POST", "/v1/approvals/approve", { body: { ids, note } });
  }

  declinePosts(ids, note) {
    return this.request("POST", "/v1/approvals/decline", { body: { ids, note } });
  }

  getLinkInBio(query) {
    return this.request("GET", "/v1/link-in-bio", { query });
  }

  addLinkInBioLink(link) {
    return this.request("POST", "/v1/link-in-bio/links", { body: link });
  }

  updateLinkInBioLink(linkId, changes) {
    return this.request("PATCH", `/v1/link-in-bio/links/${enc(linkId)}`, { body: changes });
  }

  removeLinkInBioLink(linkId, query) {
    return this.request("DELETE", `/v1/link-in-bio/links/${enc(linkId)}`, { query });
  }

  // Contacts and automations
  findContacts(query) {
    return this.request("GET", "/v1/contacts", { query: listQuery(query) });
  }

  topContacts(query) {
    return this.request("GET", "/v1/contacts/top", { query });
  }

  getContact(id) {
    return this.request("GET", `/v1/contacts/${enc(id)}`);
  }

  updateContact(id, changes) {
    return this.request("PATCH", `/v1/contacts/${enc(id)}`, { body: changes });
  }

  getAutomations() {
    return this.request("GET", "/v1/automations");
  }

  setAutomation(change) {
    return this.request("PUT", "/v1/automations", { body: change });
  }

  // Competitors
  listCompetitors() {
    return this.request("GET", "/v1/competitors");
  }

  addCompetitor(competitor) {
    return this.request("POST", "/v1/competitors", { body: competitor });
  }

  compareCompetitors(query) {
    return this.request("GET", "/v1/competitors/compare", { query });
  }

  refreshCompetitors(input = {}) {
    return this.request("POST", "/v1/competitors/refresh", { body: input });
  }

  removeCompetitor(id) {
    return this.request("DELETE", `/v1/competitors/${enc(id)}`);
  }
}

const enc = encodeURIComponent;

// Array filters go as comma-separated query values.
const listQuery = (q) =>
  q && Object.fromEntries(Object.entries(q).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : v]));

