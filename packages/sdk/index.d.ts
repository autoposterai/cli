export declare const DEFAULT_BASE_URL: string;

export declare class AutoPosterError extends Error {
  status: number;
  body: unknown;
}

export interface Account {
  id: string;
  provider: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  status: string;
}

export type PostState = "draft" | "scheduled" | "pending_approval" | "processing" | "posted" | "failed";

export interface Post {
  id: string;
  accountId: string;
  text: string;
  state: PostState | string;
  scheduledAt?: string;
  postedAt?: string | null;
  postLink: string | null;
  errorMessage: string | null;
}

export interface CreatePostInput {
  accountIds: string[];
  content?: string;
  /** Per-platform text overrides, keyed by provider (twitter, linkedin, ...). */
  platformContent?: Record<string, string>;
  mediaUrls?: string[];
  mediaIds?: string[];
  link?: string | false | { url: string; title?: string; description?: string; image?: string };
  /** Default "draft". "schedule" needs scheduledAt. "immediate" publishes, or asks for approval if the key can't publish directly. */
  publishMode?: "draft" | "schedule" | "immediate";
  scheduledAt?: string;
  timezone?: string;
  title?: string;
  instagramTrial?: "MANUAL" | "SS_PERFORMANCE";
}

export interface CreatePostResult {
  success: boolean;
  postIds: string[];
  status: string;
  scheduledAt?: string;
  timezone?: string;
  message?: string;
  preview?: Record<string, unknown>;
}

export interface AutoPosterOptions {
  /** Defaults to process.env.AUTOPOSTER_API_KEY. */
  apiKey?: string;
  /** Defaults to process.env.AUTOPOSTER_API_URL or https://agent.autoposter.ai. */
  baseUrl?: string;
  fetch?: typeof fetch;
}

export declare class AutoPoster {
  constructor(options?: AutoPosterOptions);
  apiKey: string;
  baseUrl: string;
  request<T = any>(method: string, path: string, options?: { query?: Record<string, unknown>; body?: unknown }): Promise<T>;
  listAccounts(): Promise<{ workspace: { id: string; name: string }; accounts: Account[] }>;
  getRules(query?: Record<string, unknown>): Promise<any>;
  listPosts(query?: { status?: PostState; since?: string; limit?: number }): Promise<{ posts: Post[] }>;
  createPost(post: CreatePostInput): Promise<CreatePostResult>;
  getPost(id: string): Promise<Post>;
  deletePost(id: string): Promise<{ success: boolean; message?: string }>;
  publishPost(id: string): Promise<{ success: boolean; status: string; message?: string }>;
  getAnalytics(query?: {
    level?: "posts" | "accounts";
    postId?: string;
    accountIds?: string;
    platform?: string;
    from?: string;
    to?: string;
    limit?: number;
    trial?: boolean;
  }): Promise<any>;
  listMedia(query?: Record<string, unknown>): Promise<any>;
  getMediaUploadUrl(fileName: string, contentType: string): Promise<{ key: string; cdnUrl: string; directPutUrl: string }>;
  uploadMedia(data: BodyInit, fileName: string, contentType: string): Promise<{ key: string; cdnUrl: string }>;
  listWebhooks(): Promise<any>;
  createWebhook(webhook: { url: string; events: Array<"post.published" | "post.failed"> }): Promise<any>;
  deleteWebhook(id: string): Promise<any>;
}
