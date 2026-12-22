// Password sign-in with a signed, HttpOnly session cookie.
//
// Environment variables (set in Vercel -> Settings -> Environment Variables):
//   TEAM_PASSWORD   lets people view the private dashboard
//   ADMIN_PASSWORD  also lets them upload and delete reports
//   SESSION_SECRET  long random string used to sign the cookie

const crypto = require("crypto");
const { cmd, configured } = require("./store");
const { httpError } = require("./http");

const COOKIE = "ht4u_session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days
const MAX_ATTEMPTS = 10;           // failed sign-ins per IP...
const WINDOW = 15 * 60;            // ...per 15 minutes

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw httpError(503, "Sign-in isn't set up yet: SESSION_SECRET is missing or shorter than 32 characters.");
  return s;
}

const sign = (data) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

// Compares via hashes so length differences don't leak through timing.
function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function roleForPassword(pw) {
  const admin = process.env.ADMIN_PASSWORD, team = process.env.TEAM_PASSWORD;
  if (!admin && !team) throw httpError(503, "Sign-in isn't set up yet: add TEAM_PASSWORD and ADMIN_PASSWORD in Vercel.");
  if (admin && safeEqual(pw, admin)) return "admin";
  if (team && safeEqual(pw, team)) return "team";
  return null;
}

function cookieHeader(value, maxAge) {
  const secure = process.env.HT4U_INSECURE_COOKIE ? "" : "; Secure";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function issue(role) {
  const payload = `${role}.${Math.floor(Date.now() / 1000) + MAX_AGE}`;
  return cookieHeader(`${payload}.${sign(payload)}`, MAX_AGE);
}
const clear = () => cookieHeader("", 0);

function readSession(req) {
  const raw = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return null;
  const [role, exp, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!role || !exp || !sig) return null;
  const expected = sign(`${role}.${exp}`);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  if (role !== "admin" && role !== "team") return null;
  return { role };
}

function require_(req, role = "team") {
  const s = readSession(req);
  if (!s) throw httpError(401, "Please sign in.");
  if (role === "admin" && s.role !== "admin") throw httpError(403, "Only admins can change the data.");
  return s;
}

function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
}

// Throttles password guessing. Skipped if storage isn't configured yet.
async function checkRateLimit(req) {
  if (!configured()) return;
  const n = Number(await cmd("GET", `ht4u:login:${clientIp(req)}`)) || 0;
  if (n >= MAX_ATTEMPTS) throw httpError(429, "Too many sign-in attempts. Try again in 15 minutes.");
}
async function recordFailure(req) {
  if (!configured()) return;
  const key = `ht4u:login:${clientIp(req)}`;
  const n = await cmd("INCR", key);
  if (Number(n) === 1) await cmd("EXPIRE", key, WINDOW);
}

module.exports = { roleForPassword, issue, clear, readSession, require: require_, checkRateLimit, recordFailure };
