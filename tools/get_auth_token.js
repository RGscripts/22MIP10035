const path = require("node:path");
const fs = require("node:fs");
const { applyDotEnv } = require("../common/env");
const { createEvalApiClient } = require("../common/eval_api");
const { writeStdoutLine, writeFileUtf8 } = require("../common/output");

applyDotEnv();

async function main() {
  const client = createEvalApiClient({});
  const token = await client.getAuthToken();

  const outDir = path.join(process.cwd(), "tools", "output");
  const outPath = path.join(outDir, "auth_token.txt");
  writeFileUtf8(outPath, token);

  // Also store into .env for convenience.
  const envPath = path.join(process.cwd(), ".env");
  const original = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";
  const lines = original.split(/\r?\n/);
  let replaced = false;
  const next = lines.map((line) => {
    if (line.startsWith("EVALUATION_AUTH_TOKEN=")) {
      replaced = true;
      return `EVALUATION_AUTH_TOKEN=${token}`;
    }
    return line;
  });
  if (!replaced) next.push(`EVALUATION_AUTH_TOKEN=${token}`);
  fs.writeFileSync(envPath, next.join("\n"), "utf8");

  writeStdoutLine(token);
}

main().catch((err) => {
  const message = err && err.message ? err.message : String(err);
  writeStdoutLine(`ERROR: ${message}`);
  process.exitCode = 1;
});
