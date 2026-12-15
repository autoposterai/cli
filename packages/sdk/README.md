# @autoposter/sdk

Typed client for the [Auto Poster AI](https://autoposter.ai) API: schedule and publish posts to X, LinkedIn, Instagram, TikTok, YouTube, Threads, Facebook, Bluesky, Pinterest and more. Zero dependencies; Node 18+, Deno, Bun and browsers.

```ts
import { AutoPoster } from "@autoposter/sdk";

const ap = new AutoPoster({ apiKey: process.env.AUTOPOSTER_API_KEY });
const { accounts } = await ap.listAccounts();
await ap.createPost({ accountIds: [accounts[0].id], content: "Hello 👋", publishMode: "immediate" });
```

Get an API key at [app.autoposter.ai/ai-agents](https://app.autoposter.ai/ai-agents). Full docs: [github.com/autoposterai/cli](https://github.com/autoposterai/cli). MIT licensed.
