const fs = require("node:fs");
const path = require("node:path");

function parseDotEnv(contents) {
  const result = {};
  const lines = contents.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function loadDotEnv(envPath = path.join(process.cwd(), ".env")) {
  if (!fs.existsSync(envPath)) return {};
  const contents = fs.readFileSync(envPath, "utf8");
  return parseDotEnv(contents);
}

function applyDotEnv() {
  const fromFile = loadDotEnv();
  for (const [key, value] of Object.entries(fromFile)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return fromFile;
}

module.exports = { applyDotEnv };

