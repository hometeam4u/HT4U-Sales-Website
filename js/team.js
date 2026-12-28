// HomeTeam4u — private team dashboard (team.html)
// No data lives in this file or anywhere in the repo. After sign-in it loads the
// reports an admin uploaded (clarityNOW exports) from /api/reports and renders
// whatever columns each report has: totals, a leaderboard and a full table.
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const MONEY = /volume|gci|price|income|commission|revenue|amount|sales \$|\$|cost|fee|profit|net/i;
  const fmtMoneyShort = (v) => {
    const a = Math.abs(v), s = v < 0 ? "-" : "";
    return a >= 1e6 ? `${s}$${(a / 1e6).toFixed(2)}M` : a >= 1e4 ? `${s}$${(a / 1e3).toFixed(1)}K` : `${s}$${Math.round(a).toLocaleString("en-US")}`;
  };
  const fmtMoney = (v) => (v < 0 ? "-" : "") + "$" + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const fmtNum = (v) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const fmtWhen = (iso) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

  const state = { role: null, reports: [], reportId: null, metric: null, sortCol: null, sortDir: "desc", search: "", showInactive: false, agent: "all", period: "ytd", from: "", to: "", goals: {}, photos: {}, mode: "generic", year: new Date().getFullYear() };
  // Columns never shown on screen or in exports (client contact details)
  const PRIVATE_COL = /e-?mail|phone|mobile|cell/i;

  // ---------------------------------------------------------------------------
  // API
  // ---------------------------------------------------------------------------
  async function api(path, opts = {}) {
    const r = await fetch(path, {
      credentials: "same-origin",
      ...opts,
      headers: opts.body ? { "Content-Type": "application/json" } : {},
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && path !== "/api/login") { showLogin(); throw new Error(data.error || "Please sign in."); }
    if (!r.ok) throw new Error(data.error || `Request failed (${r.status}).`);
    return data;
  }

  // ---------------------------------------------------------------------------
  // Sign in / out
  // ---------------------------------------------------------------------------
  function showLogin(msg) {
    $("#loading").hidden = true;
    $("#app").hidden = true;
    $("#login").hidden = false;
    const err = $("#login-error");
    err.hidden = !msg;
    err.textContent = msg || "";
    $("#login-password").value = "";
    $("#login-password").focus();
  }

  async function showApp(role) {
    state.role = role;
    $("#loading").hidden = true;
    $("#login").hidden = true;
    $("#app").hidden = false;
    $("#role-label").textContent = role === "admin" ? "Admin" : "Team member";
    $$("[data-admin]").forEach((el) => (el.hidden = role !== "admin"));
    await loadReports();
    selectTab(location.hash.slice(1));
    syncSidebar();
  }

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("#login-btn"), err = $("#login-error");
    btn.disabled = true; btn.textContent = "Signing in…"; err.hidden = true;
    try {
      const { role } = await api("/api/login", { method: "POST", body: JSON.stringify({ password: $("#login-password").value }) });
      await showApp(role);
    } catch (ex) {
      err.textContent = ex.message; err.hidden = false;
      $("#login-password").select();
    } finally {
      btn.disabled = false; btn.textContent = "Sign in";
    }
  });

  $$("[data-signout]").forEach((el) => el.addEventListener("click", async (e) => {
    e.preventDefault();
    await fetch("/api/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    state.reports = [];
    showLogin();
  }));

  // ---------------------------------------------------------------------------
  // Reports
  // ---------------------------------------------------------------------------
  async function loadReports() {
    const [{ reports }, goals, photos] = await Promise.all([
      api("/api/reports"),
      api("/api/goals").then((g) => g.goals).catch(() => ({})),
      api("/api/photos").then((p) => p.photos).catch(() => ({})),
    ]);
    state.goals = goals || {};
    setPhotos(photos);
    setReports(reports);
  }

  // clarityNOW exports dollar amounts as text ("$829000"); turn columns like that into numbers
  const NUMERIC_TEXT = /^\(?-?\$?-?[\d,]+(\.\d+)?\)?$/;
  function normalize(report) {
    if (report._normalized) return report;
    report.headers.forEach((_, i) => {
      const vals = report.rows.map((r) => r[i]).filter((v) => v !== null && v !== "");
      if (!vals.length || vals.every((v) => typeof v === "number")) return;
      if (!vals.every((v) => typeof v === "number" || (typeof v === "string" && NUMERIC_TEXT.test(v.trim())))) return;
      for (const r of report.rows) {
        const v = r[i];
        if (typeof v !== "string") continue;
        const t = v.trim();
        const neg = /^\(.*\)$/.test(t) || t.includes("-");
        const n = Number(t.replace(/[()$,-]/g, ""));
        r[i] = Number.isFinite(n) ? (neg ? -n : n) : v;
      }
    });
    report._normalized = true;
    return report;
  }

  function setReports(reports) {
    state.reports = reports.map(normalize);
    const saved = localStorage.getItem("ht4u-report");
    const keep = reports.find((r) => r.id === state.reportId) || reports.find((r) => r.name === saved) || reports[0];
    state.reportId = keep ? keep.id : null;
    $("#f-report").innerHTML = reports.length
      ? reports.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")
      : `<option value="">No reports yet</option>`;
    $("#f-report").value = state.reportId || "";
    $("#report-names").innerHTML = reports.map((r) => `<option value="${esc(r.name)}">`).join("");
    state.metric = null; state.sortCol = null; state.agent = "all";
    render();
    renderReportList();
    renderPhotoList();
  }

  $("#f-report").addEventListener("change", (e) => {
    state.reportId = e.target.value;
    const r = current();
    if (r) localStorage.setItem("ht4u-report", r.name);
    state.metric = null; state.sortCol = null; state.agent = "all";
    render();
  });

  const current = () => state.reports.find((r) => r.id === state.reportId) || null;

  // Works out which column names the rows and which columns are numbers.
  function analyze(report) {
    const { headers, rows } = report;
    const cols = headers.map((h, i) => {
      const vals = rows.map((r) => r[i]).filter((v) => v !== null && v !== "");
      const numeric = vals.length > 0 && vals.every((v) => typeof v === "number");
      return { i, name: h, numeric, money: numeric && MONEY.test(h), filled: vals.length, hidden: PRIVATE_COL.test(h) };
    });
    const label = cols.find((c) => !c.numeric && c.filled) || cols[0];
    const nums = cols.filter((c) => c.numeric && c.i !== label.i);
    const active = (r) => nums.some((c) => typeof r[c.i] === "number" && r[c.i] !== 0);
    return { cols, label, nums, active };
  }

  const fmtCell = (col, v) => (v === null || v === undefined || v === "" ? "—" : col.money ? fmtMoney(v) : typeof v === "number" ? fmtNum(v) : String(v));

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  function setMode(mode) {
    const changed = state.mode !== mode;
    state.mode = mode;
    $$("[data-mode]").forEach((el) => (el.hidden = el.dataset.mode !== mode));
    // Keep the open tab if it still exists, otherwise go to the mode's first view
    const open = tabBtns.find((b) => b.getAttribute("aria-selected") === "true");
    if (changed || !open || open.hidden) selectTab(mode === "deals" ? "ceo" : "overview");
  }

  function render() {
    const r = current();
    const has = Boolean(r);
    const map = has && window.HT4UDeals ? window.HT4UDeals.detect(r) : null;
    const reportMeta = has ? [esc(r.name), r.period ? esc(r.period) : "Date range not set", `Updated ${esc(fmtWhen(r.uploadedAt))}`] : [];

    if (map) {
      setMode("deals");
      const agents = window.HT4UDeals.agents(r, map);
      if (state.agent !== "all" && !agents.includes(state.agent)) state.agent = "all";
      $("#f-agent").innerHTML = `<option value="all">All agents (${agents.length})</option>` +
        agents.map((a) => `<option value="${esc(a)}">${esc(a)}</option>`).join("");
      $("#f-agent").value = state.agent;
      $("#f-period").value = state.period;
      $("#f-dates").hidden = state.period !== "custom";
      // Dials / contacts live in a separate activity report, if one was uploaded
      const actReport = state.reports.find((x) => x !== r && window.HT4UDeals.activityMap(x));
      const activity = actReport ? { report: actReport, map: window.HT4UDeals.activityMap(actReport) } : null;
      const out = window.HT4UDeals.render({ report: r, map, goals: state.goals, agent: state.agent, period: state.period, from: state.from, to: state.to, activity });
      state.year = out.year;
      $("#meta").innerHTML = [esc(out.subtitle), ...reportMeta.slice(1)].join(" · ");
      renderTable();
      fillGoalsForm();
      return;
    }

    setMode("generic");
    $("#kpis").hidden = !has;
    $("#lb-card").hidden = !has;
    $("#overview-empty").innerHTML = has ? "" : emptyState();
    $("#meta").innerHTML = reportMeta.join(" · ");
    if (!has) { renderTable(); return; }
    renderKpis(r);
    renderLeaderboard(r);
    renderTable();
  }

  $("#f-agent").addEventListener("change", (e) => { state.agent = e.target.value; render(); });
  const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  $("#f-period").addEventListener("change", (e) => {
    state.period = e.target.value;
    if (state.period === "custom" && !(state.from && state.to)) {
      const now = new Date();
      state.from = isoDay(new Date(now.getFullYear(), 0, 1));
      state.to = isoDay(now);
    }
    $("#f-from").value = state.from;
    $("#f-to").value = state.to;
    render();
  });
  $("#f-from").addEventListener("change", (e) => { if (e.target.value) { state.from = e.target.value; render(); } });
  $("#f-to").addEventListener("change", (e) => { if (e.target.value) { state.to = e.target.value; render(); } });

  function emptyState() {
    const admin = state.role === "admin";
    return `<section class="card empty">
      <svg class="card__icon card__icon--accent" aria-hidden="true"><use href="#i-upload"/></svg>
      <h2>No data yet</h2>
      <p>${admin
        ? "Export a report from clarityNOW as Excel or CSV, then upload it under <b>Manage data</b>."
        : "An admin needs to upload a clarityNOW report before numbers show up here."}</p>
      ${admin ? `<button class="btn btn--primary btn--sm" data-goto="manage">Upload a report</button>` : ""}
    </section>`;
  }

  function renderKpis(report) {
    const a = analyze(report);
    const activeRows = report.rows.filter(a.active);
    const tiles = a.nums.slice(0, 5).map((c) => {
      const vals = report.rows.map((r) => r[c.i]).filter((v) => typeof v === "number");
      const total = vals.reduce((s, v) => s + v, 0);
      let leader = null;
      for (const r of report.rows) if (typeof r[c.i] === "number" && (!leader || r[c.i] > leader[c.i])) leader = r;
      const foot = leader && leader[c.i] > 0
        ? `<span class="muted">Top: ${esc(leader[a.label.i] ?? "—")} (${c.money ? fmtMoneyShort(leader[c.i]) : fmtNum(leader[c.i])})</span>`
        : `<span class="muted">No values in this report</span>`;
      return tile(c.name, c.money ? "dollar-circle" : "chart",
        `<span title="${esc(c.money ? fmtMoney(total) : fmtNum(total))}">${c.money ? fmtMoneyShort(total) : fmtNum(total)}</span>`,
        `${foot}<span class="muted">${vals.length} of ${report.rows.length} rows have a value</span>`);
    });
    tiles.push(tile(`Active ${a.label.name}`, "users", `${activeRows.length} <small>of ${report.rows.length}</small>`,
      `<span class="muted">Rows with at least one number above zero</span>`));
    $("#kpis").innerHTML = tiles.join("");
  }

  function tile(title, icon, value, foot) {
    const r = current();
    return `<section class="card kpi">
      <div class="kpi__top">
        <div><div class="kpi__eyebrow">${esc(r.period || "Report total")}</div><h2 class="kpi__title">${esc(title)}</h2></div>
        <svg class="card__icon" aria-hidden="true"><use href="#i-${icon}"/></svg>
      </div>
      <div class="kpi__value">${value}</div>
      <div class="kpi__foot kpi__foot--stack">${foot}</div>
    </section>`;
  }

  function renderLeaderboard(report) {
    const a = analyze(report);
    const sel = $("#f-metric");
    if (!a.nums.length) {
      $("#lb-card").hidden = true;
      return;
    }
    if (state.metric === null || !a.nums.some((c) => c.i === state.metric)) state.metric = a.nums[0].i;
    sel.innerHTML = a.nums.map((c) => `<option value="${c.i}">Rank by ${esc(c.name)}</option>`).join("");
    sel.value = String(state.metric);
    const col = a.nums.find((c) => c.i === state.metric);

    const ranked = report.rows
      .filter((r) => typeof r[col.i] === "number" && r[col.i] > 0)
      .sort((x, y) => y[col.i] - x[col.i]);
    const max = ranked.length ? ranked[0][col.i] : 0;
    $("#podium").innerHTML = ranked.length >= 2 && window.HT4UDeals
      ? window.HT4UDeals.podium(ranked.map((r) => ({ name: String(r[a.label.i] ?? "—"), value: r[col.i] })), col.name, col.money ? fmtMoneyShort : fmtNum)
      : "";
    $("#lb-sub").textContent = ranked.length
      ? `${ranked.length} of ${report.rows.length} ${a.label.name.toLowerCase()} have ${col.name.toLowerCase()} above zero. Hover a bar for every number.`
      : "";

    $("#bars").innerHTML = ranked.length
      ? `<ol class="bars__list">${ranked.map((r, k) => {
          const v = r[col.i];
          return `<li class="bars__row" tabindex="0" data-row="${report.rows.indexOf(r)}">
            <span class="bars__rank">${k + 1}</span>
            <span class="bars__name">${esc(r[a.label.i] ?? "—")}</span>
            <span class="bars__track"><span class="bars__fill" style="width:${Math.max(1.5, (v / max) * 100)}%"></span></span>
            <span class="bars__val">${col.money ? fmtMoneyShort(v) : fmtNum(v)}</span>
          </li>`;
        }).join("")}</ol><div class="tooltip" id="bars-tip" role="tooltip"></div>`
      : `<p class="note">No one has ${esc(col.name.toLowerCase())} above zero in this report.</p>`;

    // Data gaps: rows counted in this metric that are blank in another column
    const gaps = a.nums.filter((c) => c.i !== col.i).map((c) => {
      const n = ranked.filter((r) => r[c.i] === null).length;
      return n ? `${n} with ${esc(col.name)} have no ${esc(c.name)}` : "";
    }).filter(Boolean);
    const note = $("#lb-note");
    note.hidden = !gaps.length;
    note.innerHTML = gaps.length ? `<b>Check in clarityNOW:</b> ${gaps.join("; ")}. Totals above only include the values that are there.` : "";
  }

  $("#f-metric").addEventListener("change", (e) => {
    state.metric = Number(e.target.value);
    renderLeaderboard(current());
  });

  // Tooltip: every number for the hovered or focused row
  function showTip(li) {
    const report = current(), tip = $("#bars-tip");
    if (!report || !tip || !li) return;
    const a = analyze(report);
    const row = report.rows[Number(li.dataset.row)];
    tip.innerHTML = `<strong>${esc(row[a.label.i] ?? "—")}</strong>` +
      a.nums.map((c) => `${esc(c.name)}: ${fmtCell(c, row[c.i])}`).join("<br>");
    const box = $("#bars").getBoundingClientRect(), fill = li.querySelector(".bars__fill").getBoundingClientRect();
    tip.style.left = `${Math.min(box.width - 120, Math.max(120, fill.right - box.left))}px`;
    tip.style.top = `${fill.top - box.top}px`;
    tip.classList.add("is-on");
  }
  const hideTip = () => { const t = $("#bars-tip"); if (t) t.classList.remove("is-on"); };
  $("#bars").addEventListener("mouseover", (e) => showTip(e.target.closest(".bars__row")));
  $("#bars").addEventListener("mouseleave", hideTip);
  $("#bars").addEventListener("focusin", (e) => showTip(e.target.closest(".bars__row")));
  $("#bars").addEventListener("focusout", hideTip);

  // ---------------------------------------------------------------------------
  // Table
  // ---------------------------------------------------------------------------
  function tableRows() {
    const report = current();
    if (!report) return { report: null, rows: [] };
    const a = analyze(report);
    let rows = report.rows.slice();
    if (!state.showInactive && a.nums.length) rows = rows.filter(a.active);
    if (state.search) {
      const q = state.search.toLowerCase();
      const shown = a.cols.filter((c) => !c.hidden);
      rows = rows.filter((r) => shown.some((c) => r[c.i] !== null && String(r[c.i]).toLowerCase().includes(q)));
    }
    if (state.sortCol === null) state.sortCol = a.nums.length ? a.nums[0].i : a.label.i;
    const i = state.sortCol, dir = state.sortDir === "asc" ? 1 : -1;
    rows.sort((x, y) => {
      const u = x[i], v = y[i];
      if (u === null && v === null) return 0;
      if (u === null) return 1;
      if (v === null) return -1;
      return (typeof u === "number" && typeof v === "number" ? u - v : String(u).localeCompare(String(v))) * dir;
    });
    return { report, rows, a };
  }

  function renderTable() {
    const { report, rows, a } = tableRows();
    const table = $("#rows-table");
    if (!report) {
      table.tHead.innerHTML = "";
      table.tBodies[0].innerHTML = `<tr><td>No report uploaded yet.</td></tr>`;
      $("#rows-sub").textContent = "";
      return;
    }
    const cols = a.cols.filter((c) => !c.hidden && c.filled);
    table.tHead.innerHTML = `<tr>${cols.map((c) => {
      const sort = c.i === state.sortCol ? ` aria-sort="${state.sortDir === "asc" ? "ascending" : "descending"}"` : "";
      return `<th scope="col"${c.numeric ? ' class="num"' : ""} data-col="${c.i}"${sort}><button>${esc(c.name)}</button></th>`;
    }).join("")}</tr>`;
    table.tBodies[0].innerHTML = rows.length
      ? rows.map((r) => `<tr>${cols.map((c) => `<td${c.numeric ? ' class="num"' : ""}>${esc(fmtCell(c, r[c.i]))}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${cols.length}">No rows match.</td></tr>`;
    const hidden = report.rows.length - rows.length;
    const priv = a.cols.filter((c) => c.hidden).length;
    $("#rows-sub").textContent = `Showing ${rows.length} of ${report.rows.length} rows${hidden && !state.showInactive && !state.search ? " (rows with no activity are hidden)" : ""}. Click a column header to sort.${priv ? " Client contact details are not shown." : ""}`;
  }

  $("#rows-table").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-col]");
    if (!th) return;
    const i = Number(th.dataset.col);
    if (state.sortCol === i) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
    else { state.sortCol = i; state.sortDir = analyze(current()).cols[i].numeric ? "desc" : "asc"; }
    renderTable();
  });
  $("#f-search").addEventListener("input", (e) => { state.search = e.target.value.trim(); renderTable(); });
  $("#f-inactive").addEventListener("change", (e) => { state.showInactive = e.target.checked; renderTable(); });

  $("#export-csv").addEventListener("click", () => {
    const { report, rows, a: info } = tableRows();
    if (!report) return;
    const cols = info.cols.filter((c) => !c.hidden && c.filled);
    const cell = (v) => (v === null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const csv = [cols.map((c) => c.name), ...rows.map((r) => cols.map((c) => r[c.i]))].map((r) => r.map(cell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `${report.name.replace(/[^\w-]+/g, "-").toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // ---------------------------------------------------------------------------
  // Manage data (admins)
  // ---------------------------------------------------------------------------
  function renderReportList() {
    const list = $("#report-list");
    list.innerHTML = state.reports.length
      ? state.reports.map((r) => `<li>
          <div>
            <strong>${esc(r.name)}</strong>
            <small>${r.period ? esc(r.period) + " · " : ""}${r.rows.length} rows · ${esc(r.filename || "uploaded file")} · ${esc(fmtWhen(r.uploadedAt))}</small>
          </div>
          <button class="icon-btn" data-delete="${esc(r.id)}" aria-label="Delete ${esc(r.name)}" title="Delete"><svg class="ico ico--sm"><use href="#i-trash"/></svg></button>
        </li>`).join("")
      : `<li class="report-list__empty">Nothing uploaded yet.</li>`;
  }

  $("#report-list").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-delete]");
    if (!btn) return;
    const r = state.reports.find((x) => x.id === btn.dataset.delete);
    if (!r || !confirm(`Delete "${r.name}"? The team will no longer see it.`)) return;
    btn.disabled = true;
    try {
      const { reports } = await api(`/api/reports?id=${encodeURIComponent(r.id)}`, { method: "DELETE" });
      setReports(reports);
    } catch (ex) {
      alert(ex.message);
      btn.disabled = false;
    }
  });

  function fillGoalsForm() {
    const yr = $("#g-year");
    if (!yr || document.activeElement && $("#goals-form").contains(document.activeElement)) return;
    yr.value = yr.value || state.year;
    const g = state.goals[yr.value] || {};
    $("#g-gci").value = g.gci != null ? g.gci.toLocaleString("en-US") : "";
    $("#g-units").value = g.units != null ? g.units.toLocaleString("en-US") : "";
    $("#g-volume").value = g.volume != null ? g.volume.toLocaleString("en-US") : "";
  }
  $("#g-year").addEventListener("change", () => {
    const g = state.goals[$("#g-year").value] || {};
    $("#g-gci").value = g.gci != null ? g.gci.toLocaleString("en-US") : "";
    $("#g-units").value = g.units != null ? g.units.toLocaleString("en-US") : "";
    $("#g-volume").value = g.volume != null ? g.volume.toLocaleString("en-US") : "";
  });

  $("#goals-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#g-msg"), btn = $("#g-btn");
    const say = (t, kind) => { msg.textContent = t; msg.className = `form-msg form-msg--${kind}`; msg.hidden = false; };
    btn.disabled = true;
    try {
      const { goals } = await api("/api/goals", {
        method: "PUT",
        body: JSON.stringify({ year: $("#g-year").value, gci: $("#g-gci").value, units: $("#g-units").value, volume: $("#g-volume").value }),
      });
      state.goals = goals;
      say(`Saved goals for ${$("#g-year").value}. The dashboards now show progress against them.`, "ok");
      render();
    } catch (ex) {
      say(ex.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  // ---------------------------------------------------------------------------
  // Agent photos (admins upload; everyone sees them on podiums and leaderboards)
  // ---------------------------------------------------------------------------
  function setPhotos(photos) {
    state.photos = photos || {};
    if (window.HT4UDeals) window.HT4UDeals.setPhotos(state.photos);
  }

  // Every agent name in the uploaded reports, for the photo name picker
  function allAgentNames() {
    const names = new Set(Object.values(state.photos).map((p) => p.name));
    for (const r of state.reports) {
      const D = window.HT4UDeals;
      const map = D && D.detect(r);
      if (map) { D.agents(r, map).forEach((n) => n !== "Unassigned" && names.add(n)); continue; }
      const act = D && D.activityMap(r);
      if (act) r.rows.forEach((row) => { const n = row[act.name]; if (typeof n === "string" && n.trim()) names.add(n.trim()); });
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }

  function renderPhotoList() {
    const names = allAgentNames();
    $("#agent-names").innerHTML = names.map((n) => `<option value="${esc(n)}">`).join("");
    const list = Object.entries(state.photos).sort((a, b) => a[1].name.localeCompare(b[1].name));
    const missing = names.filter((n) => !state.photos[n.toLowerCase().replace(/\s+/g, " ")]).length;
    $("#photo-list").innerHTML = (list.length
      ? list.map(([k, p]) => `<li>
          <img src="${esc(p.image)}" alt="" />
          <span>${esc(p.name)}</span>
          <button class="icon-btn" type="button" data-photo-delete="${esc(k)}" aria-label="Delete photo of ${esc(p.name)}" title="Delete"><svg class="ico ico--sm"><use href="#i-trash"/></svg></button>
        </li>`).join("")
      : `<li class="report-list__empty">No photos yet.</li>`) +
      (missing ? `<li class="photo-list__note">${missing} agent${missing === 1 ? "" : "s"} in your reports ${missing === 1 ? "has" : "have"} no photo yet.</li>` : "");
  }

  // Center-crops to a square and resizes, so photos stay small (about 15–30 KB)
  function squarePhoto(file, size = 256) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const c = document.createElement("canvas");
        c.width = c.height = size;
        const g = c.getContext("2d");
        g.fillStyle = "#fff";
        g.fillRect(0, 0, size, size);
        g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file couldn't be read as an image.")); };
      img.src = url;
    });
  }

  let photoData = null;
  $("#ph-file").addEventListener("change", async (e) => {
    const file = e.target.files[0], prev = $("#ph-preview"), msg = $("#ph-msg");
    photoData = null; prev.hidden = true; msg.hidden = true;
    if (!file) return;
    try {
      photoData = await squarePhoto(file);
      prev.innerHTML = `<img src="${photoData}" alt="Preview of the cropped photo" />`;
      prev.hidden = false;
    } catch (ex) {
      msg.textContent = ex.message; msg.className = "form-msg form-msg--error"; msg.hidden = false;
    }
  });

  $("#photo-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#ph-msg"), btn = $("#ph-btn"), name = $("#ph-name").value.trim();
    const say = (t, kind) => { msg.textContent = t; msg.className = `form-msg form-msg--${kind}`; msg.hidden = false; };
    if (!name) return say("Type or pick the agent's name first.", "error");
    if (!photoData) return say("Choose a photo first.", "error");
    const known = allAgentNames().some((n) => n.toLowerCase() === name.toLowerCase());
    btn.disabled = true;
    say("Saving…", "info");
    try {
      const { photos } = await api("/api/photos", { method: "PUT", body: JSON.stringify({ name, image: photoData }) });
      setPhotos(photos);
      render();
      renderPhotoList();
      $("#photo-form").reset();
      $("#ph-preview").hidden = true;
      photoData = null;
      say(known ? `Saved the photo for ${name}.` : `Saved. "${name}" doesn't match a name in your reports yet, so check the spelling matches clarityNOW.`, known ? "ok" : "info");
    } catch (ex) {
      say(ex.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  $("#photo-list").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-photo-delete]");
    if (!btn) return;
    const p = state.photos[btn.dataset.photoDelete];
    if (!p || !confirm(`Delete the photo of ${p.name}?`)) return;
    btn.disabled = true;
    try {
      const { photos } = await api(`/api/photos?name=${encodeURIComponent(p.name)}`, { method: "DELETE" });
      setPhotos(photos);
      render();
      renderPhotoList();
    } catch (ex) {
      alert(ex.message);
      btn.disabled = false;
    }
  });

  function toBase64(buf) {
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  $("#upload-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = $("#up-file").files[0], msg = $("#up-msg"), btn = $("#up-btn");
    const say = (text, kind) => { msg.textContent = text; msg.className = `form-msg form-msg--${kind}`; msg.hidden = false; };
    if (!file) return say("Choose a report file first.", "error");
    if (file.size > 3 * 1024 * 1024) return say("That file is over 3 MB. Export a smaller date range or save it as CSV.", "error");
    btn.disabled = true;
    say("Uploading…", "info");
    try {
      const out = await api("/api/reports", {
        method: "POST",
        body: JSON.stringify({
          name: $("#up-name").value,
          period: $("#up-period").value,
          filename: file.name,
          file: toBase64(await file.arrayBuffer()),
        }),
      });
      state.reportId = out.report.id;
      localStorage.setItem("ht4u-report", out.report.name);
      setReports(out.reports);
      $("#upload-form").reset();
      say(`Uploaded "${out.report.name}": ${out.report.rows} rows, ${out.report.columns} columns. It's live for the team now.`, "ok");
    } catch (ex) {
      say(ex.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  // ---------------------------------------------------------------------------
  // Tabs & sidebar (same behavior as the demo dashboard)
  // ---------------------------------------------------------------------------
  const tabBtns = $$('[role="tab"]');
  const sideLinks = $$(".sidebar__nav a[data-tab]");
  const visibleTabs = () => tabBtns.filter((b) => !b.hidden);

  function selectTab(name, { focus = false } = {}) {
    if (!visibleTabs().some((b) => b.dataset.tab === name)) name = (visibleTabs()[0] || tabBtns[0]).dataset.tab;
    tabBtns.forEach((b) => {
      const on = b.dataset.tab === name;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
      if (on && focus) b.focus();
    });
    const firstLink = sideLinks.find((a) => a.dataset.tab === name && !a.dataset.target);
    sideLinks.forEach((a) => a.classList.toggle("is-active", a === firstLink));
    history.replaceState(null, "", "#" + name);
    hideTip();
  }

  tabBtns.forEach((b) => {
    b.addEventListener("click", () => selectTab(b.dataset.tab));
    b.addEventListener("keydown", (e) => {
      const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!n) return;
      const vis = visibleTabs(), i = vis.indexOf(b);
      selectTab(vis[(i + n + vis.length) % vis.length].dataset.tab, { focus: true });
    });
  });
  document.addEventListener("click", (e) => {
    const g = e.target.closest("[data-goto]");
    if (g) selectTab(g.dataset.goto);
  });

  const app = $("#app"), sbBtn = $("#sidebar-toggle"), scrim = $("#scrim");
  const small = window.matchMedia("(max-width: 960px)");
  function syncSidebar() {
    const open = small.matches ? app.classList.contains("is-open") : !app.classList.contains("is-collapsed");
    sbBtn.setAttribute("aria-expanded", String(open));
    sbBtn.setAttribute("aria-label", open ? (small.matches ? "Close menu" : "Collapse sidebar") : (small.matches ? "Open menu" : "Expand sidebar"));
    scrim.hidden = !(small.matches && open);
  }
  function closeDrawer() { app.classList.remove("is-open"); syncSidebar(); }
  if (localStorage.getItem("ht4u-sidebar") === "collapsed") app.classList.add("is-collapsed");
  sbBtn.addEventListener("click", () => {
    if (small.matches) app.classList.toggle("is-open");
    else localStorage.setItem("ht4u-sidebar", app.classList.toggle("is-collapsed") ? "collapsed" : "open");
    syncSidebar();
  });
  scrim.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && app.classList.contains("is-open")) { closeDrawer(); sbBtn.focus(); } });
  small.addEventListener("change", () => { app.classList.remove("is-open"); syncSidebar(); });
  sideLinks.forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    selectTab(a.dataset.tab);
    const target = a.dataset.target && document.getElementById(a.dataset.target);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    else window.scrollTo({ top: 0, behavior: "smooth" });
    if (small.matches) closeDrawer();
  }));

  $("#year").textContent = new Date().getFullYear();

  // ---------------------------------------------------------------------------
  // Start: already signed in?
  // ---------------------------------------------------------------------------
  fetch("/api/session", { credentials: "same-origin" })
    .then(async (r) => {
      const data = await r.json().catch(() => ({}));
      if (r.ok) return showApp(data.role);
      showLogin(r.status === 401 ? "" : data.error || "The dashboard's server isn't responding.");
    })
    .catch(() => showLogin("Can't reach the dashboard's server. Open this page from the deployed site or the local preview, not as a file."));
})();
