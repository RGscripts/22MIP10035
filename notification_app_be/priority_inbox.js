const path = require("node:path");
const { applyDotEnv } = require("../common/env");
const { createEvalApiClient } = require("../common/eval_api");
const { writeStdoutLine, writeFileUtf8 } = require("../common/output");
const { Log } = require("../logging_middleware/log");

applyDotEnv();

function parseArgs(argv) {
  const args = { top: 10, pollSeconds: 0 };
  for (let i = 2; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--top" && argv[i + 1]) {
      args.top = Math.max(1, Math.trunc(Number(argv[i + 1])));
      i += 1;
      continue;
    }
    if (a === "--poll" && argv[i + 1]) {
      args.pollSeconds = Math.max(0, Math.trunc(Number(argv[i + 1])));
      i += 1;
      continue;
    }
    if (a === "--once") {
      args.pollSeconds = 0;
      continue;
    }
  }
  return args;
}

function typeWeight(type) {
  const t = String(type || "").toLowerCase();
  if (t === "placement") return 3;
  if (t === "result") return 2;
  return 1; // event or unknown
}

function parseTimestampToMs(ts) {
  if (!ts) return 0;
  // API examples: "2026-04-22 17:51:30"
  const iso = String(ts).includes("T") ? String(ts) : String(ts).replace(" ", "T") + "Z";
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function scoreNotification(n) {
  const w = typeWeight(n.Type || n.type);
  const ms = parseTimestampToMs(n.Timestamp || n.timestamp || n.createdAt);
  // Weight dominates strongly, recency breaks ties within a type.
  return w * 1_000_000_000_000 + ms;
}

class MinHeap {
  constructor(compare) {
    this._a = [];
    this._cmp = compare;
  }
  size() {
    return this._a.length;
  }
  peek() {
    return this._a.length ? this._a[0] : null;
  }
  toArray() {
    return this._a.slice();
  }
  push(x) {
    this._a.push(x);
    this._siftUp(this._a.length - 1);
  }
  pop() {
    if (!this._a.length) return null;
    const root = this._a[0];
    const last = this._a.pop();
    if (this._a.length && last !== undefined) {
      this._a[0] = last;
      this._siftDown(0);
    }
    return root;
  }
  replaceRoot(x) {
    if (!this._a.length) {
      this._a[0] = x;
      return null;
    }
    const root = this._a[0];
    this._a[0] = x;
    this._siftDown(0);
    return root;
  }
  _siftUp(i) {
    while (i > 0) {
      const p = Math.floor((i - 1) / 2);
      if (this._cmp(this._a[i], this._a[p]) >= 0) break;
      [this._a[i], this._a[p]] = [this._a[p], this._a[i]];
      i = p;
    }
  }
  _siftDown(i) {
    const n = this._a.length;
    while (true) {
      const l = i * 2 + 1;
      const r = l + 1;
      let s = i;
      if (l < n && this._cmp(this._a[l], this._a[s]) < 0) s = l;
      if (r < n && this._cmp(this._a[r], this._a[s]) < 0) s = r;
      if (s === i) break;
      [this._a[i], this._a[s]] = [this._a[s], this._a[i]];
      i = s;
    }
  }
}

function formatLine(n, score) {
  const id = n.ID || n.id;
  const type = n.Type || n.type;
  const ts = n.Timestamp || n.timestamp || n.createdAt;
  const msg = n.Message || n.message;
  return `${type}\t${ts}\t${id}\t(score=${score})\t${msg}`;
}

async function fetchNotifications(api) {
  const resp = await api.getNotifications();
  const list = resp && resp.notifications ? resp.notifications : [];
  if (!Array.isArray(list)) return [];
  return list;
}

async function main() {
  const args = parseArgs(process.argv);
  await Log("backend", "info", "service", "priority_inbox_start");
  const api = createEvalApiClient({ logFn: Log });

  const heap = new MinHeap((a, b) => a.score - b.score);
  const presentIds = new Set();
  const seenIds = new Set();

  async function ingestOnce() {
    const notifications = await fetchNotifications(api);
    for (const n of notifications) {
      if (!n || typeof n !== "object") continue;
      const id = String(n.ID || n.id || "");
      if (!id) continue;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const score = scoreNotification(n);
      const entry = { id, score, notification: n };

      if (heap.size() < args.top) {
        heap.push(entry);
        presentIds.add(id);
        continue;
      }

      const min = heap.peek();
      if (min && entry.score > min.score) {
        const removed = heap.replaceRoot(entry);
        presentIds.add(id);
        if (removed) presentIds.delete(removed.id);
      }
    }
  }

  const startedAt = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.join(process.cwd(), "notification_app_be", "output");
  const outPath = path.join(outDir, `priority_top_${args.top}_${startedAt}.txt`);

  const iterations = args.pollSeconds > 0 ? Number.POSITIVE_INFINITY : 1;
  for (let i = 0; i < iterations; i += 1) {
    await ingestOnce();

    const sorted = heap
      .toArray()
      .slice()
      .sort((a, b) => b.score - a.score);

    const lines = [];
    lines.push(`Top ${args.top} priority notifications (type-weight + recency)`);
    lines.push(`GeneratedAt: ${new Date().toISOString()}`);
    lines.push("");
    for (const e of sorted) lines.push(formatLine(e.notification, e.score));

    writeFileUtf8(outPath, `${lines.join("\n")}\n`);

    writeStdoutLine(`Wrote: ${outPath}`);
    for (let j = 0; j < Math.min(sorted.length, args.top); j += 1) {
      writeStdoutLine(`${j + 1}. ${formatLine(sorted[j].notification, sorted[j].score)}`);
    }

    if (args.pollSeconds <= 0) break;
    await new Promise((r) => setTimeout(r, args.pollSeconds * 1000));
  }
  await Log("backend", "info", "service", "priority_inbox_done");
}

main().catch((err) => {
  const message = err && err.message ? err.message : String(err);
  writeStdoutLine(`ERROR: ${message}`);
  writeStdoutLine(
    "Set EVALUATION_AUTH_TOKEN in .env (or fill auth vars and run: npm run auth)"
  );
  process.exitCode = 1;
});
