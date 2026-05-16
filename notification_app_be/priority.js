function typeWeight(type) {
  const t = String(type || "").toLowerCase();
  if (t === "placement") return 3;
  if (t === "result") return 2;
  return 1;
}

function parseTimestampToMs(ts) {
  if (!ts) return 0;
  const iso = String(ts).includes("T") ? String(ts) : String(ts).replace(" ", "T") + "Z";
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function scoreNotification(n) {
  const w = typeWeight(n.Type || n.type);
  const ms = parseTimestampToMs(n.Timestamp || n.timestamp || n.createdAt);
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
  replaceRoot(x) {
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

function topNNotifications(notifications, topN) {
  const heap = new MinHeap((a, b) => a.score - b.score);
  const seen = new Set();

  for (const n of notifications) {
    if (!n || typeof n !== "object") continue;
    const id = String(n.ID || n.id || "");
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const score = scoreNotification(n);
    const entry = { id, score, notification: n };

    if (heap.size() < topN) {
      heap.push(entry);
      continue;
    }
    const min = heap.peek();
    if (min && entry.score > min.score) heap.replaceRoot(entry);
  }

  return heap
    .toArray()
    .slice()
    .sort((a, b) => b.score - a.score)
    .map((e) => ({ ...e.notification, _score: e.score }));
}

module.exports = { topNNotifications };

