// Key-value storage for the private dashboard's data.
//
// On Vercel: an Upstash Redis database added from the Vercel Marketplace
// (Storage -> Upstash for Redis). Vercel sets KV_REST_API_URL / KV_REST_API_TOKEN
// (or UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN) for you.
//
// Locally (scripts/dev-server.js): a JSON file, so you can test without a database.
// The data never lives in the Git repo.

const fs = require("fs");
const path = require("path");

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const LOCAL_FILE = process.env.HT4U_LOCAL_STORE; // set only by the dev server

async function redis(args) {
  const r = await fetch(URL_, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok || out.error) throw new Error(`Storage error: ${out.error || r.status}`);
  return out.result;
}

// Minimal file-backed stand-in supporting the few commands used here.
function local(args) {
  let db = {};
  try { db = JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8")); } catch {}
  const now = Date.now();
  for (const k of Object.keys(db)) if (db[k].exp && db[k].exp < now) delete db[k];
  const [cmd, key, val, ...rest] = args;
  let result = null;
  switch (cmd.toUpperCase()) {
    case "GET": result = db[key] ? db[key].v : null; break;
    case "SET": db[key] = { v: String(val) }; result = "OK"; break;
    case "DEL": result = db[key] ? 1 : 0; delete db[key]; break;
    case "INCR": {
      const n = Number(db[key] ? db[key].v : 0) + 1;
      db[key] = { v: String(n), exp: db[key] && db[key].exp };
      result = n; break;
    }
    case "EXPIRE": if (db[key]) db[key].exp = now + Number(val) * 1000; result = db[key] ? 1 : 0; break;
    default: throw new Error(`Local store: unsupported command ${cmd} ${rest.length}`);
  }
  fs.mkdirSync(path.dirname(LOCAL_FILE), { recursive: true });
  fs.writeFileSync(LOCAL_FILE, JSON.stringify(db));
  return result;
}

function configured() {
  return Boolean((URL_ && TOKEN) || LOCAL_FILE);
}

async function cmd(...args) {
  if (URL_ && TOKEN) return redis(args.map(String));
  if (LOCAL_FILE) return local(args);
  throw Object.assign(new Error("Storage isn't set up. Add an Upstash Redis database to this project in Vercel (Storage tab)."), { status: 503, expose: true });
}

async function getJson(key, fallback) {
  const v = await cmd("GET", key);
  return v ? JSON.parse(v) : fallback;
}
const setJson = (key, value) => cmd("SET", key, JSON.stringify(value));

module.exports = { cmd, getJson, setJson, configured };
