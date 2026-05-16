const fs = require("node:fs");
const path = require("node:path");

const { applyDotEnv } = require("../common/env");
const { writeStdoutLine, writeFileUtf8 } = require("../common/output");

applyDotEnv();

const BASE_URL = "http://4.224.186.213/evaluation-service";

function requireEnv(name) {
  const v = process.env[name];
  if (!v || !String(v).trim()) throw new Error(`Missing env var: ${name}`);
  return String(v).trim();
}

function upsertEnvFile(envPath, pairs) {
  const original = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  const lines = original.split(/\r?\n/);
  const map = new Map();

  for (const line of lines) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) map.set(m[1], m[2]);
  }

  for (const [k, v] of Object.entries(pairs)) map.set(k, v);

  const next = [];
  const seen = new Set();
  for (const line of lines) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!m) {
      next.push(line);
      continue;
    }
    const key = m[1];
    if (pairs[key] === undefined) {
      next.push(line);
      continue;
    }
    next.push(`${key}=${pairs[key]}`);
    seen.add(key);
  }
  for (const [k, v] of Object.entries(pairs)) {
    if (!seen.has(k)) next.push(`${k}=${v}`);
  }

  fs.writeFileSync(envPath, next.join("\n"), "utf8");
}

async function main() {
  const accessCode = requireEnv("EVALUATION_ACCESS_CODE");
  const name = requireEnv("EVALUATION_NAME");
  const email = requireEnv("EVALUATION_EMAIL");
  const mobileNo = requireEnv("EVALUATION_MOBILE_NO");
  const githubUsername = requireEnv("EVALUATION_GITHUB_USERNAME");
  const rollNo = requireEnv("EVALUATION_ROLLNO");

  const body = { email, name, mobileNo, githubUsername, rollNo, accessCode };

  const res = await fetch(`${BASE_URL}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  const outDir = path.join(process.cwd(), "tools", "output");
  const outPath = path.join(outDir, "register_response.json");
  writeFileUtf8(outPath, JSON.stringify({ status: res.status, data }, null, 2));

  if (!res.ok) {
    writeStdoutLine(`ERROR: register failed (${res.status})`);
    writeStdoutLine(text);
    process.exitCode = 1;
    return;
  }

  const clientID = data.clientID;
  const clientSecret = data.clientSecret;
  if (!clientID || !clientSecret) {
    writeStdoutLine("ERROR: register response missing clientID/clientSecret");
    process.exitCode = 1;
    return;
  }

  // Store into .env for convenience.
  const envPath = path.join(process.cwd(), ".env");
  upsertEnvFile(envPath, {
    EVALUATION_CLIENT_ID: clientID,
    EVALUATION_CLIENT_SECRET: clientSecret,
  });

  writeStdoutLine(`Saved clientID/clientSecret into ${envPath}`);
  writeStdoutLine(`Wrote: ${outPath}`);
}

main().catch((err) => {
  writeStdoutLine(`ERROR: ${err?.message || String(err)}`);
  process.exitCode = 1;
});

