# Auto Poster AI CLI & SDK

Post to X, LinkedIn, Instagram, TikTok, YouTube, Threads, Facebook, Bluesky, Pinterest and more from your terminal, your CI, or your code.

```bash
npx @autoposter/cli login
npx @autoposter/cli post "Shipped v2 🚀" --to x,linkedin --media ./demo.mp4
```

Two packages, zero dependencies, MIT licensed:

| Package | What it is |
|---|---|
| [`@autoposter/cli`](packages/cli) | `autoposter` command for terminals, scripts and CI |
| [`@autoposter/sdk`](packages/sdk) | Typed JavaScript/TypeScript client for Node 18+, Deno, Bun and browsers |

Both talk to the hosted [Auto Poster AI](https://autoposter.ai) API, which handles the platform logins, media processing, scheduling and retries. You need a free account and an API key: **[get one here](https://app.autoposter.ai/ai-agents)**.

## CLI

```bash
npm i -g @autoposter/cli      # or use npx @autoposter/cli
autoposter login              # paste your API key (stored in ~/.config/autoposter, mode 600)
autoposter accounts           # see what's connected
```

Post now, schedule, or save a draft:

```bash
autoposter post "Hello from the terminal" --to x,linkedin,threads
autoposter post "New video is up" --to youtube,tiktok --media ./clip.mp4 --title "Launch day"
autoposter post "Weekly tip" --to all --at 2027-01-05T09:00          # your local time
autoposter post "Needs a second look" --to linkedin --draft
```

`--to` takes platform names (`x`, `linkedin`, `instagram`, `tiktok`, `youtube`, `threads`, `facebook`, `bluesky`, `pinterest`, ...), account IDs, `@usernames`, or `all`. If you have two accounts on one platform, pick one by `@username`.

Follow up:

```bash
autoposter posts --status scheduled
autoposter status <post-id>     # state + live link once published
autoposter publish <post-id>    # publish a draft
autoposter delete <post-id>
```

Inbox, approvals, flows and AI:

```bash
autoposter comments --unread                 # newest comments across accounts
autoposter reply <comment-id> "Thanks!"      # key needs "Allow direct publishing"
autoposter dms
autoposter dm <account-id> <participant-id> "Hi there"
autoposter approvals && autoposter approve <post-id>
autoposter flows && autoposter flow pause <flow-id>
autoposter insights --days 30
autoposter competitors
autoposter shorts <media-id> --wait          # long video -> captioned shorts
autoposter api GET /v1/link-in-bio           # anything else: https://agent.autoposter.ai/docs
```

Add `--json` to any command for machine-readable output.

### In CI

```yaml
- run: npx -y @autoposter/cli post "Released ${{ github.ref_name }} 🎉" --to x,linkedin
  env:
    AUTOPOSTER_API_KEY: ${{ secrets.AUTOPOSTER_API_KEY }}
```

Prefer a ready-made step? Use the [post-to-social-action](https://github.com/autoposterai/post-to-social-action) GitHub Action.

> API keys publish directly only when you turn on "direct publish" for the key. Otherwise posts wait for your approval in the Auto Poster AI app, which is a safe default for CI and AI agents.

## SDK

```bash
npm i @autoposter/sdk
```

```ts
import { AutoPoster } from "@autoposter/sdk";

const ap = new AutoPoster({ apiKey: process.env.AUTOPOSTER_API_KEY });

const { accounts } = await ap.listAccounts();
const { cdnUrl } = await ap.uploadMedia(await fs.readFile("demo.mp4"), "demo.mp4", "video/mp4");

const { postIds } = await ap.createPost({
  accountIds: accounts.map((a) => a.id),
  content: "Shipped v2 🚀",
  platformContent: { linkedin: "We just shipped v2. Here's what changed..." },
  mediaUrls: [cdnUrl],
  publishMode: "schedule",
  scheduledAt: "2027-01-05T09:00",
  timezone: "America/New_York",
});

console.log(await ap.getPost(postIds[0])); // { state, postLink, errorMessage, ... }
```

Methods: `listAccounts`, `listPosts`, `createPost`, `getPost`, `deletePost`, `publishPost`, `uploadMedia`, `getMediaUploadUrl`, `listMedia`, `getAnalytics`, `getRules`, `listWebhooks`, `createWebhook`, `deleteWebhook`. Errors throw `AutoPosterError` with `status` and `body`.

Full API reference: [OpenAPI spec](https://agent.autoposter.ai/openapi.json).

## Other ways to connect

- **AI assistants (Claude, Cursor, VS Code, Windsurf):** [`@autoposter/mcp`](https://github.com/autoposterai/mcp)
- **Agent skills:** [autoposterai/agent-skills](https://github.com/autoposterai/agent-skills)
- **No-code:** [n8n](https://github.com/autoposterai/n8n-nodes-autoposterai), [Activepieces](https://github.com/autoposterai/activepieces-piece-autoposter-ai), Zapier, Make, IFTTT

## Development

```bash
npm install
npm test
node packages/cli/bin/autoposter.js --help
```

Set `AUTOPOSTER_API_URL` to point the CLI and SDK at another API host.

## License

MIT
