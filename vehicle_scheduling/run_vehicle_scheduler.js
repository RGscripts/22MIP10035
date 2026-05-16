const path = require("node:path");
const { applyDotEnv } = require("../common/env");
const { createEvalApiClient } = require("../common/eval_api");
const { writeStdoutLine, writeFileUtf8 } = require("../common/output");
const { Log } = require("../logging_middleware/log");
const { computeSchedule } = require("./solver");

applyDotEnv();

async function main() {
  await Log("backend", "info", "service", "vehicle_scheduler_start");
  const api = createEvalApiClient({ logFn: Log });

  const depotsResp = await api.getDepots();
  const vehiclesResp = await api.getVehicles();

  const results = computeSchedule({ depotsResp, vehiclesResp });

  const now = new Date().toISOString().replace(/[:.]/g, "-");
  const outPath = path.join(
    process.cwd(),
    "vehicle_scheduling",
    "output",
    `schedule_${now}.json`
  );
  writeFileUtf8(outPath, JSON.stringify({ depots: results }, null, 2));

  writeStdoutLine(`Wrote: ${outPath}`);
  for (const r of results) {
    writeStdoutLine(
      `Depot ${r.depotId}: impact=${r.totalImpact}, hours=${r.totalDuration}/${r.mechanicHours}, tasks=${r.selectedTasks.length}`
    );
  }
  await Log("backend", "info", "service", "vehicle_scheduler_done");
}

main().catch((err) => {
  const message = err && err.message ? err.message : String(err);
  writeStdoutLine(`ERROR: ${message}`);
  writeStdoutLine(
    "Set EVALUATION_AUTH_TOKEN in .env (or fill auth vars and run: npm run auth)"
  );
  process.exitCode = 1;
});
