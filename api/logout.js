// POST /api/logout -> clears the session cookie
const { handler, send } = require("./_lib/http");
const auth = require("./_lib/auth");

module.exports = handler(["POST"], async (req, res) => {
  send(res, 200, { ok: true }, { "Set-Cookie": auth.clear() });
});
