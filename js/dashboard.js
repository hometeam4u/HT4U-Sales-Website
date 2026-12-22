// HomeTeam4u — demo dashboard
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
  const LIST_TO_CLOSE_DAYS = 60; // typical days from taking a listing to closing it (Goal/Gap countdown)
  const gciOf = (t) => t.price * COMMISSION_RATE;
  const sum = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
  const fmtMoney = (v) =>
    v >= 1e6 ? "$" + (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? "$" + Math.round(v / 1e3) + "K" : "$" + Math.round(v);
  const fmtBig = (v) =>
    v >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? "$" + (v / 1e3).toFixed(1) + "K" : "$" + Math.round(v);
  const fmtFull = (v) => "$" + Math.round(v).toLocaleString("en-US");
  const fmtDate = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5);
  const $ = (sel) => document.querySelector(sel);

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
  // Unit goal derived from the GCI goal and the office's typical commission per deal
  const unitGoalFor = (a, r) => goalForRange(a.goal, r) / (OFFICE_MEDIAN[a.office] * 1.05 * COMMISSION_RATE);

  function paceStatus(pct) {
    if (pct >= 1) return { cls: "good", icon: "●", label: "On pace" };
    if (pct >= 0.85) return { cls: "warn", icon: "▲", label: "Watch" };
    return { cls: "bad", icon: "■", label: "Behind" };
  }

  // ---------------------------------------------------------------------------
  // State & filtering
  // ---------------------------------------------------------------------------
  const TABS = ["ceo", "sales", "lead", "financial"];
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
  // KPI cards
  // ---------------------------------------------------------------------------
  function delta(cur, prev) {
    if (!prev) return "";
    const d = (cur - prev) / prev;
    return `<span class="muted">${d >= 0 ? "▲" : "▼"} ${Math.abs(d * 100).toFixed(1)}% vs. last year</span>`;
  }

  function kpiCard({ title, icon, value, goal, actual, goalFmt, foot = "" }) {
    const eyebrow = `${YEAR} · ${periodLabels[state.period]}`;
    let body = foot ? `<div class="kpi__foot">${foot}</div>` : "";
    if (goal != null) {
      const pct = goal ? actual / goal : 0;
      const st = paceStatus(pct);
      const w = Math.min(100, pct * 100);
      body = `<div class="kpi__goal"><span>Goal progress</span><b>${goalFmt}</b></div>
        <div class="kpi__bar" role="progressbar" aria-label="${esc(title)}: ${Math.round(pct * 100)}% of goal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(w)}"><span style="width:${w}%"></span></div>
        <div class="kpi__foot"><span class="status status--${st.cls}">${st.icon} ${Math.round(pct * 100)}% of goal</span>${foot}</div>`;
    }
    return `<section class="card kpi">
      <div class="kpi__top">
        <div><div class="kpi__eyebrow">${eyebrow}</div><h2 class="kpi__title">${esc(title)}</h2></div>
        <svg class="card__icon" aria-hidden="true"><use href="#i-${icon}"/></svg>
      </div>
      <div class="kpi__value">${value}</div>${body}
    </section>`;
  }

  function periodTotals(v) {
    const gci = sum(v.current, gciOf), gciPrev = sum(v.previous, gciOf);
    const vol = sum(v.current, (t) => t.price), volPrev = sum(v.previous, (t) => t.price);
    const units = v.current.length, unitsPrev = v.previous.length;
    const gciGoal = sum(v.agents, (a) => goalForRange(a.goal, v.range));
    return { gci, gciPrev, vol, volPrev, units, unitsPrev, gciGoal };
  }

  function renderCeoKpis(v, k) {
    const unitGoal = sum(v.agents, (a) => unitGoalFor(a, v.range));
    const volGoal = k.gciGoal / COMMISSION_RATE;
    $("#kpis-ceo").innerHTML = [
      kpiCard({ title: "Closed Units", icon: "home", value: k.units.toLocaleString(), actual: k.units, goal: unitGoal, goalFmt: Math.round(unitGoal).toLocaleString(), foot: delta(k.units, k.unitsPrev) }),
      kpiCard({ title: "Closed Volume", icon: "chart", value: fmtBig(k.vol), actual: k.vol, goal: volGoal, goalFmt: fmtBig(volGoal), foot: delta(k.vol, k.volPrev) }),
      kpiCard({ title: "Closed GCI", icon: "dollar-circle", value: fmtBig(k.gci), actual: k.gci, goal: k.gciGoal, goalFmt: fmtBig(k.gciGoal), foot: delta(k.gci, k.gciPrev) }),
    ].join("");
  }

  function agentRows(v) {
    return v.agents.map((a) => {
      const mine = v.current.filter((t) => t.agent === a.name);
      const gci = sum(mine, gciOf);
      const goal = goalForRange(a.goal, v.range);
      return { name: a.name, office: a.office, units: mine.length, volume: sum(mine, (t) => t.price), gci, pace: goal ? gci / goal : 0 };
    });
  }

  function renderSalesKpis(v, k) {
    const avg = k.units ? k.vol / k.units : 0;
    const avgPrev = k.unitsPrev ? k.volPrev / k.unitsPrev : 0;
    const buyer = v.current.filter((t) => t.side === "Buyer").length;
    const rows = agentRows(v);
    const onPace = rows.filter((r) => r.pace >= 1).length;
    const st = paceStatus(rows.length ? onPace / rows.length / 0.75 : 0); // 75%+ of agents on pace counts as healthy
    $("#kpis-sales").innerHTML = [
      kpiCard({ title: "Avg. Sale Price", icon: "home", value: fmtBig(avg), foot: delta(avg, avgPrev) }),
      kpiCard({ title: "Buyer / Listing Sides", icon: "users", value: `${buyer} / ${k.units - buyer}`,
        foot: `<span class="muted">${k.units ? Math.round((buyer / k.units) * 100) : 0}% buyer side</span>` }),
      kpiCard({ title: "Agents On Pace", icon: "target", value: `${onPace} of ${rows.length}`,
        foot: `<span class="status status--${st.cls}">${st.icon} ${rows.length - onPace} behind goal pace</span>` }),
    ].join("");
  }

  function sourceRows(v) {
    return SOURCES.map(([name]) => {
      const list = v.current.filter((t) => t.source === name);
      return { name, count: list.length, gci: sum(list, gciOf) };
    }).sort((a, b) => b.count - a.count);
  }

  function renderLeadKpis(v, k) {
    const rows = sourceRows(v);
    const top = rows[0];
    const share = k.units ? top.count / k.units : 0;
    const repeat = v.current.filter((t) => t.source === "Sphere & referral" || t.source === "Past client").length;
    $("#kpis-lead").innerHTML = [
      kpiCard({ title: "Top Lead Source", icon: "megaphone", value: Math.round(share * 100) + "%",
        foot: `<span class="muted">of closings from ${esc(top.name)}</span>` }),
      kpiCard({ title: "Sphere & Past Clients", icon: "users", value: (k.units ? Math.round((repeat / k.units) * 100) : 0) + "%",
        foot: `<span class="muted">${repeat} closings from relationships</span>` }),
      kpiCard({ title: "Avg. GCI per Closing", icon: "dollar-circle", value: fmtBig(k.units ? k.gci / k.units : 0),
        foot: delta(k.units ? k.gci / k.units : 0, k.unitsPrev ? k.gciPrev / k.unitsPrev : 0) }),
    ].join("");
  }

  function renderFinKpis(v, k) {
    const pipeGci = sum(v.open, gciOf);
    const late = v.open.filter((t) => t.stage !== "Active listing");
    $("#kpis-fin").innerHTML = [
      kpiCard({ title: "Closed GCI", icon: "dollar-circle", value: fmtBig(k.gci), actual: k.gci, goal: k.gciGoal, goalFmt: fmtBig(k.gciGoal), foot: delta(k.gci, k.gciPrev) }),
      kpiCard({ title: "Projected Pipeline GCI", icon: "pipeline", value: fmtBig(pipeGci),
        foot: `<span class="muted">${v.open.length} open deals</span>` }),
      kpiCard({ title: "Under Contract GCI", icon: "banknote", value: fmtBig(sum(late, gciOf)),
        foot: `<span class="muted">${late.length} deals past contract</span>` }),
    ].join("");
  }

  // ---------------------------------------------------------------------------
  // Goal / Gap countdown (independent of the period filter)
  // ---------------------------------------------------------------------------
  function renderCountdown(v) {
    const q = Math.floor(TODAY.getMonth() / 3);
    const daysClose = daysBetween(TODAY, new Date(YEAR, q * 3 + 3, 0));
    const nq = (q + 1) % 4, ny = q === 3 ? YEAR + 1 : YEAR;
    const listBy = new Date(new Date(ny, nq * 3 + 3, 0).getTime() - LIST_TO_CLOSE_DAYS * 864e5);
    const daysList = Math.max(0, daysBetween(TODAY, listBy));
    const days = (n) => `${n}<small>${n === 1 ? "Day" : "Days"}</small>`;

    const teamGoal = sum(v.agents, (a) => a.goal);
    const ytd = sum(v.thisYear, gciOf);
    const gap = teamGoal - ytd;
    const daysLeft = Math.max(1, daysBetween(TODAY, new Date(YEAR, 11, 31)));
    const pct = teamGoal ? ytd / teamGoal : 0;
    const note = gap > 0
      ? `<p class="gap__note status status--bad">■ Gap: ${fmtFull(gap)} · ${fmtMoney(gap / daysLeft)} per day</p>`
      : `<p class="gap__note status status--good">● Goal reached: ${fmtFull(-gap)} over</p>`;

    $("#countdown").innerHTML = `
      <div class="countdown"><div class="countdown__num countdown__num--fill">${days(daysList)}</div>
        <p class="countdown__text">Left to take listings<br>for your Q${nq + 1}${ny !== YEAR ? " " + ny : ""} goal</p></div>
      <div class="countdown"><div class="countdown__num">${days(daysClose)}</div>
        <p class="countdown__text">Left to close<br>for your Q${q + 1} goal</p></div>
      <div class="gap">
        <div class="gap__row"><span>${YEAR} GCI goal</span><b>${fmtFull(teamGoal)}</b></div>
        <div class="gap__row"><span>Closed so far</span><b>${fmtFull(ytd)}</b></div>
        <div class="kpi__bar" role="progressbar" aria-label="${Math.round(pct * 100)}% of annual GCI goal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(pct * 100))}"><span style="width:${Math.min(100, pct * 100)}%"></span></div>
        ${note}
      </div>`;
  }

  // ---------------------------------------------------------------------------
  // Pipeline (snapshot on CEO tab, full table on Financial tab)
  // ---------------------------------------------------------------------------
  const STAGES = ["Active listing", "Under contract", "Clear to close"];
  function pipelineRows(v) {
    return STAGES.map((s) => {
      const list = v.open.filter((t) => t.stage === s);
      return { stage: s, deals: list.length, volume: sum(list, (t) => t.price), gci: sum(list, gciOf) };
    });
  }

  function renderPipeline(v) {
    const rows = pipelineRows(v);
    const max = Math.max(1, ...rows.map((r) => r.gci));
    const tot = rows.reduce((a, r) => ({ ...a, deals: a.deals + r.deals, volume: a.volume + r.volume, gci: a.gci + r.gci }), { stage: "Total pipeline", deals: 0, volume: 0, gci: 0 });

    $("#pipe-snap").innerHTML = `<div class="snap">` + rows.map((r) => `
      <div class="snap__row">
        <span class="snap__label">${r.stage}</span>
        <span class="snap__val">${r.deals} deals · <b>${fmtMoney(r.gci)}</b></span>
        <div class="snap__bar" aria-hidden="true"><span style="width:${(r.gci / max) * 100}%"></span></div>
      </div>`).join("") +
      `<div class="snap__total"><span>Projected GCI</span><b>${fmtFull(tot.gci)}</b></div></div>`;

    const tr = (r, bold) => {
      const b = (x) => (bold ? `<strong>${x}</strong>` : x);
      return `<tr><td>${b(r.stage)}</td><td class="num">${b(r.deals)}</td><td class="num">${b(fmtMoney(r.volume))}</td><td class="num">${b(fmtFull(r.gci))}</td></tr>`;
    };
    $("#pipeline tbody").innerHTML = rows.map((r) => tr(r)).join("") + tr(tot, true);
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
  // Gross Commission Income: actual vs goal by month (line chart)
  // ---------------------------------------------------------------------------
  function renderGciChart(v) {
    const box = $("#chart-gci");
    box.querySelector("svg")?.remove();
    const W = 760, H = 320, m = { t: 16, r: 18, b: 30, l: 64 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;

    const lastMonth = TODAY.getMonth(); // no actuals plotted after the current month
    const actual = MONTHS.map((_, i) => sum(v.thisYear.filter((t) => t.date.getMonth() === i), gciOf));
    const teamGoal = sum(v.agents, (a) => a.goal);
    const goal = SEASON.map((s) => teamGoal * s);
    const max = niceMax(Math.max(...actual, ...goal));
    const step = iw / (MONTHS.length - 1);
    const x = (i) => m.l + step * i;
    const y = (val) => m.t + ih - (val / max) * ih;

    // Totals header
    const totalActual = sum(actual, (a) => a);
    $("#gci-totals").innerHTML =
      `<span><i style="background:var(--series-1)"></i>Actual GCI: <b style="color:var(--series-1)">${fmtFull(totalActual)}</b></span>` +
      `<span><i style="background:var(--series-2)"></i>Goal GCI: <b style="color:var(--series-2)">${fmtFull(teamGoal)}</b></span>`;

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Monthly GCI versus goal for ${YEAR}. Actual ${fmtFull(totalActual)}, goal ${fmtFull(teamGoal)}.` });
    box.prepend(svg);

    // Selected period: shaded band behind the months it covers
    const r = v.range;
    const inPeriod = MONTHS.map((_, i) => new Date(YEAR, i + 1, 0) >= r.start && new Date(YEAR, i, 1) <= r.end);
    const first = inPeriod.indexOf(true), last = inPeriod.lastIndexOf(true);
    if (first >= 0) {
      const x0 = Math.max(m.l, x(first) - step / 2), x1 = Math.min(W - m.r, x(last) + step / 2);
      el("rect", { x: x0, y: m.t, width: x1 - x0, height: ih, rx: 6, fill: "var(--brand-100)", opacity: 0.6 }, svg);
    }

    // Grid + y ticks
    for (let i = 0; i <= 4; i++) {
      const val = (max / 4) * i, yy = y(val);
      if (i > 0) el("line", { class: "gridline", x1: m.l, x2: W - m.r, y1: yy, y2: yy }, svg);
      el("text", { class: "tick", x: m.l - 10, y: yy + 4, "text-anchor": "end" }, svg).textContent = fmtMoney(val);
    }
    el("line", { class: "baseline", x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }, svg);
    MONTHS.forEach((label, i) => {
      el("text", { x: x(i), y: H - 8, "text-anchor": "middle" }, svg).textContent = label;
    });

    // Goal: dashed line
    el("polyline", {
      points: goal.map((g, i) => `${x(i)},${y(g)}`).join(" "),
      fill: "none", stroke: "var(--series-2)", "stroke-width": 2, "stroke-dasharray": "6 5", "stroke-linejoin": "round",
    }, svg);

    // Actual: soft area + solid line + dots
    const pts = actual.slice(0, lastMonth + 1).map((a, i) => [x(i), y(a)]);
    const defs = el("defs", {}, svg);
    const grad = el("linearGradient", { id: "gci-fill", x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
    el("stop", { offset: "0%", "stop-color": "var(--series-1)", "stop-opacity": 0.18 }, grad);
    el("stop", { offset: "100%", "stop-color": "var(--series-1)", "stop-opacity": 0 }, grad);
    el("path", { d: `M${pts[0][0]},${m.t + ih}` + pts.map((p) => `L${p[0]},${p[1]}`).join("") + `L${pts[pts.length - 1][0]},${m.t + ih}Z`, fill: "url(#gci-fill)" }, svg);
    el("polyline", { points: pts.map((p) => p.join(",")).join(" "), fill: "none", stroke: "var(--series-1)", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);

    const guide = el("line", { class: "guide", x1: 0, x2: 0, y1: m.t, y2: m.t + ih }, svg);
    const dots = pts.map((p) => el("circle", { class: "dot", cx: p[0], cy: p[1], r: 4, fill: "#fff", stroke: "var(--series-1)", "stroke-width": 2 }, svg));

    // Hover: one hit column per month
    const tip = makeTooltip(box);
    MONTHS.forEach((label, i) => {
      const hit = el("rect", { class: "hit", x: x(i) - step / 2, y: m.t, width: step, height: ih }, svg);
      hit.addEventListener("mouseenter", () => {
        guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.classList.add("is-on");
        dots[i]?.setAttribute("r", 6);
        const has = i <= lastMonth;
        const pct = goal[i] && has ? Math.round((actual[i] / goal[i]) * 100) + "% of goal" : "Not closed yet";
        tip.show(
          `<strong>${label} ${YEAR}</strong>` +
          (has ? `<i style="background:var(--series-1)"></i>Actual ${fmtFull(actual[i])}<br>` : "") +
          `<i style="background:var(--series-2)"></i>Goal ${fmtFull(goal[i])}<br>${pct}`,
          svg, x(i), Math.min(has ? y(actual[i]) : Infinity, y(goal[i])), W);
      });
      hit.addEventListener("mouseleave", () => { guide.classList.remove("is-on"); dots[i]?.setAttribute("r", 4); tip.hide(); });
    });

    $("#gci-sub").textContent = `Closed GCI by month, ${YEAR}. Shaded months fall in "${periodLabels[state.period]}".`;
    $("#month-sub").textContent = `Closed GCI and seasonal goal by month, ${YEAR}`;
    const table =
      `<table class="data-table"><thead><tr><th>Month</th><th class="num">GCI</th><th class="num">Goal</th><th class="num">% of goal</th></tr></thead><tbody>` +
      MONTHS.map((mo, i) => `<tr><td>${mo}</td><td class="num">${fmtFull(actual[i])}</td><td class="num">${fmtFull(goal[i])}</td><td class="num">${goal[i] ? Math.round((actual[i] / goal[i]) * 100) : 0}%</td></tr>`).join("") +
      `</tbody></table>`;
    $("#table-gci").innerHTML = table;
    $("#table-month").innerHTML = table;
  }

  // ---------------------------------------------------------------------------
  // Closings by lead source (horizontal bars, single series)
  // ---------------------------------------------------------------------------
  function renderSourceChart(v) {
    const box = $("#chart-src");
    box.querySelector("svg")?.remove();
    const rows = sourceRows(v);
    const total = sum(rows, (r) => r.count) || 1;

    const W = 520, rowH = 46, m = { t: 4, l: 0, r: 48 }, H = m.t + rows.length * rowH;
    const max = Math.max(1, ...rows.map((r) => r.count));
    const iw = W - m.l - m.r;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Closings by lead source" });
    box.prepend(svg);
    const tip = makeTooltip(box);

    rows.forEach((r, i) => {
      const y0 = m.t + i * rowH;
      const lbl = el("text", { x: m.l, y: y0 + 13 }, svg);
      lbl.textContent = r.name;
      lbl.style.fill = "var(--ink-2)"; lbl.style.fontSize = "12px";
      const w = (r.count / max) * iw;
      el("rect", { x: m.l, y: y0 + 20, width: iw, height: 14, rx: 7, fill: "var(--surface-2)" }, svg);
      if (w > 0) el("path", { d: barPathH(m.l, y0 + 20, w, 14, 7), fill: "var(--series-1)" }, svg);
      const val = el("text", { x: W, y: y0 + 32, "text-anchor": "end", class: "tick" }, svg);
      val.textContent = r.count;
      val.style.fill = "var(--ink)"; val.style.fontSize = "12px";
      const hit = el("rect", { class: "hit", x: 0, y: y0, width: W, height: rowH }, svg);
      hit.addEventListener("mouseenter", () =>
        tip.show(`<strong>${esc(r.name)}</strong>${r.count} closings · ${Math.round((r.count / total) * 100)}% of total<br>GCI ${fmtFull(r.gci)}`, svg, m.l + Math.max(w, 60) / 2, y0 + 16, W));
      hit.addEventListener("mouseleave", tip.hide);
    });

    $("#table-src").innerHTML =
      `<table class="data-table"><thead><tr><th>Source</th><th class="num">Closings</th><th class="num">Share</th><th class="num">GCI</th><th class="num">Avg. GCI</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${r.count}</td><td class="num">${Math.round((r.count / total) * 100)}%</td><td class="num">${fmtFull(r.gci)}</td><td class="num">${r.count ? fmtFull(r.gci / r.count) : "—"}</td></tr>`).join("") +
      `</tbody></table>`;
  }

  // ---------------------------------------------------------------------------
  // Leaderboard (sortable)
  // ---------------------------------------------------------------------------
  function renderLeaderboard(v) {
    const rows = agentRows(v);
    const { sortKey: k, sortDir: dir } = state;
    rows.sort((a, b) => {
      const c = typeof a[k] === "string" ? a[k].localeCompare(b[k]) : a[k] - b[k];
      return dir === "asc" ? c : -c;
    });

    $("#leaderboard tbody").innerHTML = rows.map((r) => {
      const st = paceStatus(r.pace);
      const pct = Math.round(r.pace * 100);
      return `<tr>
        <td><strong>${esc(r.name)}</strong></td><td>${esc(r.office)}</td>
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
  // Transactions + CSV export
  // ---------------------------------------------------------------------------
  function renderTransactions(v) {
    const latest = [...v.current].sort((a, b) => b.date - a.date).slice(0, 10);
    $("#transactions tbody").innerHTML = latest.length
      ? latest.map((t) => `<tr>
          <td>${fmtDate(t.date)}</td><td>${esc(t.address)}</td><td>${esc(t.agent)}</td>
          <td><span class="pill">${t.side}</span></td><td>${esc(t.source)}</td><td>${esc(t.office)}</td>
          <td class="num">${fmtFull(t.price)}</td><td class="num">${fmtFull(gciOf(t))}</td></tr>`).join("")
      : `<tr><td colspan="8">No closed transactions in this period.</td></tr>`;
  }

  $("#export-csv").addEventListener("click", () => {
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
  // Render
  // ---------------------------------------------------------------------------
  function render() {
    const v = view();
    const k = periodTotals(v);
    $("#dash-subtitle").textContent =
      `${state.office === "all" ? "All offices" : state.office + " office"} · ${periodLabels[state.period]} · as of ${fmtDate(TODAY)}`;
    renderCeoKpis(v, k);
    renderCountdown(v);
    renderPipeline(v);
    renderGciChart(v);
    renderSalesKpis(v, k);
    renderLeaderboard(v);
    renderTransactions(v);
    renderLeadKpis(v, k);
    renderSourceChart(v);
    renderFinKpis(v, k);
  }

  $("#f-period").addEventListener("change", (e) => { state.period = e.target.value; render(); });
  $("#f-office").addEventListener("change", (e) => { state.office = e.target.value; render(); });

  // ---------------------------------------------------------------------------
  // Dashboard tabs (WAI-ARIA tabs; sidebar links and "Details" buttons switch them too)
  // ---------------------------------------------------------------------------
  const tabBtns = Array.from(document.querySelectorAll('[role="tab"]'));
  const sideLinks = Array.from(document.querySelectorAll(".sidebar a[data-tab]"));

  function selectTab(name, { focus = false, link = null } = {}) {
    if (!TABS.includes(name)) name = "ceo";
    tabBtns.forEach((b) => {
      const on = b.dataset.tab === name;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
      if (on && focus) b.focus();
    });
    const active = link || sideLinks.find((a) => a.dataset.tab === name && !a.dataset.target);
    sideLinks.forEach((a) => a.classList.toggle("is-active", a === active));
    history.replaceState(null, "", "#" + name);
  }

  tabBtns.forEach((b, i) => {
    b.addEventListener("click", () => selectTab(b.dataset.tab));
    b.addEventListener("keydown", (e) => {
      const n = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (n) selectTab(tabBtns[(i + n + tabBtns.length) % tabBtns.length].dataset.tab, { focus: true });
    });
  });
  document.querySelectorAll("[data-goto]").forEach((b) => b.addEventListener("click", () => selectTab(b.dataset.goto)));

  // ---------------------------------------------------------------------------
  // Sidebar: collapse to an icon rail on desktop, off-canvas drawer on small screens
  // ---------------------------------------------------------------------------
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

  sideLinks.forEach((a) =>
    a.addEventListener("click", (e) => {
      e.preventDefault();
      selectTab(a.dataset.tab, { link: a });
      const target = a.dataset.target && document.getElementById(a.dataset.target);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      else window.scrollTo({ top: 0, behavior: "smooth" });
      if (small.matches) closeDrawer();
    })
  );

  render();
  selectTab(location.hash.slice(1));
  syncSidebar();
})();
