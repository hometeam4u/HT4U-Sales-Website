// Storage for the private dashboard's data.
//
// On Vercel: a Supabase table (run supabase/setup.sql once in Supabase's SQL Editor).
// Needs two environment variables in Vercel, which the Supabase integration sets for you:
//   SUPABASE_URL               e.g. https://abcd1234.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY  the secret server key (or SUPABASE_SECRET_KEY)
// The secret key stays on the server. The table has Row Level Security on with no
// policies, so Supabase's public (anon) key can't read it.
//
// Locally (scripts/dev-server.js): a JSON file, so you can test without Supabase.
// The data never lives in the Git repo.

const fs = require("fs");
const path = require("path");

const SB_URL = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
const LOCAL_FILE = process.env.HT4U_LOCAL_STORE; // set only by the dev server
const TABLE = "ht4u_kv";

const useSupabase = () => Boolean(SB_URL && SB_KEY);
const configured = () => useSupabase() || Boolean(LOCAL_FILE);

function notConfigured() {
  return Object.assign(
    new Error("Storage isn't set up. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel, run supabase/setup.sql in Supabase, then redeploy."),
    { status: 503, expose: true }
  );
}

// ---------- Supabase (REST API, no packages needed) ----------
async function sb(pathAndQuery, { method = "GET", body, prefer } = {}) {
  const headers = { apikey: SB_KEY, "Content-Type": "application/json" };
  // Legacy service_role keys are JWTs and also go in Authorization; new sb_secret_ keys don't.
  if (!SB_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SB_KEY}`;
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, { method, headers, body: body && JSON.stringify(body) });
  const text = await r.text();
  if (!r.ok) {
    let msg = text;
    try { msg = JSON.parse(text).message || text; } catch {}
    if (r.status === 404 || /does not exist|schema cache/i.test(msg)) {
      throw Object.assign(new Error("The Supabase table is missing. Run supabase/setup.sql in Supabase's SQL Editor."), { status: 503, expose: true });
    }
    throw new Error(`Supabase error ${r.status}: ${msg}`);
  }
  return text ? JSON.parse(text) : null;
}

const enc = encodeURIComponent;

async function sbGet(key) {
  const rows = await sb(`${TABLE}?key=eq.${enc(key)}&select=value,expires_at`);
  const row = rows && rows[0];
  if (!row || (row.expires_at && new Date(row.expires_at) < new Date())) return null;
  return row.value;
}
const sbSet = (key, value) =>
  sb(`${TABLE}?on_conflict=key`, { method: "POST", body: { key, value, expires_at: null }, prefer: "resolution=merge-duplicates,return=minimal" });
const sbHit = async (key, ttl) => Number(await sb("rpc/ht4u_hit", { method: "POST", body: { k: key, ttl_seconds: ttl } }));

// ---------- Local file (dev server only) ----------
function localDb(mutate) {
  let db = {};
  try { db = JSON.parse(fs.readFileSync(LOCAL_FILE, "utf8")); } catch {}
  const now = Date.now();
  for (const k of Object.keys(db)) if (db[k].exp && db[k].exp < now) delete db[k];
  const out = mutate(db, now);
  fs.mkdirSync(path.dirname(LOCAL_FILE), { recursive: true });
  fs.writeFileSync(LOCAL_FILE, JSON.stringify(db));
  return out;
}

// ---------- Public ----------
async function get(key) {
  if (useSupabase()) return sbGet(key);
  if (LOCAL_FILE) return localDb((db) => (db[key] ? db[key].v : null));
  throw notConfigured();
}

async function set(key, value) {
  if (useSupabase()) return sbSet(key, value);
  if (LOCAL_FILE) return localDb((db) => { db[key] = { v: value }; });
  throw notConfigured();
}

// Adds one to a counter that resets ttl seconds after its first hit; returns the new count.
async function hit(key, ttl) {
  if (useSupabase()) return sbHit(key, ttl);
  if (LOCAL_FILE) return localDb((db, now) => {
    const n = Number(db[key] ? db[key].v : 0) + 1;
    db[key] = { v: String(n), exp: db[key] ? db[key].exp : now + ttl * 1000 };
    return n;
  });
  throw notConfigured();
}

async function getJson(key, fallback) {
  const v = await get(key);
  return v ? JSON.parse(v) : fallback;
}
const setJson = (key, value) => set(key, JSON.stringify(value));

module.exports = { get, set, hit, getJson, setJson, configured };
