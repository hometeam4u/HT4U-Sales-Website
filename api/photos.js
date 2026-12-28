// GET    /api/photos              (team)  -> { photos: { "<agent name, lowercased>": { name, image } } }
// PUT    /api/photos              (admin) { name, image: "data:image/jpeg;base64,..." } -> adds or replaces one agent's photo
// DELETE /api/photos?name=<name>  (admin) -> removes it
// Photos are small squares the browser crops and resizes before upload. They're stored in
// Supabase with the reports, never in the repo.
const { handler, readJson, send, httpError } = require("./_lib/http");
const auth = require("./_lib/auth");
const { getJson, setJson } = require("./_lib/store");

const KEY = "ht4u:photos";
const MAX_PHOTOS = 100; // keeps the GET response well under Vercel's 4.5 MB limit
const MAX_BYTES = 200 * 1024; // per photo, after decoding
const keyFor = (name) => String(name || "").trim().replace(/\s+/g, " ").toLowerCase();

// Checks the bytes really are a JPEG, PNG or WebP image, not just labelled as one
function checkImage(dataUrl) {
  const m = typeof dataUrl === "string" && dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) throw httpError(400, "Upload a JPEG, PNG or WebP photo.");
  const buf = Buffer.from(m[2], "base64");
  if (buf.length > MAX_BYTES) throw httpError(400, "That photo is too large. Try a smaller one.");
  const ok = {
    jpeg: buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
    png: buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    webp: buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP",
  }[m[1]];
  if (!ok) throw httpError(400, "That file isn't a valid image.");
  return dataUrl;
}

module.exports = handler(["GET", "PUT", "DELETE"], async (req, res) => {
  if (req.method === "GET") {
    auth.require(req);
    return send(res, 200, { photos: await getJson(KEY, {}) });
  }

  auth.require(req, "admin");
  const photos = await getJson(KEY, {});

  if (req.method === "DELETE") {
    const k = keyFor(new URL(req.url, "http://x").searchParams.get("name"));
    if (!photos[k]) throw httpError(404, "That photo no longer exists.");
    delete photos[k];
    await setJson(KEY, photos);
    return send(res, 200, { photos });
  }

  const body = await readJson(req);
  const name = String(body.name || "").trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) throw httpError(400, "Choose which agent the photo is for.");
  const k = keyFor(name);
  if (!photos[k] && Object.keys(photos).length >= MAX_PHOTOS) throw httpError(400, `You can keep up to ${MAX_PHOTOS} photos. Delete an old one first.`);
  photos[k] = { name, image: checkImage(body.image), updatedAt: new Date().toISOString() };
  await setJson(KEY, photos);
  send(res, 200, { photos });
});
