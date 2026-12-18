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


export type JobStart = { jobId: string; estimatedCredits?: number; [k: string]: unknown };
export type AiJob = { jobId: string; status: string; [k: string]: unknown };
type Q = Record<string, unknown>;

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

  // Comments and DMs (inbox:read via posts:read; replies/DMs need posts:create + direct publishing)
  listComments(query?: {
    accountIds?: string[] | string;
    tab?: "all" | "unread" | "needs_review" | "drafts";
    postId?: string;
    source?: "comments" | "reviews" | "ads";
    days?: number;
    limit?: number;
    offset?: number;
  }): Promise<{ comments: any[]; total?: number }>;
  replyToComment(id: string, text: string): Promise<{ success: boolean }>;
  moderateComments(ids: string[], action: "hide" | "unhide" | "delete" | "read" | "unread" | "approve_draft" | "discard_draft"): Promise<{ results: any[] }>;
  draftCommentReplies(ids: string[]): Promise<{ results: any[] }>;
  listConversations(query?: { accountId?: string; unreadOnly?: boolean; cursor?: string }): Promise<{ conversations: any[] }>;
  getConversation(accountId: string, participantId: string): Promise<{ messages: any[] }>;
  sendDm(accountId: string, participantId: string, text: string): Promise<{ success: boolean }>;

  // Autoposting flows and scheduling
  listFlows(): Promise<{ flows: any[] }>;
  createFlow(flow: {
    accountId: string;
    name: string;
    mode: "ai_generated" | "text_only" | "folder_media" | "mirror";
    metaPrompt?: string;
    folderId?: string;
    targetAccountIds?: string[];
    captionMode?: "original" | "rewrite";
    maxPostsPerDay?: number;
    requireApproval?: boolean;
    onExhaustion?: "loop" | "stop";
  }): Promise<{ flow: any }>;
  updateFlow(id: string, changes: {
    name?: string;
    metaPrompt?: string;
    requireApproval?: boolean;
    maxPostsPerDay?: number;
    onExhaustion?: "loop" | "stop";
    captionMode?: "original" | "rewrite";
    targetAccountIds?: string[];
    status?: "active" | "paused";
    restart?: boolean;
  }): Promise<{ flow: any }>;
  deleteFlow(id: string): Promise<{ success: boolean }>;
  planWeek(plan: { accountIds: string[]; caption: string; name?: string }): Promise<any>;
  getTimeSlots(accountId: string): Promise<{ slots: any[]; timezone?: string; nextFreeSlot?: string }>;
  setTimeSlots(accountId: string, days: string[], times: string[]): Promise<{ slots: any[] }>;

  // AI media (jobs over the confirm threshold need confirm: true)
  generateImage(input: { mode: "generate" | "edit" | "upscale" | "remove_background" | "character"; prompt?: string; mediaId?: string; aspectRatio?: string; scale?: number; confirm?: boolean }): Promise<JobStart>;
  generateVideo(input: { mode: "text_to_video" | "avatar"; prompt?: string; duration?: number; aspectRatio?: string; imageMediaId?: string; script?: string; voice?: string; confirm?: boolean }): Promise<JobStart>;
  editVideo(input: { mode: "subtitles" | "dub" | "voice_over"; mediaId: string; language?: string; subtitleStyle?: string; script?: string; voice?: string; confirm?: boolean }): Promise<JobStart>;
  makeShorts(input: { mediaId: string; maxClipDuration?: number; aspectRatio?: string; captions?: boolean; language?: string; confirm?: boolean }): Promise<JobStart>;
  createStoryVideo(input: { step: "script" | "render"; premise?: string; style?: string; minutes?: number; story?: Q; voice?: string; music?: string; confirm?: boolean }): Promise<JobStart>;
  createAdVideo(input: { step: "scripts" | "render"; url?: string; description?: string; imageMediaIds?: string[]; script?: Q; aspectRatio?: string; voice?: string; music?: string; confirm?: boolean }): Promise<JobStart>;
  getAiJob(jobId: string): Promise<AiJob>;
  waitForAiJob(jobId: string, options?: { intervalMs?: number; timeoutMs?: number }): Promise<AiJob>;

  // Insights, approvals, link in bio
  getInsights(query?: { days?: number; topPosts?: number }): Promise<{ totals: any; topPosts: any[] }>;
  listApprovals(query?: { cursor?: string }): Promise<{ posts: any[] }>;
  approvePosts(ids: string[], note?: string): Promise<any>;
  declinePosts(ids: string[], note?: string): Promise<any>;
  getLinkInBio(query?: { pageId?: string }): Promise<any>;
  addLinkInBioLink(link: { title: string; url: string; pageId?: string; active?: boolean }): Promise<any>;
  updateLinkInBioLink(linkId: string, changes: { title?: string; url?: string; active?: boolean; pageId?: string }): Promise<any>;
  removeLinkInBioLink(linkId: string, query?: { pageId?: string }): Promise<any>;

  // Contacts and automations
  findContacts(query?: { query?: string; labelIds?: string[] | string }): Promise<{ contacts: any[]; total?: number }>;
  topContacts(query?: { days?: number }): Promise<{ top: any[] }>;
  getContact(id: string): Promise<any>;
  updateContact(id: string, changes: { name?: string; note?: string; email?: string; phone?: string; labelIds?: string[] }): Promise<any>;
  getAutomations(): Promise<any>;
  setAutomation(change: {
    target: "dm_rule" | "dm_assistant" | "inbox";
    op?: "add" | "update" | "remove" | "enable" | "disable";
    ruleId?: string;
    accountId?: string;
    keywords?: string[];
    message?: string;
    publicReply?: string;
    postIds?: string[];
    requireFollow?: boolean;
    followPrompt?: string;
    mode?: "off" | "draft" | "auto";
    settings?: Q;
  }): Promise<any>;

  // Competitors (analytics plan or trial)
  listCompetitors(): Promise<{ competitors: any[] }>;
  addCompetitor(competitor: { platform: "instagram" | "facebook" | "twitter"; handle: string; accountId?: string; confirm?: boolean }): Promise<any>;
  compareCompetitors(query?: { accountId?: string; days?: number }): Promise<any>;
  /** X accounts cost credits: without confirm: true the reply is { needsConfirmation, estimatedCredits }. */
  refreshCompetitors(input?: { id?: string; confirm?: boolean }): Promise<any>;
  removeCompetitor(id: string): Promise<any>;
}
