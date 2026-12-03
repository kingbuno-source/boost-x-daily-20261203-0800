import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const selfDir = path.dirname(fileURLToPath(import.meta.url));
const sourceDir = process.env.MAKEFUN_BOT_DIR ?? selfDir;
const targetDir = process.env.MAKEFUN_OUTPUT_DIR ?? path.join(selfDir, "out");

type PostRef = {
  address: string;
  owner: string | null;
  id: string;
};

function die(message: string): never {
  process.stderr.write(`error: ${message}\n`);
  process.exit(1);
}

function stripSubdomain(host: string): string {
  for (const prefix of ["www.", "mobile."]) {
    if (host.startsWith(prefix)) {
      return host.slice(prefix.length);
    }
  }
  return host;
}

function parsePostAddress(address: string): PostRef {
  let parsed: URL;
  try {
    parsed = new URL(address);
  } catch {
    die(`not an X post address: ${address}`);
  }
  if (parsed.protocol !== "https:") {
    die(`not an X post address: ${address}`);
  }
  const host = stripSubdomain(parsed.hostname.toLowerCase());
  if (host !== "x.com" && host !== "twitter.com") {
    die(`not an X post address: ${address}`);
  }
  const parts = parsed.pathname.split("/").filter((part) => part !== "");
  let owner: string | null = null;
  let id: string | null = null;
  if (parts.length === 3 && parts[1] === "status") {
    owner = parts[0];
    id = parts[2];
  } else if (parts.length === 4 && parts[0] === "i" && parts[1] === "web" && parts[2] === "status") {
    id = parts[3];
  } else if (
    parts.length === 5 &&
    parts[1] === "i" &&
    parts[2] === "web" &&
    parts[3] === "status"
  ) {
    owner = parts[0];
    id = parts[4];
  }
  if (id === null) {
    die(`not an X post address: ${address}`);
  }
  if (owner !== null && !/^[A-Za-z0-9_]+$/.test(owner)) {
    die(`not an X post address: ${address}`);
  }
  if (!/^\d+$/.test(id)) {
    die(`not an X post address: ${address}`);
  }
  return { address, owner, id };
}

function loadPostList(): string[] {
  const text = fs.readFileSync(path.join(sourceDir, "POSTS.json"), "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    die("POSTS.json is not valid JSON");
  }
  if (typeof parsed !== "object" || parsed === null) {
    die('POSTS.json must be an object like {"posts": [...]}');
  }
  const posts = (parsed as { posts?: unknown }).posts;
  if (!Array.isArray(posts)) {
    die('POSTS.json must be an object like {"posts": [...]}');
  }
  return posts as string[];
}

const entries = loadPostList();
if (entries.length > 4) {
  die(`at most 4 posts allowed, found ${entries.length}`);
}

const refs: PostRef[] = [];
for (const rawEntry of entries) {
  if (typeof rawEntry !== "string") {
    die("every post must be a URL string");
  }
  const entry = rawEntry.trim();
  if (entry === "") {
    die("a post entry is empty");
  }
  refs.push(parsePostAddress(entry));
}

const owners = new Set(refs.map((ref) => ref.owner).filter((owner) => owner !== null));
if (owners.size > 1) {
  die("all posts must come from one X account");
}
if (refs.length > 0 && owners.size === 0) {
  die("could not tell which X account the posts come from");
}
if (refs.some((ref) => ref.owner === null)) {
  die("a post without a handle cannot be tied to the account");
}

const seenIds = new Set<string>();
for (const ref of refs) {
  if (seenIds.has(ref.id)) {
    die(`post ${ref.id} is listed twice`);
  }
  seenIds.add(ref.id);
}

const cleaned = refs.map((ref) => ref.address);
fs.mkdirSync(targetDir, { recursive: true });
fs.writeFileSync(
  path.join(targetDir, "posts.json"),
  JSON.stringify({ posts: cleaned }, null, 2) + "\n",
  "utf8",
);

const reportLines = [
  "boost-x entry, 3 December 2026",
  `x account: ${refs[0]?.owner ?? "none yet"}`,
  `post count: ${refs.length}`,
  ...refs.map((ref) => `post id: ${ref.id}`),
];
fs.writeFileSync(path.join(targetDir, "report.txt"), reportLines.join("\n") + "\n", "utf8");
console.log(`wrote ${refs.length} post(s) to ${targetDir}`);
