import { parseArgs } from "node:util";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { join, basename, extname } from "node:path";
import { createInterface } from "node:readline";
import { AutoPoster, AutoPosterError } from "@autoposter/sdk";

const VERSION = "0.1.0";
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
