import { parseArgs } from "node:util";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join, basename, extname } from "node:path";
import { createInterface } from "node:readline";
import { AutoPoster, AutoPosterError } from "@autoposter/sdk";

const VERSION = "0.2.0";
const CONFIG_DIR = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "autoposter");
const CONFIG_FILE = join(CONFIG_DIR, "config.json");
const KEYS_URL = "https://app.autoposter.ai/ai-agents";

const HELP = `autoposter ${VERSION}: post to social media from your terminal

Usage:
  autoposter login [--key <api-key>]     Save your API key (${KEYS_URL})
  autoposter logout                      Forget the saved key
  autoposter accounts                    List connected accounts
  autoposter post <text> --to <targets>  Publish now (or send for approval)
      --to x,linkedin | <account id> | @username | all
      --media <file-or-url>              Attach media (repeatable)
      --at <datetime>                    Schedule, e.g. 2027-01-05T09:00 (your local time)
      --tz <iana zone>                   Timezone for --at (default: this machine's)
      --draft                            Save as draft instead of publishing
      --title <title>                    Title for YouTube, Pinterest, ...
      --link <url>                       Link card URL (posts without media)
  autoposter posts [--status <s>] [--limit <n>]
  autoposter status <post-id>
  autoposter publish <post-id>           Publish a draft or approve a pending post
  autoposter delete <post-id>            Delete a draft or scheduled post

  autoposter comments [--unread] [--limit <n>]   Recent comments
  autoposter reply <comment-id> <text>           Reply publicly (key needs direct publishing)
  autoposter dms                                 DM conversations
  autoposter dm <account-id> <participant-id> <text>
  autoposter approvals                           Posts waiting for approval
  autoposter approve|decline <post-id...> [--note <text>]
  autoposter flows                               Autoposting flows
  autoposter flow pause|resume|delete <flow-id>
  autoposter insights [--days <n>]               Totals and top posts
  autoposter competitors                         Tracked competitors
  autoposter image <prompt> [--wait]             Generate an AI image
  autoposter shorts <media-id> [--wait]          Cut a long video into captioned shorts
  autoposter job <job-id>                        AI job status and result
  autoposter api <METHOD> <path> [--data <json>] Call any endpoint (https://agent.autoposter.ai/docs)

Global: --json (machine-readable output), --help, --version
Env: AUTOPOSTER_API_KEY, AUTOPOSTER_API_URL`;

const ALIASES = { x: "twitter", ig: "instagram", fb: "facebook", yt: "youtube", gbp: "google_business" };

const MIME = {
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp",
  ".heic": "image/heic", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".m4v": "video/x-m4v",
  ".pdf": "application/pdf",
};

/** Turns --to tokens into account IDs. Throws on unknown or ambiguous targets. */
export function resolveTargets(to, accounts) {
  const tokens = to.split(",").map((t) => t.trim()).filter(Boolean);
  if (!tokens.length) throw new Error("--to is required, e.g. --to x,linkedin (see `autoposter accounts`)");
  if (tokens.length === 1 && tokens[0].toLowerCase() === "all") return accounts.map((a) => a.id);
  const ids = new Set();
  for (const raw of tokens) {
    const t = raw.toLowerCase();
    const byId = accounts.find((a) => a.id === raw);
    if (byId) { ids.add(byId.id); continue; }
    const handle = t.replace(/^@/, "");
    const byName = accounts.filter((a) => a.username?.toLowerCase() === handle);
    if (byName.length === 1) { ids.add(byName[0].id); continue; }
    const provider = ALIASES[t] || t;
    const byProvider = accounts.filter((a) => a.provider === provider);
    if (byProvider.length === 1) { ids.add(byProvider[0].id); continue; }
    if (byProvider.length > 1 || byName.length > 1) {
      const list = (byProvider.length ? byProvider : byName).map((a) => `${a.id} (@${a.username || a.name})`).join(", ");
      throw new Error(`"${raw}" matches several accounts: ${list}. Use an account id or @username.`);
    }
    throw new Error(`No connected account matches "${raw}". Run \`autoposter accounts\` to see them.`);
  }
  return [...ids];
}

async function loadKey() {
  if (process.env.AUTOPOSTER_API_KEY) return process.env.AUTOPOSTER_API_KEY;
  try {
    return JSON.parse(await readFile(CONFIG_FILE, "utf8")).apiKey;
  } catch {
    return undefined;
  }
}

function promptHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(question);
    rl._writeToOutput = () => {}; // hide the key while typing
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

