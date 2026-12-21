// HT4U Analytics — demo dashboard
// Everything here runs on generated sample data. To wire it to real data, replace
// `buildSampleData()` with a fetch from your API returning the same shapes:
//   agents:       [{ name, office, goal }]
//   transactions: [{ date: Date, agent, office, address, price, side, source, status, stage? }]
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Config
  // ---------------------------------------------------------------------------
  const TODAY = new Date(2026, 11, 21); // fixed so the demo always looks the same
  const YEAR = TODAY.getFullYear();
  const COMMISSION_RATE = 0.0275; // GCI per side
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  // Seasonality: share of the year's closings expected in each month (sums to 1)
  const SEASON = [0.055, 0.06, 0.08, 0.09, 0.1, 0.11, 0.105, 0.1, 0.085, 0.075, 0.07, 0.07];
  const SOURCES = [
    ["Sphere & referral", 0.3], ["Past client", 0.2], ["Online leads", 0.18],
    ["Open house", 0.1], ["Sign & ad calls", 0.08], ["Social media", 0.14],
  ];
  const OFFICE_MEDIAN = { Downtown: 520000, Northside: 410000, Lakeshore: 640000 };

  // ---------------------------------------------------------------------------
  // Sample data (seeded, deterministic)
  // ---------------------------------------------------------------------------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildSampleData() {
    const rnd = mulberry32(20261221);
    const pick = (weighted) => {
      let r = rnd(), acc = 0;
      for (const [v, w] of weighted) { acc += w; if (r <= acc) return v; }
      return weighted[weighted.length - 1][0];
    };
    const pickMonth = () => pick(SEASON.map((w, i) => [i, w]));
    const streets = ["Maple", "Oak", "Cedar", "Lakeview", "Harbor", "Willow", "Summit", "Birch", "Elm", "Ridge", "Park", "Meadow"];
    const kinds = ["St", "Ave", "Ln", "Dr", "Ct", "Way"];
    const address = () => `${100 + Math.floor(rnd() * 9800)} ${streets[Math.floor(rnd() * streets.length)]} ${kinds[Math.floor(rnd() * kinds.length)]}`;
    const priceFor = (office) => Math.round((OFFICE_MEDIAN[office] * (0.6 + rnd() * 0.9)) / 1000) * 1000;

    const agents = [
      ["Avery Morgan", "Downtown", 420000, 1.05], ["Jordan Patel", "Downtown", 360000, 0.98],
      ["Riley Diaz", "Northside", 300000, 0.9], ["Casey Brooks", "Northside", 260000, 0.72],
      ["Taylor Nguyen", "Lakeshore", 380000, 1.02], ["Morgan Lee", "Lakeshore", 320000, 0.88],
      ["Quinn Rivera", "Downtown", 240000, 0.95], ["Jamie Fox", "Northside", 220000, 1.08],
      ["Drew Kim", "Lakeshore", 280000, 0.8], ["Skyler Grant", "Downtown", 200000, 0.66],
      ["Parker Hale", "Northside", 180000, 0.93], ["Rowan Ellis", "Lakeshore", 210000, 1.0],
    ].map(([name, office, goal, factor]) => ({ name, office, goal, factor }));

    const transactions = [];
    for (const a of agents) {
      const avgGci = OFFICE_MEDIAN[a.office] * 1.05 * COMMISSION_RATE;
      for (const [year, growth] of [[YEAR - 1, 0.88], [YEAR, 1]]) {
        const n = Math.round((a.goal / avgGci) * a.factor * growth);
        for (let i = 0; i < n; i++) {
          const m = pickMonth();
          const day = 1 + Math.floor(rnd() * new Date(year, m + 1, 0).getDate());
          const date = new Date(year, m, day);
          if (date > TODAY) continue; // not closed yet
          transactions.push({
            date, agent: a.name, office: a.office, address: address(),
            price: priceFor(a.office), side: rnd() < 0.55 ? "Buyer" : "Listing",
            source: pick(SOURCES), status: "Closed",
          });
        }
      }
      // Open pipeline
      const openCount = { "Active listing": 1 + Math.floor(rnd() * 4), "Under contract": 1 + Math.floor(rnd() * 3), "Clear to close": Math.floor(rnd() * 3) };
      for (const [stage, count] of Object.entries(openCount)) {
        for (let i = 0; i < count; i++) {
          transactions.push({
            date: new Date(YEAR + 1, Math.floor(rnd() * 2), 1 + Math.floor(rnd() * 28)),
            agent: a.name, office: a.office, address: address(), price: priceFor(a.office),
            side: stage === "Active listing" ? "Listing" : rnd() < 0.55 ? "Buyer" : "Listing",
            source: pick(SOURCES), status: "Open", stage,
          });
        }
      }
    }
    return { agents, transactions };
  }

  const DATA = buildSampleData();

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  const gciOf = (t) => t.price * COMMISSION_RATE;
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const fmtMoney = (v) =>
    v >= 1e6 ? "$" + (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? "$" + Math.round(v / 1e3) + "K" : "$" + Math.round(v);
  const fmtFull = (v) => "$" + Math.round(v).toLocaleString("en-US");
  const fmtDate = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  function periodRange(period) {
    const end = TODAY;
    let start;
    if (period === "ytd") start = new Date(YEAR, 0, 1);
    else if (period === "qtd") start = new Date(YEAR, Math.floor(TODAY.getMonth() / 3) * 3, 1);
    else start = startOfDay(new Date(TODAY.getTime() - (period === "l90" ? 89 : 29) * 864e5));
    return { start, end };
  }
  const shiftYear = ({ start, end }, n) => ({
    start: new Date(start.getFullYear() + n, start.getMonth(), start.getDate()),
    end: new Date(end.getFullYear() + n, end.getMonth(), end.getDate()),
  });
  const inRange = (d, r) => d >= r.start && d <= r.end;

  // Portion of an annual goal that falls within a date range, following seasonality
  function goalForRange(annual, r) {
    let total = 0;
    for (let d = new Date(r.start); d <= r.end; d.setDate(d.getDate() + 1)) {
      total += (annual * SEASON[d.getMonth()]) / new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    }
    return total;
  }

  function paceStatus(pct) {
    if (pct >= 1) return { cls: "good", icon: "●", label: "On pace" };
    if (pct >= 0.85) return { cls: "warn", icon: "▲", label: "Watch" };
    return { cls: "bad", icon: "■", label: "Behind" };
  }

  // ---------------------------------------------------------------------------
  // State & filtering
  // ---------------------------------------------------------------------------
  const state = { period: "ytd", office: "all", sortKey: "gci", sortDir: "desc" };
  const periodLabels = { ytd: "Year to date", qtd: "Quarter to date", l90: "Last 90 days", l30: "Last 30 days" };

  function view() {
    const officeOk = (x) => state.office === "all" || x.office === state.office;
    const range = periodRange(state.period);
    const prior = shiftYear(range, -1);
    const agents = DATA.agents.filter(officeOk);
    const tx = DATA.transactions.filter(officeOk);
    const closed = tx.filter((t) => t.status === "Closed");
    return {
      range, prior, agents,
      current: closed.filter((t) => inRange(t.date, range)),
      previous: closed.filter((t) => inRange(t.date, prior)),
      thisYear: closed.filter((t) => t.date.getFullYear() === YEAR),
      open: tx.filter((t) => t.status === "Open"),
    };
  }

  // ---------------------------------------------------------------------------
  // KPI tiles
  // ---------------------------------------------------------------------------
  function renderKpis(v) {
    const gci = sum(v.current, gciOf), gciPrev = sum(v.previous, gciOf);
    const vol = sum(v.current, (t) => t.price), volPrev = sum(v.previous, (t) => t.price);
    const units = v.current.length, unitsPrev = v.previous.length;
    const avg = units ? vol / units : 0, avgPrev = unitsPrev ? volPrev / unitsPrev : 0;
    const goal = sum(v.agents, (a) => goalForRange(a.goal, v.range));
    const pace = goal ? gci / goal : 0;
    const st = paceStatus(pace);

    const delta = (cur, prev) => {
      if (!prev) return "";
      const d = (cur - prev) / prev;
      const up = d >= 0;
      return `<div class="kpi__delta kpi__delta--${up ? "up" : "down"}">${up ? "▲" : "▼"} ${Math.abs(d * 100).toFixed(1)}% <span>vs. last year</span></div>`;
    };
    const tiles = [
      ["GCI", fmtMoney(gci), delta(gci, gciPrev)],
      ["Closed units", units.toLocaleString(), delta(units, unitsPrev)],
      ["Sales volume", fmtMoney(vol), delta(vol, volPrev)],
      ["Avg. sale price", fmtMoney(avg), delta(avg, avgPrev)],
      ["Goal pace", Math.round(pace * 100) + "%",
        `<div class="kpi__delta status status--${st.cls}">${st.icon} ${st.label} <span>· goal ${fmtMoney(goal)}</span></div>`],
    ];
    document.getElementById("kpis").innerHTML = tiles
      .map(([l, val, d]) => `<div class="kpi"><div class="kpi__label">${l}</div><div class="kpi__value">${val}</div>${d}</div>`)
      .join("");
  }

  // ---------------------------------------------------------------------------
  // Chart helpers
  // ---------------------------------------------------------------------------
  const NS = "http://www.w3.org/2000/svg";
  function el(tag, attrs = {}, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function niceMax(v) {
    if (v <= 0) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const m of [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
    return 10 * p;
  }
  // Bar path with 4px rounded data-end, square at the baseline
  function barPathV(x, y, w, h, r = 4) {
    r = Math.min(r, h, w / 2);
    return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
  }
  function barPathH(x, y, w, h, r = 4) {
    r = Math.min(r, w, h / 2);
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }
  function makeTooltip(container) {
    let tip = container.querySelector(".tooltip");
    if (!tip) { tip = document.createElement("div"); tip.className = "tooltip"; tip.setAttribute("role", "presentation"); container.appendChild(tip); }
    return {
      show(html, svg, x, y, vbW) {
        const scale = svg.getBoundingClientRect().width / vbW;
        tip.innerHTML = html;
        tip.style.left = x * scale + "px";
        tip.style.top = y * scale + "px";
        tip.classList.add("is-on");
      },
      hide() { tip.classList.remove("is-on"); },
    };
  }

  // ---------------------------------------------------------------------------
  // Monthly GCI vs goal (bars + dashed goal line, single $ axis)
  // ---------------------------------------------------------------------------
  function renderGciChart(v) {
    const box = document.getElementById("chart-gci");
    box.querySelector("svg")?.remove();
    const W = 640, H = 260, m = { t: 12, r: 8, b: 26, l: 48 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;

    const actual = MONTHS.map((_, i) => sum(v.thisYear.filter((t) => t.date.getMonth() === i), gciOf));
    const teamGoal = sum(v.agents, (a) => a.goal);
    const goal = SEASON.map((s) => teamGoal * s);
    const max = niceMax(Math.max(...actual, ...goal));
    const y = (val) => m.t + ih - (val / max) * ih;
    const band = iw / 12, bw = Math.min(28, band * 0.56);

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Monthly GCI versus goal for ${YEAR}` });
    box.prepend(svg);

    // grid + y ticks
    for (let i = 0; i <= 4; i++) {
      const val = (max / 4) * i, yy = y(val);
      if (i > 0) el("line", { class: "gridline", x1: m.l, x2: W - m.r, y1: yy, y2: yy }, svg);
      el("text", { class: "tick", x: m.l - 8, y: yy + 4, "text-anchor": "end" }, svg).textContent = fmtMoney(val);
    }

    // which months fall in the selected period
    const r = v.range;
    const monthInPeriod = (i) => new Date(YEAR, i + 1, 0) >= r.start && new Date(YEAR, i, 1) <= r.end;

    const bands = el("g", {}, svg);
    const bars = el("g", {}, svg);
    MONTHS.forEach((label, i) => {
      const cx = m.l + band * i + band / 2;
      el("rect", { class: "hover-band", x: cx - band / 2, y: m.t, width: band, height: ih, "data-i": i }, bands);
      const h = Math.max(0, m.t + ih - y(actual[i]));
      if (h > 0) el("path", { d: barPathV(cx - bw / 2, y(actual[i]), bw, h), fill: "var(--series-1)", class: monthInPeriod(i) ? "" : "is-dim" }, bars);
      el("text", { x: cx, y: H - 8, "text-anchor": "middle" }, svg).textContent = label;
    });
    el("line", { class: "baseline", x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }, svg);

    // goal line
    const pts = goal.map((g, i) => `${m.l + band * i + band / 2},${y(g)}`).join(" ");
    el("polyline", { points: pts, fill: "none", stroke: "var(--series-2)", "stroke-width": 2, "stroke-dasharray": "6 4", "stroke-linejoin": "round" }, svg);

    // hover layer: one hit target per month column, larger than the bar
    const tip = makeTooltip(box);
    MONTHS.forEach((label, i) => {
      const cx = m.l + band * i + band / 2;
      const hit = el("rect", { class: "hit", x: cx - band / 2, y: m.t, width: band, height: ih }, svg);
      const bandEl = bands.children[i];
      hit.addEventListener("mouseenter", () => {
        bandEl.classList.add("is-on");
        const pct = goal[i] ? Math.round((actual[i] / goal[i]) * 100) : 0;
        tip.show(
          `<strong>${label} ${YEAR}</strong><i style="background:var(--series-1)"></i>GCI ${fmtFull(actual[i])}<br>` +
          `<i style="background:var(--series-2)"></i>Goal ${fmtFull(goal[i])}<br>${pct}% of goal`,
          svg, cx, Math.min(y(actual[i]), y(goal[i])), W);
      });
      hit.addEventListener("mouseleave", () => { bandEl.classList.remove("is-on"); tip.hide(); });
    });

    document.getElementById("gci-sub").textContent =
      `Closed GCI by month, ${YEAR}. Months outside "${periodLabels[state.period]}" are faded.`;
    document.getElementById("table-gci").innerHTML =
      `<table class="data-table"><thead><tr><th>Month</th><th class="num">GCI</th><th class="num">Goal</th><th class="num">% of goal</th></tr></thead><tbody>` +
      MONTHS.map((mo, i) => `<tr><td>${mo}</td><td class="num">${fmtFull(actual[i])}</td><td class="num">${fmtFull(goal[i])}</td><td class="num">${goal[i] ? Math.round((actual[i] / goal[i]) * 100) : 0}%</td></tr>`).join("") +
      `</tbody></table>`;
  }

  // ---------------------------------------------------------------------------
  // Closings by lead source (horizontal bars, single series)
  // ---------------------------------------------------------------------------
  function renderSourceChart(v) {
    const box = document.getElementById("chart-src");
    box.querySelector("svg")?.remove();
    const rows = SOURCES.map(([name]) => {
      const list = v.current.filter((t) => t.source === name);
      return { name, count: list.length, gci: sum(list, gciOf) };
    }).sort((a, b) => b.count - a.count);
    const total = sum(rows, (r) => r.count) || 1;

    const W = 340, rowH = 38, m = { t: 4, l: 0, r: 44 }, H = m.t + rows.length * rowH;
    const max = Math.max(1, ...rows.map((r) => r.count));
    const iw = W - m.l - m.r;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Closings by lead source" });
    box.prepend(svg);
    const tip = makeTooltip(box);

    rows.forEach((r, i) => {
      const y0 = m.t + i * rowH;
      el("text", { x: m.l, y: y0 + 11 }, svg).textContent = r.name;
      const w = (r.count / max) * iw;
      el("rect", { x: m.l, y: y0 + 17, width: iw, height: 12, rx: 4, fill: "var(--surface-2)" }, svg);
      if (w > 0) el("path", { d: barPathH(m.l, y0 + 17, w, 12), fill: "var(--series-1)" }, svg);
      const val = el("text", { x: W, y: y0 + 27, "text-anchor": "end", class: "tick" }, svg);
      val.textContent = r.count;
      val.style.fill = "var(--ink)";
      const hit = el("rect", { class: "hit", x: 0, y: y0, width: W, height: rowH }, svg);
      hit.addEventListener("mouseenter", () =>
        tip.show(`<strong>${esc(r.name)}</strong>${r.count} closings · ${Math.round((r.count / total) * 100)}% of total<br>GCI ${fmtFull(r.gci)}`, svg, m.l + Math.max(w, 40) / 2, y0 + 14, W));
      hit.addEventListener("mouseleave", tip.hide);
    });

    document.getElementById("table-src").innerHTML =
      `<table class="data-table"><thead><tr><th>Source</th><th class="num">Closings</th><th class="num">Share</th><th class="num">GCI</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${r.count}</td><td class="num">${Math.round((r.count / total) * 100)}%</td><td class="num">${fmtFull(r.gci)}</td></tr>`).join("") +
      `</tbody></table>`;
  }

  // ---------------------------------------------------------------------------
  // Leaderboard (sortable)
  // ---------------------------------------------------------------------------
  function renderLeaderboard(v) {
    const rows = v.agents.map((a) => {
      const mine = v.current.filter((t) => t.agent === a.name);
      const gci = sum(mine, gciOf);
      const goal = goalForRange(a.goal, v.range);
      return { name: a.name, office: a.office, units: mine.length, volume: sum(mine, (t) => t.price), gci, pace: goal ? gci / goal : 0 };
    });
    const { sortKey: k, sortDir: dir } = state;
    rows.sort((a, b) => {
      const c = typeof a[k] === "string" ? a[k].localeCompare(b[k]) : a[k] - b[k];
      return dir === "asc" ? c : -c;
    });

    document.querySelector("#leaderboard tbody").innerHTML = rows.map((r) => {
      const st = paceStatus(r.pace);
      const pct = Math.round(r.pace * 100);
      return `<tr>
        <td>${esc(r.name)}</td><td>${esc(r.office)}</td>
        <td class="num">${r.units}</td><td class="num">${fmtMoney(r.volume)}</td><td class="num">${fmtFull(r.gci)}</td>
        <td><div class="progress"><div class="progress__track"><div class="progress__fill" style="width:${Math.min(pct, 100)}%"></div></div>
          <span class="status status--${st.cls}" title="${st.label}">${st.icon} ${pct}%</span></div></td>
      </tr>`;
    }).join("");

    document.querySelectorAll("#leaderboard th").forEach((th) => {
      if (th.dataset.key === k) th.setAttribute("aria-sort", dir === "asc" ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });
  }

  document.querySelectorAll("#leaderboard th button").forEach((btn) =>
    btn.addEventListener("click", () => {
      const key = btn.parentElement.dataset.key;
      if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      else { state.sortKey = key; state.sortDir = key === "name" || key === "office" ? "asc" : "desc"; }
      renderLeaderboard(view());
    })
  );

  // ---------------------------------------------------------------------------
  // Pipeline
  // ---------------------------------------------------------------------------
  function renderPipeline(v) {
    const stages = ["Active listing", "Under contract", "Clear to close"];
    const rows = stages.map((s) => {
      const list = v.open.filter((t) => t.stage === s);
      return [s, list.length, sum(list, (t) => t.price), sum(list, gciOf)];
    });
    const tot = rows.reduce((a, r) => [a[0], a[1] + r[1], a[2] + r[2], a[3] + r[3]], ["Total pipeline", 0, 0, 0]);
    const tr = (r, bold) => {
      const b = (x) => (bold ? `<strong>${x}</strong>` : x);
      return `<tr><td>${b(r[0])}</td><td class="num">${b(r[1])}</td><td class="num">${b(fmtMoney(r[2]))}</td><td class="num">${b(fmtFull(r[3]))}</td></tr>`;
    };
    document.querySelector("#pipeline tbody").innerHTML = rows.map((r) => tr(r)).join("") + tr(tot, true);
  }

  // ---------------------------------------------------------------------------
  // Transactions + CSV export
  // ---------------------------------------------------------------------------
  function renderTransactions(v) {
    const latest = [...v.current].sort((a, b) => b.date - a.date).slice(0, 10);
    document.querySelector("#transactions tbody").innerHTML = latest.length
      ? latest.map((t) => `<tr>
          <td>${fmtDate(t.date)}</td><td>${esc(t.address)}</td><td>${esc(t.agent)}</td>
          <td><span class="pill">${t.side}</span></td><td>${esc(t.source)}</td><td>${esc(t.office)}</td>
          <td class="num">${fmtFull(t.price)}</td><td class="num">${fmtFull(gciOf(t))}</td></tr>`).join("")
      : `<tr><td colspan="8">No closed transactions in this period.</td></tr>`;
  }

  document.getElementById("export-csv").addEventListener("click", () => {
    const v = view();
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [["Date", "Property", "Agent", "Office", "Side", "Source", "Price", "GCI"].join(",")].concat(
      [...v.current].sort((a, b) => b.date - a.date).map((t) =>
        [t.date.toISOString().slice(0, 10), q(t.address), q(t.agent), t.office, t.side, q(t.source), t.price, gciOf(t).toFixed(2)].join(","))
    );
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `transactions-${state.office}-${state.period}.csv` });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  });

  // ---------------------------------------------------------------------------
  // Wire up
  // ---------------------------------------------------------------------------
  function render() {
    const v = view();
    document.getElementById("dash-subtitle").textContent =
      `${state.office === "all" ? "All offices" : state.office + " office"} · ${periodLabels[state.period]} · as of ${fmtDate(TODAY)}`;
    renderKpis(v);
    renderGciChart(v);
    renderSourceChart(v);
    renderLeaderboard(v);
    renderPipeline(v);
    renderTransactions(v);
  }

  document.getElementById("f-period").addEventListener("change", (e) => { state.period = e.target.value; render(); });
  document.getElementById("f-office").addEventListener("change", (e) => { state.office = e.target.value; render(); });

  render();
})();
