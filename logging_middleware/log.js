const { applyDotEnv } = require("../common/env");

applyDotEnv();

const BASE_URL = "http://4.224.186.213/evaluation-service";

const ALLOWED_STACK = new Set(["backend", "frontend"]);
const ALLOWED_LEVEL = new Set(["debug", "info", "warn", "error", "fatal"]);

const BACKEND_PACKAGES = new Set([
  "cache",
  "controller",
  "cron_job",
  "db",
  "domain",
  "handler",
  "repository",
  "route",
  "service",
]);

const FRONTEND_PACKAGES = new Set(["api", "component", "hook", "page", "state", "style"]);
const SHARED_PACKAGES = new Set(["auth", "config", "middleware", "utils"]);

function isAllowedPackage(stack, pkg) {
  if (SHARED_PACKAGES.has(pkg)) return true;
  if (stack === "backend") return BACKEND_PACKAGES.has(pkg);
  if (stack === "frontend") return FRONTEND_PACKAGES.has(pkg);
  return false;
}

function requireAuthToken() {
  const token = process.env.EVALUATION_AUTH_TOKEN;
  if (!token || !token.trim()) {
    const err = new Error(
      "Missing EVALUATION_AUTH_TOKEN. Put it in .env as the exact Authorization header value (e.g. 'Bearer <JWT>')."
    );
    err.code = "MISSING_AUTH";
    throw err;
  }
  return token.trim();
}

async function Log(stack, level, pkg, message) {
  const s = String(stack || "").trim().toLowerCase();
  const l = String(level || "").trim().toLowerCase();
  const p = String(pkg || "").trim().toLowerCase();
  const m = String(message || "").trim();

  if (!ALLOWED_STACK.has(s)) throw new Error(`Invalid stack '${stack}'`);
  if (!ALLOWED_LEVEL.has(l)) throw new Error(`Invalid level '${level}'`);
  if (!isAllowedPackage(s, p)) throw new Error(`Invalid package '${pkg}' for stack '${s}'`);
  if (!m) throw new Error("Message is required");

  const token = requireAuthToken();
  const res = await fetch(`${BASE_URL}/logs`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: token },
    body: JSON.stringify({ stack: s, level: l, package: p, message: m }),
  });

  // No console logging allowed; if log API fails, surface error to caller.
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`Log API failed (${res.status}): ${text || res.statusText}`);
    err.status = res.status;
    throw err;
  }

  return res.json().catch(() => ({}));
}

module.exports = { Log };

