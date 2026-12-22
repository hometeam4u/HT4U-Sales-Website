// GET /api/session -> { role } if signed in, 401 if not
const { handler, send } = require("./_lib/http");
const auth = require("./_lib/auth");

module.exports = handler(["GET"], async (req, res) => {
  send(res, 200, auth.require(req));
});
