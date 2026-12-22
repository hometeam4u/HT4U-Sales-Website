// HomeTeam4u — transaction dashboards for the private team page (team.html).
// When an uploaded report has one row per deal (a clarityNOW "Transactions" export),
// this renders CEO / Sales / Lead Gen / Financial views like the public demo, but from
// the real deals. Nothing here contains data: it only reads the uploaded report.
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Column detection: clarityNOW header names first, then common alternatives
  // ---------------------------------------------------------------------------
  const FIELDS = {
    status: [/^status$/, /deal status|transaction status/],
    side: [/^sale type$/, /^side$|sale side|represent/],
    agent: [/^primary agent$/, /^agent$|agent name|listing agent/],
    address: [/^address$/, /property|street/],
    source: [/^lead source$/, /source/],
    contract: [/^contract date$/, /under contract|accepted|contract/],
    close: [/^close date$/, /closing date|closed date|settlement/],
    price: [/^sale price$/, /^price$|sold price|sales price/],
    gci: [/^gross commission$/, /^gci$|commission income/],
    profit: [/^gross profit$/, /company dollar|net to company/],
    broker: [/^broker fee$/],
    franchise: [/^franchise fee$/],
    txfee: [/^transaction fee$/],
    lender: [/^mortgage company$/, /lender/],
    titleco: [/^title company$/],
  };

  function detect(report) {
    const heads = report.headers.map((h) => String(h).trim().toLowerCase());
    const map = {};
    for (const [field, patterns] of Object.entries(FIELDS)) {
      for (const re of patterns) {
        const i = heads.findIndex((h, j) => re.test(h) && !Object.values(map).includes(j));
        if (i >= 0) { map[field] = i; break; }
      }
    }
    // Needs at least: who, when it closed, and for how much
    return map.agent !== undefined && map.close !== undefined && map.price !== undefined ? map : null;
  }

  // ---------------------------------------------------------------------------
  // Parsing
  // ---------------------------------------------------------------------------
  const money = (v) => {
    if (typeof v === "number") return v;
    if (v === null || v === undefined || v === "") return 0;
    const n = Number(String(v).replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1"));
    return Number.isFinite(n) ? n : 0;
  };
  function date(v) {
    if (!v) return null;
    if (typeof v === "number") return new Date(Math.round((v - 25569) * 864e5) + new Date().getTimezoneOffset() * 6e4);
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (m) return new Date(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), m[1] - 1, Number(m[2]));
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(Number(m[1]), m[2] - 1, Number(m[3]));
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }
  function status(v) {
    const s = String(v || "").toLowerCase();
    if (/clos|sold|settled|funded/.test(s)) return "closed";
    if (/fail|cancel|terminat|expire|withdr|fell|dead|void/.test(s)) return "failed";
    if (s) return "pending";
    return "closed";
  }
  function side(v) {
    const s = String(v || "").toLowerCase();
    if (/buy/.test(s)) return "Buyer";
    if (/list|sell/.test(s)) return "Listing";
    if (/dual|both/.test(s)) return "Dual";
    return v ? String(v) : "—";
  }
  const text = (v) => (v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim());

  function parse(report, map) {
    const get = (r, f) => (map[f] === undefined ? null : r[map[f]]);
    return report.rows.map((r) => ({
      status: map.status === undefined ? "closed" : status(get(r, "status")),
      side: side(get(r, "side")),
      agent: text(get(r, "agent")) || "Unassigned",
      address: text(get(r, "address")) || "—",
      source: text(get(r, "source")) || "Not specified",
      contract: date(get(r, "contract")),
      close: date(get(r, "close")),
      price: money(get(r, "price")),
      gci: money(get(r, "gci")),
      profit: money(get(r, "profit")),
      fees: money(get(r, "broker")) + money(get(r, "franchise")) + money(get(r, "txfee")),
      lender: text(get(r, "lender")),
      titleco: text(get(r, "titleco")),
    }));
  }

  // ---------------------------------------------------------------------------
  // Formatting & helpers
  // ---------------------------------------------------------------------------
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sum = (arr, f) => arr.reduce((a, x) => a + f(x), 0);
  const fmtMoney = (v) => (v >= 1e6 ? "$" + (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? "$" + Math.round(v / 1e3) + "K" : "$" + Math.round(v));
  const fmtBig = (v) => (v >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : v >= 1e3 ? "$" + (v / 1e3).toFixed(1) + "K" : "$" + Math.round(v));
  const fmtFull = (v) => "$" + Math.round(v).toLocaleString("en-US");
  const fmtDate = (d) => (d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5);
  const $ = (s) => document.querySelector(s);

  const periodLabels = { ytd: "Year to date", qtd: "Quarter to date", mtd: "Month to date", l90: "Last 90 days", l30: "Last 30 days" };
  function periodRange(period, asOf) {
    const y = asOf.getFullYear();
    let start;
    if (period === "qtd") start = new Date(y, Math.floor(asOf.getMonth() / 3) * 3, 1);
    else if (period === "mtd") start = new Date(y, asOf.getMonth(), 1);
    else if (period === "l90" || period === "l30") start = startOfDay(new Date(asOf.getTime() - (period === "l90" ? 89 : 29) * 864e5));
    else start = new Date(y, 0, 1);
    return { start, end: new Date(y, asOf.getMonth(), asOf.getDate(), 23, 59, 59) };
  }
  const inRange = (d, r) => d && d >= r.start && d <= r.end;
  const daysInYear = (y) => (new Date(y + 1, 0, 1) - new Date(y, 0, 1)) / 864e5;
  // Share of an annual goal that falls in a date range (even pace through the year)
  const goalShare = (annual, r) => (annual ? annual * ((daysBetween(r.start, r.end) + 1) / daysInYear(r.start.getFullYear())) : null);

  function paceStatus(p) {
    if (p >= 1) return { cls: "good", icon: "●", label: "On pace" };
    if (p >= 0.85) return { cls: "warn", icon: "▲", label: "Watch" };
    return { cls: "bad", icon: "■", label: "Behind" };
  }

  // ---------------------------------------------------------------------------
  // State for the current render
  // ---------------------------------------------------------------------------
  const sortState = { key: "gci", dir: "desc" };
  let ctx = null;

  function view({ report, map, goals, agent, period }) {
    const all = parse(report, map);
    const deals = agent === "all" ? all : all.filter((d) => d.agent === agent);
    const closedAll = all.filter((d) => d.status === "closed" && d.close);
    const latest = closedAll.reduce((m, d) => (d.close > m ? d.close : m), new Date(0));
    const now = new Date();
    // As-of date: today, unless the report only covers an earlier year
    const asOf = latest.getFullYear() && latest.getFullYear() < now.getFullYear() ? new Date(latest.getFullYear(), 11, 31) : now;
    const year = asOf.getFullYear();
    const range = periodRange(period, asOf);
    const closed = deals.filter((d) => d.status === "closed" && d.close);
    // Effective commission rate from closed deals that have GCI, used to estimate pending GCI
    const withGci = (agent === "all" ? closedAll : closed).filter((d) => d.gci > 0 && d.price > 0);
    const teamWithGci = closedAll.filter((d) => d.gci > 0 && d.price > 0);
    const rate = (sum(withGci, (d) => d.gci) / sum(withGci, (d) => d.price)) || (sum(teamWithGci, (d) => d.gci) / sum(teamWithGci, (d) => d.price)) || 0;
    const cycle = closed.filter((d) => d.contract && d.close >= d.contract).map((d) => daysBetween(d.contract, d.close)).sort((a, b) => a - b);
    return {
      all, deals, agent, period, year, asOf, range, rate,
      goal: agent === "all" ? goals[year] || null : null,
      agents: [...new Set(all.map((d) => d.agent))].sort((a, b) => a.localeCompare(b)),
      current: closed.filter((d) => inRange(d.close, range)),
      thisYear: closed.filter((d) => d.close.getFullYear() === year),
      pending: deals.filter((d) => d.status === "pending"),
      failed: deals.filter((d) => d.status === "failed" && inRange(d.close || d.contract, range)),
      medianCycle: cycle.length ? cycle[Math.floor(cycle.length / 2)] : 30,
    };
  }

  const totals = (list) => ({
    units: list.length,
    vol: sum(list, (d) => d.price),
    gci: sum(list, (d) => d.gci),
    profit: sum(list, (d) => d.profit),
    fees: sum(list, (d) => d.fees),
  });
  const estGci = (d, v) => (d.gci > 0 ? d.gci : d.price * v.rate);

  // ---------------------------------------------------------------------------
  // KPI cards
  // ---------------------------------------------------------------------------
  function kpiCard(v, { title, icon, value, goal, actual, goalFmt, foot = "" }) {
    const eyebrow = `${v.year} · ${periodLabels[v.period]}`;
    let body = `<div class="kpi__foot">${foot}</div>`;
    if (goal) {
      const p = actual / goal;
      const st = paceStatus(p);
      const w = Math.min(100, p * 100);
      body = `<div class="kpi__goal"><span>Goal progress</span><b>${goalFmt}</b></div>
        <div class="kpi__bar" role="progressbar" aria-label="${esc(title)}: ${Math.round(p * 100)}% of goal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(w)}"><span style="width:${w}%"></span></div>
        <div class="kpi__foot"><span class="status status--${st.cls}">${st.icon} ${Math.round(p * 100)}% of goal</span>${foot}</div>`;
    }
    return `<section class="card kpi">
      <div class="kpi__top">
        <div><div class="kpi__eyebrow">${eyebrow}</div><h2 class="kpi__title">${esc(title)}</h2></div>
        <svg class="card__icon" aria-hidden="true"><use href="#i-${icon}"/></svg>
      </div>
      <div class="kpi__value">${value}</div>${body}
    </section>`;
  }
  const muted = (s) => `<span class="muted">${s}</span>`;
  const noGoal = (v) => muted(v.agent === "all" ? "No goal set" : "Goals are team-wide");

  function renderCeoKpis(v, k) {
    const g = v.goal || {};
    $("#d-kpis-ceo").innerHTML = [
      kpiCard(v, { title: "Closed Units", icon: "home", value: k.units.toLocaleString(), actual: k.units, goal: goalShare(g.units, v.range), goalFmt: Math.round(goalShare(g.units, v.range) || 0).toLocaleString(), foot: g.units ? "" : noGoal(v) }),
      kpiCard(v, { title: "Closed Volume", icon: "chart", value: fmtBig(k.vol), actual: k.vol, goal: goalShare(g.volume, v.range), goalFmt: fmtBig(goalShare(g.volume, v.range) || 0), foot: g.volume ? "" : noGoal(v) }),
      kpiCard(v, { title: "Closed GCI", icon: "dollar-circle", value: fmtBig(k.gci), actual: k.gci, goal: goalShare(g.gci, v.range), goalFmt: fmtBig(goalShare(g.gci, v.range) || 0), foot: g.gci ? "" : noGoal(v) }),
    ].join("");
  }

  function renderSalesKpis(v, k) {
    const buyer = v.current.filter((d) => d.side === "Buyer").length;
    const listing = v.current.filter((d) => d.side === "Listing").length;
    const active = new Set(v.current.map((d) => d.agent)).size;
    const failed = v.failed.length;
    $("#d-kpis-sales").innerHTML = [
      kpiCard(v, { title: "Avg. Sale Price", icon: "home", value: fmtBig(k.units ? k.vol / k.units : 0), foot: muted(`Across ${k.units.toLocaleString()} closings`) }),
      kpiCard(v, { title: "Buyer / Listing Sides", icon: "users", value: `${buyer} / ${listing}`, foot: muted(`${pct(buyer, k.units)}% buyer side`) }),
      kpiCard(v, v.agent === "all"
        ? { title: "Agents With Closings", icon: "target", value: `${active} <small>of ${v.agents.length}</small>`, foot: muted(`${failed} deal${failed === 1 ? "" : "s"} fell through · ${pct(failed, k.units + failed)}% fall-through`) }
        : { title: "Fell Through", icon: "target", value: String(failed), foot: muted(`${pct(failed, k.units + failed)}% of deals in this period`) }),
    ].join("");
  }

  const isRelationship = (s) => /soi|sphere|referr|past client|repeat|client/i.test(s);

  function renderLeadKpis(v, k) {
    const rows = sourceRows(v.current);
    const top = rows.find((r) => r.name !== "Not specified") || rows[0];
    const rel = v.current.filter((d) => isRelationship(d.source)).length;
    const unspecified = v.current.filter((d) => d.source === "Not specified").length;
    $("#d-kpis-lead").innerHTML = [
      kpiCard(v, { title: "Top Lead Source", icon: "megaphone", value: top ? pct(top.count, k.units) + "%" : "—", foot: muted(top ? `of closings from ${esc(top.name)}` : "No closings in this period") }),
      kpiCard(v, { title: "Sphere & Referrals", icon: "users", value: pct(rel, k.units) + "%", foot: muted(`${rel} closings from relationships${unspecified ? ` · ${unspecified} with no source set` : ""}`) }),
      kpiCard(v, { title: "Avg. GCI per Closing", icon: "dollar-circle", value: fmtBig(k.units ? k.gci / k.units : 0), foot: muted(`${(v.rate * 100).toFixed(2)}% average commission rate`) }),
    ].join("");
  }

  function renderFinKpis(v, k) {
    const g = v.goal || {};
    const pipeGci = sum(v.pending, (d) => estGci(d, v));
    $("#d-kpis-fin").innerHTML = [
      kpiCard(v, { title: "Closed GCI", icon: "dollar-circle", value: fmtBig(k.gci), actual: k.gci, goal: goalShare(g.gci, v.range), goalFmt: fmtBig(goalShare(g.gci, v.range) || 0), foot: g.gci ? "" : noGoal(v) }),
      kpiCard(v, { title: "Gross Profit", icon: "banknote", value: fmtBig(k.profit), foot: muted(`${pct(k.profit, k.gci)}% of GCI · ${fmtBig(k.fees)} broker & franchise fees`) }),
      kpiCard(v, { title: "Est. Pipeline GCI", icon: "pipeline", value: fmtBig(pipeGci), foot: muted(`${v.pending.length} pending deals · ${fmtBig(sum(v.pending, (d) => d.price))} volume`) }),
    ].join("");
  }

  // ---------------------------------------------------------------------------
  // Goal / Gap countdown
  // ---------------------------------------------------------------------------
  function renderCountdown(v) {
    const t = v.asOf, y = v.year;
    const q = Math.floor(t.getMonth() / 3);
    const daysClose = daysBetween(t, new Date(y, q * 3 + 3, 0));
    const nq = (q + 1) % 4, ny = q === 3 ? y + 1 : y;
    const contractBy = new Date(new Date(ny, nq * 3 + 3, 0).getTime() - v.medianCycle * 864e5);
    const daysContract = Math.max(0, daysBetween(t, contractBy));
    const days = (n) => `${n}<small>${n === 1 ? "Day" : "Days"}</small>`;

    let gap = "";
    if (v.goal && v.goal.gci) {
      const ytd = sum(v.thisYear, (d) => d.gci);
      const left = v.goal.gci - ytd;
      const daysLeft = Math.max(1, daysBetween(t, new Date(y, 11, 31)));
      const p = ytd / v.goal.gci;
      gap = `<div class="gap">
        <div class="gap__row"><span>${y} GCI goal</span><b>${fmtFull(v.goal.gci)}</b></div>
        <div class="gap__row"><span>Closed so far</span><b>${fmtFull(ytd)}</b></div>
        <div class="kpi__bar" role="progressbar" aria-label="${Math.round(p * 100)}% of annual GCI goal" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round(p * 100))}"><span style="width:${Math.min(100, p * 100)}%"></span></div>
        ${left > 0
          ? `<p class="gap__note status status--bad">■ Gap: ${fmtFull(left)} · ${fmtMoney(left / daysLeft)} per day</p>`
          : `<p class="gap__note status status--good">● Goal reached: ${fmtFull(-left)} over</p>`}
      </div>`;
    } else {
      gap = `<div class="gap"><p class="gap__note">${v.agent === "all"
        ? "Set a GCI goal for " + y + " under <b>Manage data</b> to see the gap to goal."
        : "Goals are team-wide. Choose <b>All agents</b> to see the gap to goal."}</p></div>`;
    }

    $("#d-countdown").innerHTML = `
      <div class="countdown"><div class="countdown__num countdown__num--fill">${days(daysContract)}</div>
        <p class="countdown__text">Left to go under contract<br>for Q${nq + 1}${ny !== y ? " " + ny : ""} closings <small class="muted">(${v.medianCycle}-day typical contract-to-close)</small></p></div>
      <div class="countdown"><div class="countdown__num">${days(daysClose)}</div>
        <p class="countdown__text">Left to close<br>for your Q${q + 1} goal</p></div>
      ${gap}`;
  }

  // ---------------------------------------------------------------------------
  // Pipeline (pending deals by expected close)
  // ---------------------------------------------------------------------------
  function pipelineGroups(v) {
    const t = v.asOf;
    const thisM = t.getFullYear() * 12 + t.getMonth();
    const groups = [
      { stage: "Past expected close", test: (d) => d.close && startOfDay(d.close) < startOfDay(t) },
      { stage: "Closing this month", test: (d) => d.close && d.close.getFullYear() * 12 + d.close.getMonth() === thisM },
      { stage: "Closing next month", test: (d) => d.close && d.close.getFullYear() * 12 + d.close.getMonth() === thisM + 1 },
      { stage: "Later", test: (d) => !d.close || d.close.getFullYear() * 12 + d.close.getMonth() > thisM + 1 },
    ];
    const used = new Set();
    return groups.map((g) => {
      const list = v.pending.filter((d) => !used.has(d) && g.test(d));
      list.forEach((d) => used.add(d));
      return { stage: g.stage, deals: list.length, volume: sum(list, (d) => d.price), gci: sum(list, (d) => estGci(d, v)) };
    });
  }

  function renderPipeline(v) {
    const rows = pipelineGroups(v);
    const shown = rows.filter((r) => r.deals || r.stage !== "Past expected close");
    const max = Math.max(1, ...rows.map((r) => r.gci));
    const tot = rows.reduce((a, r) => ({ ...a, deals: a.deals + r.deals, volume: a.volume + r.volume, gci: a.gci + r.gci }), { stage: "Total pending", deals: 0, volume: 0, gci: 0 });
    $("#d-pipe-snap").innerHTML = `<div class="snap">` + shown.map((r) => `
      <div class="snap__row">
        <span class="snap__label">${r.stage}</span>
        <span class="snap__val">${r.deals} deals · <b>${fmtMoney(r.gci)}</b></span>
        <div class="snap__bar" aria-hidden="true"><span style="width:${(r.gci / max) * 100}%"></span></div>
      </div>`).join("") +
      `<div class="snap__total"><span>Est. pending GCI</span><b>${fmtFull(tot.gci)}</b></div></div>`;

    const tr = (r, bold) => {
      const b = (x) => (bold ? `<strong>${x}</strong>` : x);
      return `<tr><td>${b(r.stage)}</td><td class="num">${b(r.deals)}</td><td class="num">${b(fmtMoney(r.volume))}</td><td class="num">${b(fmtFull(r.gci))}</td></tr>`;
    };
    $("#d-pipeline tbody").innerHTML = shown.map((r) => tr(r)).join("") + tr(tot, true);
    $("#d-pipe-sub").textContent = `Pending deals today. GCI is estimated at the ${(v.rate * 100).toFixed(2)}% average commission rate from closed deals until clarityNOW records the actual figure.`;
  }

  // ---------------------------------------------------------------------------
  // Charts (same construction as the public demo)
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

  function monthly(v) {
    return MONTHS.map((_, i) => {
      const list = v.thisYear.filter((d) => d.close.getMonth() === i);
      return { units: list.length, ...totals(list) };
    });
  }

  function renderGciChart(v) {
    const box = $("#d-chart-gci");
    box.querySelector("svg")?.remove();
    const W = 760, H = 320, m = { t: 16, r: 18, b: 30, l: 64 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const lastMonth = v.asOf.getMonth();
    const mo = monthly(v);
    const actual = mo.map((x) => x.gci);
    const goalAnnual = v.goal && v.goal.gci;
    const goal = goalAnnual ? MONTHS.map((_, i) => goalAnnual * (new Date(v.year, i + 1, 0).getDate() / daysInYear(v.year))) : null;
    const max = niceMax(Math.max(...actual, ...(goal || [0])));
    const step = iw / (MONTHS.length - 1);
    const x = (i) => m.l + step * i;
    const y = (val) => m.t + ih - (val / max) * ih;
    const totalActual = sum(actual, (a) => a);

    $("#d-gci-totals").innerHTML =
      `<span><i style="background:var(--series-1)"></i>Closed GCI: <b style="color:var(--series-1)">${fmtFull(totalActual)}</b></span>` +
      (goal ? `<span><i style="background:var(--series-2)"></i>Goal GCI: <b style="color:var(--series-2)">${fmtFull(goalAnnual)}</b></span>` : "");
    $("#d-gci-legend").innerHTML =
      `<span class="legend__item"><span class="legend__dot" style="background:var(--series-1)"></span>Closed GCI</span>` +
      (goal ? `<span class="legend__item"><span class="legend__line"></span>Goal (even monthly pace)</span>` : "") +
      `<span class="legend__item"><span class="legend__band"></span>Selected period</span>`;

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Closed GCI by month for ${v.year}: ${fmtFull(totalActual)}${goal ? ", goal " + fmtFull(goalAnnual) : ""}.` });
    box.prepend(svg);

    const r = v.range;
    const inPeriod = MONTHS.map((_, i) => new Date(v.year, i + 1, 0) >= r.start && new Date(v.year, i, 1) <= r.end);
    const first = inPeriod.indexOf(true), last = inPeriod.lastIndexOf(true);
    if (first >= 0) {
      const x0 = Math.max(m.l, x(first) - step / 2), x1 = Math.min(W - m.r, x(last) + step / 2);
      el("rect", { x: x0, y: m.t, width: x1 - x0, height: ih, rx: 6, fill: "var(--brand-100)", opacity: 0.6 }, svg);
    }
    for (let i = 0; i <= 4; i++) {
      const val = (max / 4) * i, yy = y(val);
      if (i > 0) el("line", { class: "gridline", x1: m.l, x2: W - m.r, y1: yy, y2: yy }, svg);
      el("text", { class: "tick", x: m.l - 10, y: yy + 4, "text-anchor": "end" }, svg).textContent = fmtMoney(val);
    }
    el("line", { class: "baseline", x1: m.l, x2: W - m.r, y1: m.t + ih, y2: m.t + ih }, svg);
    MONTHS.forEach((label, i) => { el("text", { x: x(i), y: H - 8, "text-anchor": "middle" }, svg).textContent = label; });

    if (goal) {
      el("polyline", { points: goal.map((g, i) => `${x(i)},${y(g)}`).join(" "), fill: "none", stroke: "var(--series-2)", "stroke-width": 2, "stroke-dasharray": "6 5", "stroke-linejoin": "round" }, svg);
    }
    const pts = actual.slice(0, lastMonth + 1).map((a, i) => [x(i), y(a)]);
    const defs = el("defs", {}, svg);
    const grad = el("linearGradient", { id: "d-gci-fill", x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
    el("stop", { offset: "0%", "stop-color": "var(--series-1)", "stop-opacity": 0.18 }, grad);
    el("stop", { offset: "100%", "stop-color": "var(--series-1)", "stop-opacity": 0 }, grad);
    el("path", { d: `M${pts[0][0]},${m.t + ih}` + pts.map((p) => `L${p[0]},${p[1]}`).join("") + `L${pts[pts.length - 1][0]},${m.t + ih}Z`, fill: "url(#d-gci-fill)" }, svg);
    el("polyline", { points: pts.map((p) => p.join(",")).join(" "), fill: "none", stroke: "var(--series-1)", "stroke-width": 2.5, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    const guide = el("line", { class: "guide", x1: 0, x2: 0, y1: m.t, y2: m.t + ih }, svg);
    const dots = pts.map((p) => el("circle", { class: "dot", cx: p[0], cy: p[1], r: 4, fill: "#fff", stroke: "var(--series-1)", "stroke-width": 2 }, svg));

    const tip = makeTooltip(box);
    MONTHS.forEach((label, i) => {
      const hit = el("rect", { class: "hit", x: x(i) - step / 2, y: m.t, width: step, height: ih }, svg);
      hit.addEventListener("mouseenter", () => {
        guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.classList.add("is-on");
        dots[i]?.setAttribute("r", 6);
        const has = i <= lastMonth;
        tip.show(
          `<strong>${label} ${v.year}</strong>` +
          (has ? `<i style="background:var(--series-1)"></i>Closed ${fmtFull(actual[i])} · ${mo[i].units} deals<br>` : "Not closed yet<br>") +
          (goal ? `<i style="background:var(--series-2)"></i>Goal ${fmtFull(goal[i])}${has ? ` · ${pct(actual[i], goal[i])}%` : ""}` : ""),
          svg, x(i), Math.min(has ? y(actual[i]) : Infinity, goal ? y(goal[i]) : Infinity, m.t + ih), W);
      });
      hit.addEventListener("mouseleave", () => { guide.classList.remove("is-on"); dots[i]?.setAttribute("r", 4); tip.hide(); });
    });

    $("#d-gci-sub").textContent = `Closed GCI by month, ${v.year}${v.agent === "all" ? "" : " · " + v.agent}. Shaded months fall in "${periodLabels[v.period]}".`;
    $("#d-table-gci").innerHTML =
      `<table class="data-table"><thead><tr><th>Month</th><th class="num">Deals</th><th class="num">GCI</th>${goal ? '<th class="num">Goal</th><th class="num">% of goal</th>' : ""}</tr></thead><tbody>` +
      MONTHS.map((n, i) => `<tr><td>${n}</td><td class="num">${mo[i].units}</td><td class="num">${fmtFull(actual[i])}</td>${goal ? `<td class="num">${fmtFull(goal[i])}</td><td class="num">${pct(actual[i], goal[i])}%</td>` : ""}</tr>`).join("") +
      `</tbody></table>`;

    // Financial tab: full monthly results
    $("#d-month-sub").textContent = `Closed deals by month, ${v.year}${v.agent === "all" ? "" : " · " + v.agent}`;
    const t = totals(v.thisYear);
    $("#d-table-month").innerHTML =
      `<table class="data-table"><thead><tr><th>Month</th><th class="num">Units</th><th class="num">Volume</th><th class="num">GCI</th><th class="num">Gross profit</th><th class="num">Fees</th></tr></thead><tbody>` +
      MONTHS.map((n, i) => `<tr><td>${n}</td><td class="num">${mo[i].units}</td><td class="num">${fmtMoney(mo[i].vol)}</td><td class="num">${fmtFull(mo[i].gci)}</td><td class="num">${fmtFull(mo[i].profit)}</td><td class="num">${fmtFull(mo[i].fees)}</td></tr>`).join("") +
      `<tr><td><strong>Total</strong></td><td class="num"><strong>${t.units}</strong></td><td class="num"><strong>${fmtMoney(t.vol)}</strong></td><td class="num"><strong>${fmtFull(t.gci)}</strong></td><td class="num"><strong>${fmtFull(t.profit)}</strong></td><td class="num"><strong>${fmtFull(t.fees)}</strong></td></tr>` +
      `</tbody></table>`;
  }

  // ---------------------------------------------------------------------------
  // Lead sources
  // ---------------------------------------------------------------------------
  function sourceRows(list) {
    const by = new Map();
    for (const d of list) {
      const r = by.get(d.source) || { name: d.source, count: 0, vol: 0, gci: 0 };
      r.count++; r.vol += d.price; r.gci += d.gci;
      by.set(d.source, r);
    }
    return [...by.values()].sort((a, b) => b.count - a.count || b.gci - a.gci);
  }

  function renderSources(v) {
    const box = $("#d-chart-src");
    box.querySelector("svg")?.remove();
    box.querySelector(".note")?.remove();
    const all = sourceRows(v.current);
    const total = sum(all, (r) => r.count) || 1;
    // Chart: top 9 named sources + everything else as "Other"
    const named = all.filter((r) => r.name !== "Not specified");
    const top = named.slice(0, 9);
    const rest = all.filter((r) => !top.includes(r));
    const rows = rest.length ? [...top, { name: `Other (${rest.length} sources)`, count: sum(rest, (r) => r.count), vol: sum(rest, (r) => r.vol), gci: sum(rest, (r) => r.gci) }] : top;

    if (!rows.length) {
      box.insertAdjacentHTML("afterbegin", `<p class="note">No closings in this period.</p>`);
    } else {
      const W = 520, rowH = 46, m = { t: 4, l: 0, r: 48 }, H = m.t + rows.length * rowH;
      const max = Math.max(1, ...rows.map((r) => r.count));
      const iw = W - m.l - m.r;
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Closings by lead source" });
      box.prepend(svg);
      const tip = makeTooltip(box);
      rows.forEach((r, i) => {
        const y0 = m.t + i * rowH;
        const lbl = el("text", { x: m.l, y: y0 + 13 }, svg);
        lbl.textContent = r.name; lbl.style.fill = "var(--ink-2)"; lbl.style.fontSize = "12px";
        const w = (r.count / max) * iw;
        el("rect", { x: m.l, y: y0 + 20, width: iw, height: 14, rx: 7, fill: "var(--surface-2)" }, svg);
        if (w > 0) el("path", { d: barPathH(m.l, y0 + 20, w, 14, 7), fill: "var(--series-1)" }, svg);
        const val = el("text", { x: W, y: y0 + 32, "text-anchor": "end", class: "tick" }, svg);
        val.textContent = r.count; val.style.fill = "var(--ink)"; val.style.fontSize = "12px";
        const hit = el("rect", { class: "hit", x: 0, y: y0, width: W, height: rowH }, svg);
        hit.addEventListener("mouseenter", () =>
          tip.show(`<strong>${esc(r.name)}</strong>${r.count} closings · ${pct(r.count, total)}% of total<br>GCI ${fmtFull(r.gci)}`, svg, m.l + Math.max(w, 60) / 2, y0 + 16, W));
        hit.addEventListener("mouseleave", tip.hide);
      });
    }

    $("#d-table-src").innerHTML =
      `<table class="data-table"><thead><tr><th>Source</th><th class="num">Closings</th><th class="num">Share</th><th class="num">Volume</th><th class="num">GCI</th><th class="num">Avg. GCI</th></tr></thead><tbody>` +
      (all.length
        ? all.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${r.count}</td><td class="num">${pct(r.count, total)}%</td><td class="num">${fmtMoney(r.vol)}</td><td class="num">${fmtFull(r.gci)}</td><td class="num">${fmtFull(r.gci / r.count)}</td></tr>`).join("")
        : `<tr><td colspan="6">No closings in this period.</td></tr>`) +
      `</tbody></table>`;

    const partners = (key, label) => {
      const by = new Map();
      let missing = 0;
      for (const d of v.current) {
        if (!d[key]) { missing++; continue; }
        const r = by.get(d[key]) || { name: d[key], count: 0, vol: 0 };
        r.count++; r.vol += d.price; by.set(d[key], r);
      }
      const rows = [...by.values()].sort((a, b) => b.count - a.count).slice(0, 10);
      return `<table class="data-table"><thead><tr><th>${label}</th><th class="num">Deals</th><th class="num">Share</th><th class="num">Volume</th></tr></thead><tbody>` +
        (rows.length ? rows.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${r.count}</td><td class="num">${pct(r.count, v.current.length)}%</td><td class="num">${fmtMoney(r.vol)}</td></tr>`).join("") : `<tr><td colspan="4">None recorded in this period.</td></tr>`) +
        `</tbody></table>` + (missing ? `<p class="card__sub">${missing} closings have no ${label.toLowerCase()} recorded.</p>` : "");
    };
    $("#d-table-lender").innerHTML = partners("lender", "Mortgage company");
    $("#d-table-titleco").innerHTML = partners("titleco", "Title company");
  }

  // ---------------------------------------------------------------------------
  // Leaderboard & recent transactions
  // ---------------------------------------------------------------------------
  function agentRows(v) {
    const names = new Set([...v.current.map((d) => d.agent), ...v.pending.map((d) => d.agent)]);
    const teamGci = sum(v.current, (d) => d.gci) || 1;
    return [...names].map((name) => {
      const mine = v.current.filter((d) => d.agent === name);
      const t = totals(mine);
      return {
        name, units: t.units, volume: t.vol, gci: t.gci, profit: t.profit,
        buyer: mine.filter((d) => d.side === "Buyer").length,
        listing: mine.filter((d) => d.side === "Listing").length,
        pending: v.pending.filter((d) => d.agent === name).length,
        share: t.gci / teamGci,
      };
    });
  }

  function renderLeaderboard(v) {
    const rows = agentRows(v);
    const { key: k, dir } = sortState;
    rows.sort((a, b) => {
      const c = typeof a[k] === "string" ? a[k].localeCompare(b[k]) : a[k] - b[k];
      return dir === "asc" ? c : -c;
    });
    const maxShare = Math.max(0.0001, ...rows.map((r) => r.share));
    $("#d-leaderboard tbody").innerHTML = rows.length
      ? rows.map((r) => `<tr>
          <td><strong>${esc(r.name)}</strong></td>
          <td class="num">${r.units}</td><td class="num">${r.buyer}</td><td class="num">${r.listing}</td>
          <td class="num">${fmtMoney(r.volume)}</td><td class="num">${fmtFull(r.gci)}</td><td class="num">${fmtFull(r.profit)}</td>
          <td class="num">${r.pending}</td>
          <td><div class="progress"><div class="progress__track"><div class="progress__fill" style="width:${(r.share / maxShare) * 100}%"></div></div>
            <span class="muted">${(r.share * 100).toFixed(1)}%</span></div></td>
        </tr>`).join("")
      : `<tr><td colspan="9">No closed or pending deals in this period.</td></tr>`;
    document.querySelectorAll("#d-leaderboard th").forEach((th) => {
      if (th.dataset.key === k) th.setAttribute("aria-sort", dir === "asc" ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });
    $("#d-lb-sub").textContent = `${rows.length} agents with closed deals in the period or deals pending now. Click a column header to sort.`;
  }

  function renderTransactions(v) {
    const latest = [...v.current].sort((a, b) => b.close - a.close).slice(0, 10);
    $("#d-transactions tbody").innerHTML = latest.length
      ? latest.map((d) => `<tr>
          <td>${fmtDate(d.close)}</td><td>${esc(d.address)}</td><td>${esc(d.agent)}</td>
          <td><span class="pill">${esc(d.side)}</span></td><td>${esc(d.source)}</td>
          <td class="num">${fmtFull(d.price)}</td><td class="num">${fmtFull(d.gci)}</td></tr>`).join("")
      : `<tr><td colspan="7">No closed transactions in this period.</td></tr>`;
  }

  function exportCsv() {
    if (!ctx) return;
    const v = ctx;
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const iso = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "");
    const lines = [["Close date", "Contract date", "Property", "Agent", "Side", "Source", "Price", "GCI", "Gross profit"].join(",")].concat(
      [...v.current].sort((a, b) => b.close - a.close).map((d) =>
        [iso(d.close), iso(d.contract), q(d.address), q(d.agent), q(d.side), q(d.source), d.price, d.gci.toFixed(2), d.profit.toFixed(2)].join(","))
    );
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `closings-${v.agent === "all" ? "team" : v.agent.replace(/\W+/g, "-").toLowerCase()}-${v.period}.csv` });
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  }

  // ---------------------------------------------------------------------------
  // Public
  // ---------------------------------------------------------------------------
  let bound = false;
  function bindOnce() {
    if (bound) return;
    bound = true;
    document.querySelectorAll("#d-leaderboard th button").forEach((btn) =>
      btn.addEventListener("click", () => {
        const key = btn.parentElement.dataset.key;
        if (sortState.key === key) sortState.dir = sortState.dir === "asc" ? "desc" : "asc";
        else { sortState.key = key; sortState.dir = key === "name" ? "asc" : "desc"; }
        if (ctx) renderLeaderboard(ctx);
      })
    );
    $("#d-export-csv").addEventListener("click", exportCsv);
  }

  function render(opts) {
    bindOnce();
    const v = view(opts);
    ctx = v;
    const k = totals(v.current);
    renderCeoKpis(v, k);
    renderCountdown(v);
    renderPipeline(v);
    renderGciChart(v);
    renderSalesKpis(v, k);
    renderLeaderboard(v);
    renderTransactions(v);
    renderLeadKpis(v, k);
    renderSources(v);
    renderFinKpis(v, k);
    return {
      agents: v.agents,
      subtitle: `${v.agent === "all" ? "All agents" : v.agent} · ${periodLabels[v.period]} · as of ${fmtDate(v.asOf)}`,
      year: v.year,
    };
  }

  // Agent list for the filter without a full render
  function agents(report, map) {
    return [...new Set(parse(report, map).map((d) => d.agent))].sort((a, b) => a.localeCompare(b));
  }

  window.HT4UDeals = { detect, render, agents };
})();
