const http = require("node:http");
const { URL } = require("node:url");

const { applyDotEnv } = require("../common/env");
const { createEvalApiClient } = require("../common/eval_api");
const { Log } = require("../logging_middleware/log");
const { computeSchedule } = require("../vehicle_scheduling/solver");
const { topNNotifications } = require("./priority");

applyDotEnv();

function json(res, statusCode, body) {
  const payload = JSON.stringify(body, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

function notFound(res) {
  json(res, 404, { error: "not_found" });
}

function parseIntParam(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : fallback;
}

async function handler(req, res) {
  const start = Date.now();
  const u = new URL(req.url || "/", "http://localhost");
  const method = (req.method || "GET").toUpperCase();

  await Log("backend", "info", "route", `${method} ${u.pathname}`).catch(() => undefined);

  try {
    if (method === "GET" && u.pathname === "/health") {
      return json(res, 200, { ok: true, ts: new Date().toISOString() });
    }

    if (method === "GET" && u.pathname === "/v1/vehicle-scheduler/schedule") {
      const api = createEvalApiClient({ logFn: Log });
      const depotsResp = await api.getDepots();
      const vehiclesResp = await api.getVehicles();
      const schedule = computeSchedule({ depotsResp, vehiclesResp });
      return json(res, 200, {
        schedule,
        durationMs: Date.now() - start,
      });
    }

    if (method === "GET" && u.pathname === "/v1/notifications/priority") {
      const top = parseIntParam(u.searchParams.get("top"), 10);
      const api = createEvalApiClient({ logFn: Log });
      const resp = await api.getNotifications();
      const list = Array.isArray(resp.notifications) ? resp.notifications : [];
      const topN = topNNotifications(list, top);
      return json(res, 200, {
        top,
        notifications: topN,
        durationMs: Date.now() - start,
      });
    }

    return notFound(res);
  } catch (e) {
    await Log(
      "backend",
      "error",
      "handler",
      `request_failed: ${e?.message || String(e)}`
    ).catch(() => undefined);
    return json(res, 500, { error: "internal_error", message: e?.message || String(e) });
  }
}

async function main() {
  const port = parseIntParam(process.env.PORT, 3000);
  const server = http.createServer((req, res) => {
    handler(req, res).catch(() => json(res, 500, { error: "internal_error" }));
  });

  server.listen(port, async () => {
    await Log("backend", "info", "service", `server_started port=${port}`).catch(
      () => undefined
    );
  });
}

main().catch(() => {
  process.exitCode = 1;
});

