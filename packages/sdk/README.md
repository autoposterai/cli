# @autoposter/sdk

Typed client for the [Auto Poster AI](https://autoposter.ai) API: schedule and publish posts to X, LinkedIn, Instagram, TikTok, YouTube, Threads, Facebook, Bluesky, Pinterest and more. Zero dependencies; Node 18+, Deno, Bun and browsers.

```ts
import { AutoPoster } from "@autoposter/sdk";

const ap = new AutoPoster({ apiKey: process.env.AUTOPOSTER_API_KEY });
const { accounts } = await ap.listAccounts();
await ap.createPost({ accountIds: [accounts[0].id], content: "Hello 👋", publishMode: "immediate" });
```

Beyond posting, the client covers the rest of the API:

```ts
const { comments } = await ap.listComments({ tab: "unread", limit: 20 });
await ap.replyToComment(comments[0].id, "Thanks!");          // key needs direct publishing
const { jobId } = await ap.makeShorts({ mediaId: "…", captions: true });
const job = await ap.waitForAiJob(jobId);
await ap.createFlow({ accountId: accounts[0].id, name: "Daily tips", mode: "ai_generated", metaPrompt: "One practical tip a day" });
const { totals, topPosts } = await ap.getInsights({ days: 30 });
```

Also: DMs, approvals, link in bio, contacts, comment-to-DM automations, time slots, competitors. See `index.d.ts` or the [API reference](https://agent.autoposter.ai/docs).

Get an API key at [app.autoposter.ai/ai-agents](https://app.autoposter.ai/ai-agents). Full docs: [github.com/autoposterai/cli](https://github.com/autoposterai/cli). MIT licensed.
