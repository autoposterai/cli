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
}
