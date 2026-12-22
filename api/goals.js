// GET /api/goals  (team)  -> { goals: { "2026": { gci, units, volume } } }
// PUT /api/goals  (admin) { year, gci, units, volume } -> saves that year's team goals
const { handler, readJson, send, httpError } = require("./_lib/http");
const auth = require("./_lib/auth");
const { getJson, setJson } = require("./_lib/store");

const KEY = "ht4u:goals";
const amount = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > 1e12) throw httpError(400, "Goals must be positive numbers.");
  return n;
};

module.exports = handler(["GET", "PUT"], async (req, res) => {
  if (req.method === "GET") {
    auth.require(req);
    return send(res, 200, { goals: await getJson(KEY, {}) });
  }
  auth.require(req, "admin");
  const body = await readJson(req);
  const year = Number(body.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw httpError(400, "Pick a year for the goals.");
  const goals = await getJson(KEY, {});
  const entry = { gci: amount(body.gci), units: amount(body.units), volume: amount(body.volume) };
  if (entry.gci === null && entry.units === null && entry.volume === null) delete goals[year];
  else goals[year] = entry;
  await setJson(KEY, goals);
  send(res, 200, { goals });
});
