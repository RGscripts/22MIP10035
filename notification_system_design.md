# Stage 1 - REST API Contract + Real-Time Design

Assume all users are already authenticated (no signup/login flows required for the application). APIs below are the contract for a campus notification platform.

## Core actions after login

- Fetch notifications (unread/all) with pagination
- Get unread count / badges
- Mark one notification read / unread
- Mark all read
- Delete (optional) / archive (optional)
- Update notification preferences (types/channels)
- Receive real-time notifications while logged in

## Common headers

- `Authorization: <token>` (platform auth, already issued)
- `Content-Type: application/json` (for request bodies)
- `X-Request-Id: <uuid>` (optional, for tracing)
- `Idempotency-Key: <uuid>` (for write endpoints, optional but recommended)

## REST endpoints

### 1) List notifications

`GET /v1/me/notifications?status=unread|all&limit=20&cursor=<opaque>`

Response `200`:
```json
{
  "items": [
    {
      "id": "uuid",
      "type": "Placement",
      "message": "string",
      "createdAt": "2026-04-22T17:51:18Z",
      "isRead": false
    }
  ],
  "nextCursor": "opaque-or-null"
}
```

### 2) Get unread count

`GET /v1/me/notifications/unread-count`

Response `200`:
```json
{ "unreadCount": 12 }
```

### 3) Mark one as read / unread

`PATCH /v1/me/notifications/{notificationId}`

Request:
```json
{ "isRead": true }
```

Response `200`:
```json
{ "id": "uuid", "isRead": true, "readAt": "2026-05-16T10:00:00Z" }
```

### 4) Mark all read

`POST /v1/me/notifications/mark-all-read`

Request:
```json
{ "upToCreatedAt": "2026-05-16T10:00:00Z" }
```

Response `200`:
```json
{ "updated": 123 }
```

### 5) Preferences

`GET /v1/me/notification-preferences`

Response `200`:
```json
{
  "types": { "Placement": true, "Result": true, "Event": true },
  "channels": { "inApp": true, "email": true }
}
```

`PUT /v1/me/notification-preferences`

Request:
```json
{
  "types": { "Placement": true, "Result": true, "Event": false },
  "channels": { "inApp": true, "email": false }
}
```

Response `200`:
```json
{ "ok": true }
```

## Real-time design

- Use WebSocket for real-time delivery: `GET /v1/realtime` (upgrade to WS).
- Server publishes events on channels scoped per student: `notif:<studentId>`.
- Event message:
```json
{
  "event": "notification.created",
  "data": {
    "id": "uuid",
    "type": "Placement",
    "message": "CSX Corporation hiring",
    "createdAt": "2026-04-22T17:51:18Z"
  }
}
```
- Reliability:
  - Client sends `lastSeenCreatedAt` on connect; server can backfill via `GET /v1/me/notifications`.
  - If WS is not available, fallback to SSE or short polling with `cursor`.

---

# Stage 2 - Persistence + DB Schema + REST Mapping

## Storage choice

Choose PostgreSQL (SQL) because:

- Strong consistency for read/unread state and counts
- Efficient indexing for per-student timelines and pagination
- Transactions for atomic "mark read" / "mark all read"
- Mature tooling for partitioning, replication, and backups

## Schema (minimal, scalable)

### `students`
- `id BIGINT PRIMARY KEY`
- `email TEXT UNIQUE`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`

### `notifications`
Represents the notification content (one row per announcement).
- `id UUID PRIMARY KEY`
- `type TEXT NOT NULL CHECK (type IN ('Event','Result','Placement'))`
- `message TEXT NOT NULL`
- `created_at TIMESTAMPTZ NOT NULL`

### `student_notifications`
Represents delivery + read state per student.
- `student_id BIGINT NOT NULL REFERENCES students(id)`
- `notification_id UUID NOT NULL REFERENCES notifications(id)`
- `is_read BOOLEAN NOT NULL DEFAULT false`
- `read_at TIMESTAMPTZ NULL`
- `delivered_in_app BOOLEAN NOT NULL DEFAULT true`
- `delivered_email BOOLEAN NOT NULL DEFAULT false`
- `created_at TIMESTAMPTZ NOT NULL DEFAULT now()` (delivery time)
- PRIMARY KEY (`student_id`, `notification_id`)

Indexes:
- `CREATE INDEX sn_unread_idx ON student_notifications (student_id, is_read, created_at DESC);`
- `CREATE INDEX sn_created_idx ON student_notifications (student_id, created_at DESC);`
- `CREATE INDEX n_type_created_idx ON notifications (type, created_at DESC);`

## Mapping to Stage 1 APIs

- `GET /v1/me/notifications`: query `student_notifications` by `student_id`, optionally `is_read=false`, order by `created_at DESC`, paginate by cursor.
- `GET /v1/me/notifications/unread-count`: count rows where `is_read=false`.
- `PATCH /v1/me/notifications/{id}`: update `student_notifications.is_read` and `read_at`.
- `POST /v1/me/notifications/mark-all-read`: update all unread up to a cutoff timestamp.

---

# Stage 3 - Slow Query Analysis + Improvements

Given query:
```sql
SELECT * FROM notifications
WHERE studentID = 1042 AND isRead = false
ORDER BY createdAt DESC;
```

## Why it is slow

- `SELECT *` returns unnecessary columns -> more I/O.
- Without a composite index matching the filter + sort, the DB scans many rows then sorts.
- With millions of notifications, per-student scans get expensive.

## Fixes (and likely impact)

1) Store read-state per student (e.g., `student_notifications` table).
2) Add a composite index aligned with the query pattern:
```sql
CREATE INDEX sn_student_unread_created_idx
ON student_notifications (student_id, is_read, created_at DESC);
```
3) Use cursor pagination + `LIMIT` to avoid large sorts and large result sets.

## Should we "add indexes on every column"?

No. Indexes increase write costs, storage, and can reduce cache efficiency. Add only indexes that match real query patterns.

## Query: students with placement notification in last 7 days

```sql
SELECT DISTINCT sn.student_id
FROM student_notifications sn
JOIN notifications n ON n.id = sn.notification_id
WHERE n.type = 'Placement'
  AND n.created_at >= now() - interval '7 days';
```

---

# Stage 4 - Read Path Overload + Performance

## Strategies

1) Pagination + fetch deltas (cursor-based).
2) Cache unread count + first page per student (Redis, short TTL).
3) Precomputed inbox (fan-out on write) using batch jobs/queues for "notify all".
4) Partitioning for large scale.
5) Push badge updates via WebSocket; allow slight staleness in UI.

Tradeoffs: caching/partitioning add operational complexity; fan-out increases write amplification but makes reads cheap.

---

# Stage 5 - "Notify All" Reliability + Redesign

Shortcomings of naive loop:

- Too slow (sequential).
- No retries/idempotency; mid-way failures lead to inconsistent delivery.
- Tight coupling of DB writes with external email calls.

Redesign: Outbox + Queue with idempotent workers and retries. Persist DB state first, send email asynchronously, and track failures for reprocessing.

---

# Stage 6 - Priority Inbox (Top N)

## Approach

- Fetch notifications from the protected API.
- Priority = type weight (Placement > Result > Event) + recency.
- Maintain top N efficiently using a min-heap of size N (O(log N) per item).

Implementation:
- `notification_app_be/priority_inbox.js`

