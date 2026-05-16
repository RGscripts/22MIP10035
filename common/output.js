const fs = require("node:fs");
const path = require("node:path");

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function writeStdout(line) {
  process.stdout.write(String(line));
}

function writeStdoutLine(line = "") {
  writeStdout(`${String(line)}\n`);
}

function writeFileUtf8(filePath, contents) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, contents, "utf8");
}

module.exports = { writeStdout, writeStdoutLine, writeFileUtf8 };

