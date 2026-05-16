const DEFAULT_BASE_URL = "http://4.224.186.213/evaluation-service";

function redactHeaders(headers) {
  const out = { ...headers };
  if (out.Authorization) out.Authorization = "REDACTED";
  if (out.authorization) out.authorization = "REDACTED";
  return out;
}

async function fetchJson(url, options, logFn) {
  const start = Date.now();
  const res = await fetch(url, options);
  const durationMs = Date.now() - start;

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  if (typeof logFn === "function") {
    const msg = `http_request method=${options.method || "GET"} status=${res.status} durationMs=${durationMs} url=${url}`;
    await logFn("backend", "info", "service", msg).catch(() => undefined);
  }

  if (!res.ok) {
    const message =
      (data && data.message) || `Request failed with status ${res.status}`;
    const err = new Error(message);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

async function mintAuthTokenFromEnv({ baseUrl = DEFAULT_BASE_URL }) {
  const accessCode = process.env.EVALUATION_ACCESS_CODE;
  const name = process.env.EVALUATION_NAME;
  const email = process.env.EVALUATION_EMAIL;
  const rollNo = process.env.EVALUATION_ROLLNO;
  const clientID = process.env.EVALUATION_CLIENT_ID;
  const clientSecret = process.env.EVALUATION_CLIENT_SECRET;

  const missing = [];
  if (!accessCode) missing.push("EVALUATION_ACCESS_CODE");
  if (!name) missing.push("EVALUATION_NAME");
  if (!email) missing.push("EVALUATION_EMAIL");
  if (!rollNo) missing.push("EVALUATION_ROLLNO");
  if (!clientID) missing.push("EVALUATION_CLIENT_ID");
  if (!clientSecret) missing.push("EVALUATION_CLIENT_SECRET");
  if (missing.length) {
    const err = new Error(`Missing env vars for auth: ${missing.join(", ")}`);
    err.missing = missing;
    throw err;
  }

  const body = {
    accessCode,
    name,
    email,
    rollNo,
    clientID,
    clientSecret,
  };

  const data = await fetchJson(
    `${baseUrl}/auth`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    undefined
  );

  if (!data || typeof data !== "object") {
    throw new Error("Unexpected auth response");
  }

  const tokenType = String(data.token_type || "Bearer");
  const accessToken = data.access_token || data.accessToken;
  if (!accessToken) throw new Error("Auth response did not include access_token");
  return `${tokenType} ${accessToken}`;
}

function createEvalApiClient(options = {}) {
  const baseUrl = options.baseUrl || DEFAULT_BASE_URL;
  const logFn = options.logFn;

  async function getAuthToken() {
    if (process.env.EVALUATION_AUTH_TOKEN) return process.env.EVALUATION_AUTH_TOKEN;
    const token = await mintAuthTokenFromEnv({ baseUrl });
    process.env.EVALUATION_AUTH_TOKEN = token;
    return token;
  }

  async function get(path) {
    const token = await getAuthToken();
    return fetchJson(
      `${baseUrl}${path}`,
      { method: "GET", headers: { Authorization: token } },
      logFn
    );
  }

  return {
    baseUrl,
    getAuthToken,
    getDepots: () => get("/depots"),
    getVehicles: () => get("/vehicles"),
    getNotifications: () => get("/notifications"),
  };
}

module.exports = { createEvalApiClient, DEFAULT_BASE_URL };
