// Small helpers so the API handlers run the same on Vercel and in scripts/dev-server.js.

const MAX_BODY = 4 * 1024 * 1024; // Vercel's request limit is 4.5 MB

async function readJson(req) {
  if (req.body !== undefined && req.body !== null && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw Object.assign(new Error("Upload is too large (4 MB max)."), { status: 413 });
    chunks.push(c);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function send(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

// Wraps a handler: method check, JSON errors, never leaks stack traces.
function handler(methods, fn) {
  return async (req, res) => {
    if (!methods.includes(req.method)) {
      return send(res, 405, { error: "Method not allowed" }, { Allow: methods.join(", ") });
    }
    try {
      await fn(req, res);
    } catch (err) {
      const status = err.status || 500;
      if (status >= 500) console.error(err);
      send(res, status, { error: status >= 500 && !err.expose ? "Something went wrong on the server." : err.message });
    }
  };
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

module.exports = { readJson, send, handler, httpError };
