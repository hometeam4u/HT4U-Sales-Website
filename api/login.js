// POST /api/login  { password }  -> sets the session cookie
const { handler, readJson, send, httpError } = require("./_lib/http");
const auth = require("./_lib/auth");

module.exports = handler(["POST"], async (req, res) => {
  await auth.checkRateLimit(req);
  const { password } = await readJson(req);
  if (typeof password !== "string" || !password) throw httpError(400, "Enter the password.");
  const role = auth.roleForPassword(password);
  if (!role) {
    await auth.recordFailure(req);
    await new Promise((r) => setTimeout(r, 400)); // slow down guessing
    throw httpError(401, "That password isn't right.");
  }
  send(res, 200, { role }, { "Set-Cookie": auth.issue(role) });
});