async function client() {
  const apiKey = await loadKey();
  if (!apiKey) throw new Error(`Not logged in. Run \`autoposter login\` or set AUTOPOSTER_API_KEY (get a key at ${KEYS_URL}).`);
  return new AutoPoster({ apiKey });
}

async function mediaUrl(api, item) {
  if (/^https?:\/\//i.test(item)) return item;
  const contentType = MIME[extname(item).toLowerCase()];
  if (!contentType) throw new Error(`Unsupported file type: ${item}`);
  const { cdnUrl } = await api.uploadMedia(await readFile(item), basename(item), contentType);
  return cdnUrl;
}

const oneLine = (t) => String(t ?? "").replace(/\s+/g, " ").slice(0, 60);
const line = (...cols) => cols.map((c) => c ?? "").join("  ");

export async function main(argv = process.argv.slice(2), out = console.log) {
  const { values: o, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      key: { type: "string" },
      to: { type: "string" },
      media: { type: "string", multiple: true },
      at: { type: "string" },
      tz: { type: "string" },
      draft: { type: "boolean" },
      title: { type: "string" },
      link: { type: "string" },
      status: { type: "string" },
      limit: { type: "string" },
      unread: { type: "boolean" },
      note: { type: "string" },
      days: { type: "string" },
      wait: { type: "boolean" },
      data: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" },
      version: { type: "boolean", short: "v" },
    },
  });
  const [cmd, ...args] = positionals;
  const print = (data, human) => out(o.json ? JSON.stringify(data, null, 2) : human(data));

  if (o.version) return out(VERSION);
  if (o.help || !cmd) return out(HELP);

  switch (cmd) {
    case "login": {
      const apiKey = o.key || (await promptHidden(`API key (from ${KEYS_URL}): `));
      if (!apiKey) throw new Error("No key given.");
      const { workspace } = await new AutoPoster({ apiKey }).listAccounts();
      await mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });
      await writeFile(CONFIG_FILE, JSON.stringify({ apiKey }), { mode: 0o600 });
      return out(`Logged in to workspace "${workspace?.name ?? "?"}". Key saved to ${CONFIG_FILE}`);
    }
    case "logout":
      await rm(CONFIG_FILE, { force: true });
      return out("Logged out.");
    case "accounts": {
      const data = await (await client()).listAccounts();
      return print(data, (d) => d.accounts.map((a) => line(a.id, a.provider, `@${a.username || a.name}`, a.status)).join("\n") || "No accounts connected.");
    }
    case "post": {
      const text = args.join(" ");
      if (!text && !o.media) throw new Error("Give the post text, e.g. autoposter post \"Hello\" --to x");
      const api = await client();
      const { accounts } = await api.listAccounts();
      const accountIds = resolveTargets(o.to ?? "", accounts);
      const mediaUrls = [];
      for (const m of o.media ?? []) mediaUrls.push(await mediaUrl(api, m));
      const result = await api.createPost({
        accountIds,
        content: text,
        ...(mediaUrls.length ? { mediaUrls } : {}),
        ...(o.title ? { title: o.title } : {}),
        ...(o.link ? { link: o.link } : {}),
        publishMode: o.draft ? "draft" : o.at ? "schedule" : "immediate",
        ...(o.at ? { scheduledAt: o.at, timezone: o.tz || Intl.DateTimeFormat().resolvedOptions().timeZone } : {}),
      });
      return print(result, (r) => [r.message || r.status, ...r.postIds.map((id) => `  ${id}`)].join("\n"));
    }
    case "posts": {
      const data = await (await client()).listPosts({ status: o.status, limit: o.limit });
      return print(data, (d) => d.posts.map((p) => line(p.id, p.state, p.scheduledAt, (p.text || "").replace(/\s+/g, " ").slice(0, 60))).join("\n") || "No posts.");
    }
    case "status": {
      if (!args[0]) throw new Error("Usage: autoposter status <post-id>");
      const p = await (await client()).getPost(args[0]);
      return print(p, (p) => [line(p.id, p.state), p.postLink, p.errorMessage && `Error: ${p.errorMessage}`].filter(Boolean).join("\n"));
    }
    case "publish":
    case "delete": {
      if (!args[0]) throw new Error(`Usage: autoposter ${cmd} <post-id>`);
      const api = await client();
      const r = cmd === "publish" ? await api.publishPost(args[0]) : await api.deletePost(args[0]);
      return print(r, (r) => r.message || r.status || "Done.");
    }
    case "comments": {
      const data = await (await client()).listComments({ tab: o.unread ? "unread" : undefined, limit: o.limit ?? 20 });
      return print(data, (d) => d.comments.map((c) => line(c.id, c.platform, c.author, oneLine(c.text))).join("\n") || "No comments.");
    }
    case "reply": {
      const [id, ...rest] = args;
      if (!id || !rest.length) throw new Error("Usage: autoposter reply <comment-id> <text>");
      return print(await (await client()).replyToComment(id, rest.join(" ")), () => "Replied.");
    }
    case "dms": {
      const data = await (await client()).listConversations();
      return print(data, (d) => d.conversations.map((c) => line(c.accountId, c.participantId, c.platform, c.name, c.unread ? "unread" : "", oneLine(c.lastText))).join("\n") || "No conversations.");
    }
    case "dm": {
      const [accountId, participantId, ...rest] = args;
      if (!accountId || !participantId || !rest.length) throw new Error("Usage: autoposter dm <account-id> <participant-id> <text>");
      return print(await (await client()).sendDm(accountId, participantId, rest.join(" ")), () => "Sent.");
    }
    case "approvals": {
      const data = await (await client()).listApprovals();
      return print(data, (d) => d.posts.map((p) => line(p.id, p.platform, p.account, p.scheduledAt, oneLine(p.text))).join("\n") || "Nothing waiting for approval.");
    }
    case "approve":
    case "decline": {
      if (!args.length) throw new Error(`Usage: autoposter ${cmd} <post-id...>`);
      const api = await client();
      const r = cmd === "approve" ? await api.approvePosts(args, o.note) : await api.declinePosts(args, o.note);
      return print(r, (r) => r.message || `${cmd === "approve" ? "Approved" : "Declined"} ${args.length}.`);
    }
    case "flows": {
      const data = await (await client()).listFlows();
      return print(data, (d) => d.flows.map((f) => line(f.id, f.status, f.mode, f.name)).join("\n") || "No flows.");
    }
    case "flow": {
      const [action, id] = args;
      if (!["pause", "resume", "delete"].includes(action) || !id) throw new Error("Usage: autoposter flow pause|resume|delete <flow-id>");
      const api = await client();
      const r = action === "delete" ? await api.deleteFlow(id) : await api.updateFlow(id, { status: action === "pause" ? "paused" : "active" });
      return print(r, () => (action === "delete" ? "Deleted." : `Flow ${action === "pause" ? "paused" : "resumed"}.`));
    }
    case "insights": {
      const data = await (await client()).getInsights({ days: o.days });
      return print(data, (d) =>
        [
          ...(d.totals ?? []).map((t) => line(t.name, t.total, t.change)),
          ...(d.topPosts?.length ? ["", "Top posts:", ...d.topPosts.map((p) => line(p.postId, p.platform, oneLine(p.text), p.link))] : []),
        ].join("\n"),
      );
    }
    case "competitors": {
      const data = await (await client()).listCompetitors();
      return print(data, (d) => d.competitors.map((c) => line(c.id, c.platform, `@${c.handle}`, c.latest?.followers != null ? `${c.latest.followers} followers` : "")).join("\n") || "No competitors tracked.");
    }
    case "image":
    case "shorts":
    case "job": {
      if (!args[0]) throw new Error(`Usage: autoposter ${cmd} <${cmd === "image" ? "prompt" : cmd === "shorts" ? "media-id" : "job-id"}>`);
      const api = await client();
      let r =
        cmd === "image" ? await api.generateImage({ mode: "generate", prompt: args.join(" ") })
        : cmd === "shorts" ? await api.makeShorts({ mediaId: args[0], captions: true })
        : await api.getAiJob(args[0]);
      if (o.wait && r.jobId && r.status !== "completed") r = await api.waitForAiJob(r.jobId);
      return print(r, (r) => JSON.stringify(r, null, 2));
    }
    case "api": {
      const [method, path] = args;
      if (!method || !path?.startsWith("/")) throw new Error("Usage: autoposter api <METHOD> </v1/path> [--data '{...}']");
      const r = await (await client()).request(method.toUpperCase(), path, o.data ? { body: JSON.parse(o.data) } : {});
      return out(JSON.stringify(r, null, 2));
    }
    default:
      throw new Error(`Unknown command "${cmd}". Run autoposter --help.`);
  }
}

export async function run() {
  try {
    await main();
  } catch (err) {
    const status = err instanceof AutoPosterError && err.status ? ` (HTTP ${err.status})` : "";
    console.error(`Error${status}: ${err.message}`);
    process.exitCode = 1;
  }
}
