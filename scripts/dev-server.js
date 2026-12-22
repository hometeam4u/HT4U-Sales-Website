// Local preview of the site, including the private dashboard and its API.
//   node scripts/dev-server.js      then open http://localhost:3000/team.html
// Uses a local JSON file for storage (.local-data/, ignored by Git) and the
// passwords below unless you set TEAM_PASSWORD / ADMIN_PASSWORD yourself.
// On Vercel none of this file is used.

const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
process.env.HT4U_LOCAL_STORE ||= path.join(ROOT, ".local-data", "store.json");
process.env.HT4U_INSECURE_COOKIE = "1"; // plain http on localhost
process.env.TEAM_PASSWORD ||= "team-local";
process.env.ADMIN_PASSWORD ||= "admin-local";
process.env.SESSION_SECRET ||= "local-dev-secret-local-dev-secret-local-dev";
const PORT = Number(process.env.PORT) || 3000;

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const m = url.pathname.match(/^\/api\/([a-z-]+)$/);
  if (m) {
    const file = path.join(ROOT, "api", m[1] + ".js");
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end("Not found"); }
    return require(file)(req, res);
  }
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  if (p.endsWith("/")) p += "index.html";
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || /[/\\](\.|api[/\\]|scripts[/\\])/.test(path.relative(ROOT, file).replace(/^/, "/"))) { res.statusCode = 404; return res.end("Not found"); }
  fs.readFile(file, (err, data) => {
    if (err) { res.statusCode = 404; return res.end("Not found"); }
    res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`HomeTeam4u local preview: http://localhost:${PORT}/team.html`);
  console.log(`Team password: ${process.env.TEAM_PASSWORD}   Admin password: ${process.env.ADMIN_PASSWORD}`);
});
