const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const { applyDotEnv } = require("../common/env");
const { createEvalApiClient } = require("../common/eval_api");
const { writeStdoutLine, writeFileUtf8 } = require("../common/output");
const { Log } = require("../logging_middleware/log");

applyDotEnv();

function exists(p) {
  try {
    fs.accessSync(p, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function findConsoleUsage(rootDir) {
  const hits = [];

  function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.name === "node_modules" || e.name === ".git") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile() && e.name.endsWith(".js")) {
        // This self-test file contains the regex literal `/console\./` which
        // would be detected by the naive scanner below; skip itself.
        if (path.resolve(full) === path.resolve(__filename)) continue;
        const s = fs.readFileSync(full, "utf8");
        if (/console\./.test(s)) hits.push(full);
      }
    }
  }

  walk(rootDir);
  return hits;
}

function runNode(script, args = []) {
  const r = spawnSync(process.execPath, [script, ...args], {
    encoding: "utf8",
    env: process.env,
  });
  return {
    code: r.status ?? 0,
    stdout: r.stdout || "",
    stderr: r.stderr || "",
  };
}

async function main() {
  const required = [
    "common/eval_api.js",
    "logging_middleware/log.js",
    "vehicle_scheduling/run_vehicle_scheduler.js",
    "vehicle_scheduling/solver.js",
    "notification_app_be/server.js",
    "notification_app_be/priority_inbox.js",
    "notification_system_design.md",
    ".gitignore",
    "package.json",
    ".env.example",
  ];

  let ok = true;
  let incomplete = false;
  for (const p of required) {
    if (!exists(path.join(process.cwd(), p))) {
      ok = false;
      writeStdoutLine(`FAIL missing: ${p}`);
    }
  }

  const consoleHits = findConsoleUsage(process.cwd()).filter(
    (p) =>
      p.includes(`${path.sep}common${path.sep}`) ||
      p.includes(`${path.sep}vehicle_scheduling${path.sep}`) ||
      p.includes(`${path.sep}notification_app_be${path.sep}`) ||
      p.includes(`${path.sep}logging_middleware${path.sep}`) ||
      p.includes(`${path.sep}tools${path.sep}`)
  );
  if (consoleHits.length) {
    ok = false;
    writeStdoutLine("FAIL console usage found in:");
    for (const h of consoleHits) writeStdoutLine(`  - ${h}`);
  } else {
    writeStdoutLine("PASS no console.* usage in code paths");
  }

  // Verify endpoints are protected (expect 401 without Authorization).
  const baseUrl = "http://4.224.186.213/evaluation-service";
  for (const p of ["/depots", "/vehicles", "/notifications"]) {
    try {
      const res = await fetch(`${baseUrl}${p}`, { method: "GET" });
      await res.text();
      if (res.status !== 401) {
        ok = false;
        writeStdoutLine(`FAIL expected 401 without auth for ${p}, got ${res.status}`);
      } else {
        writeStdoutLine(`PASS protected route check (401) for ${p}`);
      }
    } catch (e) {
      ok = false;
      writeStdoutLine(`FAIL probe error for ${p}: ${e?.message || String(e)}`);
    }
  }

  const hasToken =
    typeof process.env.EVALUATION_AUTH_TOKEN === "string" &&
    process.env.EVALUATION_AUTH_TOKEN.trim().length > 0;

  if (!hasToken) {
    incomplete = true;
    writeStdoutLine("");
    writeStdoutLine(
      "NOTE: EVALUATION_AUTH_TOKEN not set. Add it to .env to run full API + solution checks."
    );
  } else {
    const api = createEvalApiClient({ logFn: Log });
    const depots = await api.getDepots();
    const vehicles = await api.getVehicles();
    const notifications = await api.getNotifications();

    const schemaOk =
      depots &&
      typeof depots === "object" &&
      Array.isArray(depots.depots) &&
      vehicles &&
      typeof vehicles === "object" &&
      Array.isArray(vehicles.vehicles) &&
      notifications &&
      typeof notifications === "object" &&
      Array.isArray(notifications.notifications);

    if (!schemaOk) {
      ok = false;
      writeStdoutLine("FAIL API response schema mismatch (expected {depots:[]}, {vehicles:[]}, {notifications:[]})");
    } else {
      writeStdoutLine("PASS API response schemas look correct");
    }

    // Run the actual deliverable scripts end-to-end.
    const vehicleRun = runNode(
      path.join("vehicle_scheduling", "run_vehicle_scheduler.js")
    );
    if (vehicleRun.code !== 0) {
      ok = false;
      writeStdoutLine("FAIL vehicle scheduler script run (see output above)");
    } else {
      writeStdoutLine("PASS vehicle scheduler ran");
    }

    const priorityRun = runNode(path.join("notification_app_be", "priority_inbox.js"), [
      "--once",
      "--top",
      "10",
    ]);
    if (priorityRun.code !== 0) {
      ok = false;
      writeStdoutLine("FAIL priority inbox script run (see output above)");
    } else {
      writeStdoutLine("PASS priority inbox ran");
    }
  }

  const outPath = path.join(process.cwd(), "tools", "output", "self_test_summary.txt");
  const status = ok && !incomplete ? "PASS" : ok && incomplete ? "INCOMPLETE" : "FAIL";
  writeFileUtf8(
    outPath,
    `Self-test result: ${status}\nAt: ${new Date().toISOString()}\n`
  );
  writeStdoutLine("");
  writeStdoutLine(`Summary: ${status}`);
  writeStdoutLine(`Wrote: ${outPath}`);

  if (!ok || incomplete) process.exitCode = 1;
}

main().catch((err) => {
  writeStdoutLine(`FAIL self test crashed: ${err?.message || String(err)}`);
  process.exitCode = 1;
});
