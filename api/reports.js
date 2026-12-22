// GET    /api/reports            (team)  -> { reports: [...] }
// POST   /api/reports            (admin) { name, period, filename, file: base64 } -> adds or replaces a report
// DELETE /api/reports?id=<id>    (admin) -> removes a report
const crypto = require("crypto");
const { handler, readJson, send, httpError } = require("./_lib/http");
const auth = require("./_lib/auth");
const { getJson, setJson } = require("./_lib/store");
const { parseReport } = require("./_lib/sheet");

const KEY = "ht4u:reports";
const MAX_REPORTS = 25;
const MAX_ROWS = 20000;
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

module.exports = handler(["GET", "POST", "DELETE"], async (req, res) => {
  if (req.method === "GET") {
    auth.require(req);
    return send(res, 200, { reports: await getJson(KEY, []) });
  }

  auth.require(req, "admin");
  const reports = await getJson(KEY, []);

  if (req.method === "DELETE") {
    const id = new URL(req.url, "http://x").searchParams.get("id");
    const next = reports.filter((r) => r.id !== id);
    if (next.length === reports.length) throw httpError(404, "That report no longer exists.");
    await setJson(KEY, next);
    return send(res, 200, { reports: next });
  }

  const body = await readJson(req);
  const filename = text(body.filename, 200);
  if (typeof body.file !== "string" || !body.file) throw httpError(400, "Choose a file to upload.");
  const parsed = parseReport(Buffer.from(body.file, "base64"));
  if (parsed.rows.length > MAX_ROWS) throw httpError(400, `That report has more than ${MAX_ROWS.toLocaleString()} rows.`);

  const name = text(body.name, 80) || parsed.headers.slice(1, 2).join("") || filename.replace(/\.[^.]+$/, "") || "Report";
  const report = {
    id: crypto.randomUUID(),
    name,
    period: text(body.period, 80),
    filename,
    uploadedAt: new Date().toISOString(),
    headers: parsed.headers,
    rows: parsed.rows,
  };

  // A report with the same name replaces the old one (that's how you refresh data)
  const next = [report, ...reports.filter((r) => r.name.toLowerCase() !== name.toLowerCase())];
  if (next.length > MAX_REPORTS) throw httpError(400, `You can keep up to ${MAX_REPORTS} reports. Delete an old one first.`);
  await setJson(KEY, next);
  send(res, 200, { report: { id: report.id, name, rows: report.rows.length, columns: report.headers.length }, reports: next });
});
