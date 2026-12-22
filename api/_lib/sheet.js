// Reads an exported report into { headers, rows } with no third-party packages.
// Detects the format from the file's contents, not its name, so an .xlsx saved
// as ".png" (or with no extension) still works. Supports .xlsx and .csv.

const zlib = require("zlib");

const MAX_UNZIPPED = 40 * 1024 * 1024;

// ---------- ZIP (an .xlsx file is a zip of XML files) ----------
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("not a zip");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip directory");
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (!/^(xl\/|\[Content_Types\])/.test(name) || name.endsWith("/")) continue;
    total += usize;
    if (total > MAX_UNZIPPED) throw new Error("file expands too large");
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.subarray(start, start + csize);
    files[name] = method === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength: MAX_UNZIPPED });
  }
  return files;
}

// ---------- XLSX ----------
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(parseInt(e[1] === "x" || e[1] === "X" ? e.slice(2) : e.slice(1), e[1] === "x" || e[1] === "X" ? 16 : 10)) : ENT[e] ?? m);
const attr = (s, name) => (s.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
const textOf = (xml) => decode((xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || [])
  .map((t) => t.replace(/^<t\b[^>]*>|<\/t>$/g, "")).join(""));

function colIndex(ref) {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Which cell styles are dates, so serial numbers can become YYYY-MM-DD.
function dateStyles(stylesXml) {
  if (!stylesXml) return new Set();
  const custom = {};
  for (const m of stylesXml.matchAll(/<numFmt\b[^>]*>/g)) custom[attr(m[0], "numFmtId")] = decode(attr(m[0], "formatCode") || "");
  const xfs = (stylesXml.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/) || [""])[0].match(/<xf\b[^>]*>/g) || [];
  const out = new Set();
  xfs.forEach((xf, i) => {
    const id = Number(attr(xf, "numFmtId") || 0);
    const code = (custom[id] || "").replace(/"[^"]*"|\[[^\]]*\]/g, "");
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (custom[id] && /[dy]/i.test(code) && !/^[#0.,%\s]*$/.test(code))) out.add(i);
  });
  return out;
}

function serialToDate(n) {
  const ms = Math.round((n - 25569) * 864e5); // Excel epoch, 1900 system
  return new Date(ms).toISOString().slice(0, 10);
}

function parseXlsx(buf) {
  const z = unzip(buf);
  const str = (name) => (z[name] ? z[name].toString("utf8") : null);
  const wb = str("xl/workbook.xml");
  if (!wb) throw new Error("not a spreadsheet");

  // First sheet, resolved through the workbook relationships
  const first = (wb.match(/<sheet\b[^>]*>/) || [""])[0];
  const sheetName = decode(attr(first, "name") || "Sheet1");
  const rid = attr(first, "r:id");
  let sheetPath = "xl/worksheets/sheet1.xml";
  const rels = str("xl/_rels/workbook.xml.rels");
  if (rels && rid) {
    const rel = (rels.match(new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*>`)) || [""])[0];
    const target = attr(rel, "Target");
    if (target) sheetPath = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
  }
  const sheet = str(sheetPath);
  if (!sheet) throw new Error("sheet not found");

  const shared = (str("xl/sharedStrings.xml") || "").match(/<si\b[\s\S]*?<\/si>/g)?.map(textOf) || [];
  const dates = dateStyles(str("xl/styles.xml"));

  const grid = [];
  for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const r = Number(attr(rm[1], "r")) - 1 || grid.length;
    const row = [];
    let next = 0;
    for (const cm of (rm[2] || "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = cm[1], body = cm[2] || "";
      const ref = attr(a, "r");
      const ci = ref ? colIndex(ref) : next;
      next = ci + 1;
      const t = attr(a, "t");
      const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      let val = null;
      if (t === "s") val = v != null ? shared[Number(v)] ?? null : null;
      else if (t === "inlineStr") val = textOf(body);
      else if (t === "str" || t === "e") val = v != null ? decode(v) : null;
      else if (t === "b") val = v === "1";
      else if (v != null) {
        const num = Number(v);
        val = dates.has(Number(attr(a, "s"))) && Number.isFinite(num) ? serialToDate(num) : num;
      }
      row[ci] = val;
    }
    grid[r] = row;
  }
  return { sheetName, grid: Array.from(grid, (r) => r || []) };
}

// ---------- CSV ----------
function parseCsv(text) {
  text = text.replace(/^\uFEFF/, "");
  const delim = (text.split("\n")[0].match(/\t/g) || []).length > (text.split("\n")[0].match(/,/g) || []).length ? "\t" : ",";
  const grid = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); grid.push(row); row = []; field = "";
    } else field += c;
  }
  if (field || row.length) { row.push(field); grid.push(row); }
  // Numbers like "$1,234.50" or "12%" become numbers; blanks become null
  return grid.map((r) => r.map((s) => {
    s = s.trim();
    if (s === "") return null;
    const n = s.replace(/^\$|,/g, "");
    return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : s;
  }));
}

// ---------- Public ----------
function clean(v) {
  if (typeof v === "string") { v = v.trim(); return v === "" ? null : v; }
  return v === undefined ? null : v;
}

function parseReport(buf) {
  let grid, sheetName = null;
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) {
    try { ({ grid, sheetName } = parseXlsx(buf)); }
    catch (e) { throw Object.assign(new Error("This looks like an Excel file but it couldn't be read. Try exporting it again, or save it as CSV."), { status: 400, expose: true }); }
  } else if (buf.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1") {
    throw Object.assign(new Error("This is an old-style .xls file. Open it in Excel and save it as .xlsx or CSV, then upload that."), { status: 400, expose: true });
  } else {
    const text = buf.toString("utf8");
    if (text.includes("\u0000") || /^\s*</.test(text)) {
      throw Object.assign(new Error("This file isn't a spreadsheet. Upload the report as .xlsx or CSV."), { status: 400, expose: true });
    }
    grid = parseCsv(text);
  }

  const rows = grid.map((r) => Array.from(r, clean)).filter((r) => r.some((v) => v !== null));
  if (rows.length < 2) throw Object.assign(new Error("The report needs a header row and at least one row of data."), { status: 400, expose: true });
  const width = Math.max(...rows.map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => (rows[0][i] != null ? String(rows[0][i]) : `Column ${i + 1}`));
  const body = rows.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? null));
  return { sheetName, headers, rows: body };
}

module.exports = { parseReport };
