function normalizeNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function solveKnapsack(tasks, capacity) {
  const W = capacity;
  const dp = new Array(W + 1).fill(0);
  const prevW = new Array(W + 1).fill(-1);
  const prevI = new Array(W + 1).fill(-1);

  for (let i = 0; i < tasks.length; i += 1) {
    const duration = tasks[i].duration;
    const impact = tasks[i].impact;
    if (!Number.isInteger(duration) || duration <= 0) continue;
    if (!Number.isInteger(impact) || impact < 0) continue;
    if (duration > W) continue;

    for (let w = W; w >= duration; w -= 1) {
      const candidate = dp[w - duration] + impact;
      if (candidate > dp[w]) {
        dp[w] = candidate;
        prevW[w] = w - duration;
        prevI[w] = i;
      }
    }
  }

  let bestW = 0;
  for (let w = 1; w <= W; w += 1) {
    if (dp[w] > dp[bestW]) bestW = w;
  }

  const chosen = [];
  let w = bestW;
  const used = new Set();
  while (w > 0 && prevI[w] !== -1) {
    const idx = prevI[w];
    if (used.has(idx)) break;
    used.add(idx);
    chosen.push(tasks[idx]);
    w = prevW[w];
  }

  let totalDuration = 0;
  let totalImpact = 0;
  for (const t of chosen) {
    totalDuration += t.duration;
    totalImpact += t.impact;
  }

  return {
    capacity: W,
    totalDuration,
    totalImpact,
    tasks: chosen.reverse(),
  };
}

function coerceTasks(rawList) {
  if (!Array.isArray(rawList)) return [];
  const tasks = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const id = item.TaskID || item.taskId || item.id || item.ID;
    const duration = normalizeNumber(item.Duration ?? item.duration);
    const impact = normalizeNumber(item.Impact ?? item.impact);
    if (!id || duration === null || impact === null) continue;
    tasks.push({
      taskId: String(id),
      duration: Math.trunc(duration),
      impact: Math.trunc(impact),
    });
  }
  return tasks;
}

function coerceDepots(rawList) {
  if (!Array.isArray(rawList)) return [];
  const depots = [];
  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    const id = item.ID ?? item.id;
    const mechanicHours = normalizeNumber(item.MechanicHours ?? item.mechanicHours);
    if (id === undefined || mechanicHours === null) continue;
    depots.push({
      id: String(id),
      mechanicHours: Math.trunc(mechanicHours),
    });
  }
  return depots;
}

function computeSchedule({ depotsResp, vehiclesResp }) {
  const depots = coerceDepots(depotsResp.depots || depotsResp.Depots || depotsResp);
  const tasks = coerceTasks(vehiclesResp.vehicles || vehiclesResp.Vehicles || vehiclesResp);

  if (!depots.length) throw new Error("No depots returned by API");
  if (!tasks.length) throw new Error("No vehicles/tasks returned by API");

  const results = [];
  for (const depot of depots) {
    const capacity = depot.mechanicHours;
    const solved = solveKnapsack(tasks, capacity);
    results.push({
      depotId: depot.id,
      mechanicHours: capacity,
      totalDuration: solved.totalDuration,
      totalImpact: solved.totalImpact,
      selectedTasks: solved.tasks,
    });
  }

  return results;
}

module.exports = { computeSchedule };

