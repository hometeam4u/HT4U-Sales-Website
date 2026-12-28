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

  const periodLabels = { ytd: "Year to date", qtd: "Quarter to date", mtd: "Month to date", l90: "Last 90 days", l30: "Last 30 days", custom: "Custom dates" };
  function periodRange(period, asOf, from, to) {
    if (period === "custom" && from && to) {
      const [a, b] = from <= to ? [from, to] : [to, from];
      return { start: startOfDay(a), end: new Date(b.getFullYear(), b.getMonth(), b.getDate(), 23, 59, 59) };
    }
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
  const sortState = { key: "tVol", dir: "desc" };
  let ctx = null;

  function view({ report, map, goals, agent, period, from, to, activity }) {
    const all = parse(report, map);
    const deals = agent === "all" ? all : all.filter((d) => d.agent === agent);
    const closedAll = all.filter((d) => d.status === "closed" && d.close);
    const latest = closedAll.reduce((m, d) => (d.close > m ? d.close : m), new Date(0));
    const now = new Date();
    // As-of date: today, unless the report only covers an earlier year
    const asOf = latest.getFullYear() && latest.getFullYear() < now.getFullYear() ? new Date(latest.getFullYear(), 11, 31) : now;
    const year = asOf.getFullYear();
    const fromD = date(from), toD = date(to);
    if (period === "custom" && !(fromD && toD)) period = "ytd";
    const range = periodRange(period, asOf, fromD, toD);
    const label = period === "custom" ? `${fmtDate(range.start)} – ${fmtDate(range.end)}` : periodLabels[period];
    const closed = deals.filter((d) => d.status === "closed" && d.close);
    const pending = deals.filter((d) => d.status === "pending");
    // Effective commission rate from closed deals that have GCI, used to estimate pending GCI
    const withGci = (agent === "all" ? closedAll : closed).filter((d) => d.gci > 0 && d.price > 0);
    const teamWithGci = closedAll.filter((d) => d.gci > 0 && d.price > 0);
    const rate = (sum(withGci, (d) => d.gci) / sum(withGci, (d) => d.price)) || (sum(teamWithGci, (d) => d.gci) / sum(teamWithGci, (d) => d.price)) || 0;
    const cycle = closed.filter((d) => d.contract && d.close >= d.contract).map((d) => daysBetween(d.contract, d.close)).sort((a, b) => a - b);
    return {
      all, deals, agent, period, label, year, asOf, range, rate, activity: activity || null,
      goal: agent === "all" ? goals[year] || null : null,
      agents: [...new Set(all.map((d) => d.agent))].sort((a, b) => a.localeCompare(b)),
      current: closed.filter((d) => inRange(d.close, range)),
      thisYear: closed.filter((d) => d.close.getFullYear() === year),
      pending,
      // Pending deals counted alongside closings ("Pending/Closed", like clarityNOW): every deal
      // pending today for a to-date period; for custom dates, those expected to close in the range
      pendingScope: period === "custom" ? pending.filter((d) => inRange(d.close || d.contract, range)) : pending,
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
    const eyebrow = v.period === "custom" ? v.label : `${v.year} · ${v.label}`;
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

  // Pending/Closed units and volume cards (clarityNOW's CEO dashboard), shared with the meeting view
  function pcCards(v, k) {
    const g = v.goal || {};
    const pu = v.pendingScope.length, pv = sum(v.pendingScope, (d) => d.price);
    const split = (c, p) => muted(`${c} closed · ${p} pending`);
    return [
      kpiCard(v, { title: "Pending/Closed Units", icon: "home", value: (k.units + pu).toLocaleString(), actual: k.units + pu, goal: goalShare(g.units, v.range), goalFmt: Math.round(goalShare(g.units, v.range) || 0).toLocaleString(), foot: g.units ? split(k.units.toLocaleString(), pu) : `${split(k.units.toLocaleString(), pu)}${noGoal(v)}` }),
      kpiCard(v, { title: "Pending/Closed Volume", icon: "chart", value: fmtBig(k.vol + pv), actual: k.vol + pv, goal: goalShare(g.volume, v.range), goalFmt: fmtBig(goalShare(g.volume, v.range) || 0), foot: g.volume ? split(fmtBig(k.vol), fmtBig(pv)) : `${split(fmtBig(k.vol), fmtBig(pv))}${noGoal(v)}` }),
    ];
  }

  function renderCeoKpis(v, k) {
    const g = v.goal || {};
    $("#d-kpis-ceo").innerHTML = [
      ...pcCards(v, k),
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

    $("#d-gci-sub").textContent = `Closed GCI by month, ${v.year}${v.agent === "all" ? "" : " · " + v.agent}. Shaded months fall in "${v.label}".`;
    $("#d-table-gci").innerHTML =
      `<table class="data-table"><thead><tr><th>Month</th><th class="num">Deals</th><th class="num">GCI</th>${goal ? '<th class="num">Goal</th><th class="num">% of goal</th>' : ""}</tr></thead><tbody>` +
      MONTHS.map((n, i) => `<tr><td>${n}</td><td class="num">${mo[i].units}</td><td class="num">${fmtFull(actual[i])}</td>${goal ? `<td class="num">${fmtFull(goal[i])}</td><td class="num">${pct(actual[i], goal[i])}%</td>` : ""}</tr>`).join("") +
      `</tbody></table>`;

    renderMonthlySummary(v, mo);
  }

  // Financial tab: clarityNOW's "CEO Summary" monthly table. Pendings are deals pending today,
  // in the month they're expected to close. Cost of sale (COS) is GCI minus gross profit.
  function renderMonthlySummary(v, mo) {
    const pend = MONTHS.map((_, i) => v.pending.filter((d) => d.close && d.close.getFullYear() === v.year && d.close.getMonth() === i));
    const rows = MONTHS.map((n, i) => ({
      n, cur: v.year === new Date().getFullYear() && i === new Date().getMonth(),
      units: mo[i].units, pUnits: pend[i].length, vol: mo[i].vol, pVol: sum(pend[i], (d) => d.price),
      gci: mo[i].gci, pGci: sum(pend[i], (d) => estGci(d, v)), cos: mo[i].gci - mo[i].profit, profit: mo[i].profit,
    }));
    const t = rows.reduce((a, r) => { for (const k in r) if (typeof r[k] === "number") a[k] = (a[k] || 0) + r[k]; return a; }, {});
    const cells = (r, b = (x) => x) =>
      `<td class="num">${b(r.units)}</td><td class="num">${b(r.pUnits)}</td><td class="num">${b(fmtFull(r.vol))}</td><td class="num">${b(fmtFull(r.pVol))}</td>` +
      `<td class="num">${b(fmtFull(r.gci))}</td><td class="num">${b(fmtFull(r.pGci))}</td><td class="num">${b(fmtFull(r.cos))}</td><td class="num">${b(fmtFull(r.profit))}</td>`;
    $("#d-month-sub").textContent = `${v.year}${v.agent === "all" ? "" : " · " + v.agent}. Current month highlighted. Pendings sit in the month they're expected to close; pending GCI is estimated at the ${(v.rate * 100).toFixed(2)}% average rate. COS is cost of sale (GCI minus gross profit).`;
    $("#d-table-month").innerHTML =
      `<table class="data-table summary-table"><thead><tr><th>Month</th><th class="num">Closings</th><th class="num">Pendings</th><th class="num">Closed volume</th><th class="num">Pending volume</th><th class="num">Closed GCI</th><th class="num">Est. pending GCI</th><th class="num">COS</th><th class="num">Gross profit</th></tr></thead><tbody>` +
      rows.map((r) => `<tr${r.cur ? ' class="is-current"' : ""}><td>${r.n}${r.cur ? ' <span class="sr-only">(current month)</span>' : ""}</td>${cells(r)}</tr>`).join("") +
      `<tr class="is-total"><td><strong>Totals</strong></td>${cells(t, (x) => `<strong>${x}</strong>`)}</tr>` +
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

  // Sale type filter for the lead source views ("Buyer" / "Listing" / all)
  const leadState = { saleType: "all" };
  const saleTypeOk = (d) => leadState.saleType === "all" || d.side === leadState.saleType || (d.side === "Dual" && leadState.saleType !== "all");

  // clarityNOW's Team Lead Source Report: pending, closed and total per source
  function sourceReport(v) {
    const by = new Map();
    const row = (name) => by.get(name) || by.set(name, { name, pUnits: 0, pGci: 0, cUnits: 0, cGci: 0, cProfit: 0 }).get(name);
    for (const d of v.current.filter(saleTypeOk)) { const r = row(d.source); r.cUnits++; r.cGci += d.gci; r.cProfit += d.profit; }
    for (const d of v.pendingScope.filter(saleTypeOk)) { const r = row(d.source); r.pUnits++; r.pGci += estGci(d, v); }
    return [...by.values()].map((r) => ({ ...r, tUnits: r.pUnits + r.cUnits, tGci: r.pGci + r.cGci }))
      .sort((a, b) => b.tUnits - a.tUnits || b.tGci - a.tGci);
  }

  function renderSources(v) {
    const box = $("#d-chart-src");
    box.querySelector("svg")?.remove();
    box.querySelector(".note")?.remove();
    const typeLabel = { all: "", Buyer: "buyer-side ", Listing: "seller-side " }[leadState.saleType];
    $("#d-src-sub").textContent = `Closed ${typeLabel}deals in the selected period`;
    const all = sourceRows(v.current.filter(saleTypeOk));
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

    const rep = sourceReport(v);
    const tot = rep.reduce((a, r) => { for (const k in r) if (typeof r[k] === "number") a[k] = (a[k] || 0) + r[k]; return a; }, {});
    const cells = (r, b = (x) => x) =>
      `<td class="num">${b(r.pUnits || 0)}</td><td class="num">${b(fmtFull(r.pGci || 0))}</td><td class="num">${b(r.cUnits || 0)}</td><td class="num">${b(fmtFull(r.cGci || 0))}</td>` +
      `<td class="num">${b(fmtFull(r.cProfit || 0))}</td><td class="num">${b(r.tUnits || 0)}</td><td class="num">${b(fmtFull(r.tGci || 0))}</td>`;
    $("#d-table-src").innerHTML =
      `<table class="data-table"><thead><tr><th>Source</th><th class="num">Pending units</th><th class="num">Est. pending GCI</th><th class="num">Closed units</th><th class="num">Closed GCI</th><th class="num">Closed gross profit</th><th class="num">Total units</th><th class="num">Total GCI</th></tr></thead><tbody>` +
      (rep.length
        ? rep.map((r) => `<tr><td>${r.name === "Not specified" ? "<strong>No source</strong>" : esc(r.name)}</td>${cells(r)}</tr>`).join("") +
          `<tr class="is-total"><td><strong>Totals</strong></td>${cells(tot, (x) => `<strong>${x}</strong>`)}</tr>`
        : `<tr><td colspan="8">No pending or closed deals in this period.</td></tr>`) +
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
  // Sales Leader List rows (clarityNOW: Reports → Leaderboards → Sales Leaderboard)
  function agentRows(v) {
    const names = new Set([...v.current.map((d) => d.agent), ...v.pendingScope.map((d) => d.agent)]);
    return [...names].map((name) => {
      const mine = v.current.filter((d) => d.agent === name);
      const pend = v.pendingScope.filter((d) => d.agent === name);
      const pVol = sum(pend, (d) => d.price), cVol = sum(mine, (d) => d.price);
      return {
        name, pUnits: pend.length, pVol, cUnits: mine.length, cVol,
        tUnits: pend.length + mine.length, tVol: pVol + cVol, gci: sum(mine, (d) => d.gci),
      };
    });
  }
  const sortRows = (rows, k, dir) => rows.sort((a, b) => {
    const c = typeof a[k] === "string" ? a[k].localeCompare(b[k]) : a[k] - b[k] || a.name.localeCompare(b.name);
    return dir === "asc" ? c : -c;
  });
  const lbCells = (r, f = fmtFull) =>
    `<td class="num">${r.pUnits}</td><td class="num">${f(r.pVol)}</td><td class="num">${r.cUnits}</td><td class="num">${f(r.cVol)}</td>` +
    `<td class="num"><strong>${r.tUnits}</strong></td><td class="num"><strong>${f(r.tVol)}</strong></td>`;

  function renderLeaderboard(v) {
    const rows = sortRows(agentRows(v), sortState.key, sortState.dir);
    $("#d-leaderboard tbody").innerHTML = rows.length
      ? rows.map((r, i) => `<tr><td class="rank">${i + 1}</td><td class="who">${avatar(r.name)}<strong>${esc(r.name)}</strong></td>${lbCells(r)}<td class="num">${fmtFull(r.gci)}</td></tr>`).join("")
      : `<tr><td colspan="9">No closed or pending deals in this period.</td></tr>`;
    document.querySelectorAll("#d-leaderboard th").forEach((th) => {
      if (th.dataset.key === sortState.key) th.setAttribute("aria-sort", sortState.dir === "asc" ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
    });
    $("#d-lb-sub").textContent = `${rows.length} agents. Closed deals in ${v.period === "custom" ? "these dates" : "the selected period"}; pending ${v.period === "custom" ? "deals expected to close in these dates" : "deals as of today"}. Pick custom dates above for trip or bonus windows. Click a column header to sort.`;
    renderPodium(v);
  }

  // ---------------------------------------------------------------------------
  // Top 3 podiums (clarityNOW leaderboards). Shows an agent's photo, or initials if none is uploaded.
  // ---------------------------------------------------------------------------
  const initials = (name) => String(name).split(/[\s-]+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  // Agent photos (uploaded under Manage data), keyed by lowercased name; initials when there's none
  let photos = {};
  const photoFor = (name) => { const p = photos[String(name).trim().replace(/\s+/g, " ").toLowerCase()]; return p && p.image; };
  const face = (name, cls) => {
    const img = photoFor(name);
    return img
      ? `<span class="${cls} has-photo" aria-hidden="true"><img src="${esc(img)}" alt="" loading="lazy" /></span>`
      : `<span class="${cls}" aria-hidden="true">${esc(initials(name))}</span>`;
  };
  const avatar = (name) => face(name, "mini-avatar");

  function podium(items, metricLabel, fmt = (n) => n.toLocaleString("en-US")) {
    const places = ["1st", "2nd", "3rd"];
    if (!items.length) return `<p class="note">No one to rank yet.</p>`;
    return `<ol class="podium">${items.slice(0, 3).map((it, i) => `
      <li class="podium__item podium__item--${i + 1}">
        <div class="podium__band"><span class="podium__place">${places[i]}</span>${face(it.name, "podium__avatar")}</div>
        <div class="podium__body"><strong class="podium__name">${esc(it.name)}</strong><small>${esc(metricLabel)}</small><b class="podium__value">${fmt(it.value)}</b></div>
      </li>`).join("")}</ol>`;
  }

  const PODIUM_METRICS = {
    tVol: ["Total volume", fmtFull], tUnits: ["Total units", (n) => n.toLocaleString()],
    cVol: ["Closed volume", fmtFull], cUnits: ["Closed units", (n) => n.toLocaleString()], gci: ["Closed GCI", fmtFull],
  };
  const podiumState = { metric: "tVol" };
  function renderPodium(v) {
    const [label, fmt] = PODIUM_METRICS[podiumState.metric];
    const rows = sortRows(agentRows(v), podiumState.metric, "desc").filter((r) => r[podiumState.metric] > 0);
    $("#d-podium").innerHTML = podium(rows.map((r) => ({ name: r.name, value: r[podiumState.metric] })), label, fmt);
  }

  // ---------------------------------------------------------------------------
  // Quarterly production (clarityNOW: Reports → Agent Production → Quarterly)
  // ---------------------------------------------------------------------------
  function renderQuarterly(v) {
    const q = (d) => Math.floor(d.getMonth() / 3);
    const rows = [0, 1, 2, 3].map((i) => {
      const c = v.thisYear.filter((d) => q(d.close) === i);
      const p = v.pending.filter((d) => d.close && d.close.getFullYear() === v.year && q(d.close) === i);
      const t = totals(c);
      return { n: `Q${i + 1}`, cUnits: t.units, pUnits: p.length, avg: t.units ? t.vol / t.units : 0, cVol: t.vol, cGci: t.gci, company: t.profit, pVol: sum(p, (d) => d.price), pGci: sum(p, (d) => estGci(d, v)) };
    });
    const t = rows.reduce((a, r) => { for (const k in r) if (typeof r[k] === "number") a[k] = (a[k] || 0) + r[k]; return a; }, {});
    t.avg = t.cUnits ? t.cVol / t.cUnits : 0;
    const cells = (r, b = (x) => x) =>
      `<td class="num">${b(r.cUnits)}</td><td class="num">${b(r.pUnits)}</td><td class="num">${b(fmtFull(r.avg))}</td><td class="num">${b(fmtFull(r.cVol))}</td>` +
      `<td class="num">${b(fmtFull(r.cGci))}</td><td class="num">${b(fmtFull(r.company))}</td><td class="num">${b(fmtFull(r.pVol))}</td><td class="num">${b(fmtFull(r.pGci))}</td>`;
    const cur = v.year === new Date().getFullYear() ? Math.floor(new Date().getMonth() / 3) : -1;
    $("#d-quarter-sub").textContent = `${v.agent === "all" ? "Whole team" : v.agent}, ${v.year}. Pendings sit in the quarter they're expected to close. Company GCI is gross profit.`;
    $("#d-table-quarter").innerHTML =
      `<table class="data-table summary-table"><thead><tr><th>Quarter</th><th class="num">Units closed</th><th class="num">Units pending</th><th class="num">Avg. sale price</th><th class="num">Closed volume</th><th class="num">Closed GCI</th><th class="num">Company GCI</th><th class="num">Pending volume</th><th class="num">Est. pending GCI</th></tr></thead><tbody>` +
      rows.map((r, i) => `<tr${i === cur ? ' class="is-current"' : ""}><td>${r.n}</td>${cells(r)}</tr>`).join("") +
      `<tr class="is-total"><td><strong>Totals</strong></td>${cells(t, (x) => `<strong>${x}</strong>`)}</tr></tbody></table>`;
  }

  // ---------------------------------------------------------------------------
  // Activity (dials, contacts, appointments) from a separate uploaded report,
  // e.g. clarityNOW's Lead Gen "Agent Performance" table. Not in the transactions export.
  // ---------------------------------------------------------------------------
  const ACTIVITY = {
    dials: ["Dials", /dial/],
    contacts: ["Contacts", /^contacts?\b(?!.*rate)|contacts? made/],
    lset: ["Listing appts set", /^l\.?\s*set$|listing appt.*set/],
    lheld: ["Listing appts held", /^l\.?\s*held$|listing appt.*held/],
    ltaken: ["Listings taken", /^l\.?\s*taken$|listings? (taken|signed)/],
    lsold: ["Listings sold", /^l\.?\s*sold$|listings? sold/],
    bset: ["Buyer appts set", /^b\.?\s*set$|buyer appt.*set/],
    bheld: ["Buyer appts held", /^b\.?\s*held$|buyer appt.*held/],
    bsigned: ["Buyers signed", /^b\.?\s*signed$|buyers? signed/],
  };
  const SHORT = { dials: "Dials", contacts: "Contacts", lset: "L. Set", lheld: "L. Held", ltaken: "L. Taken", lsold: "L. Sold", bset: "B. Set", bheld: "B. Held", bsigned: "B. Signed" };
  function activityMap(report) {
    const heads = report.headers.map((h) => String(h).trim().toLowerCase());
    const map = {};
    for (const [k, [, re]] of Object.entries(ACTIVITY)) {
      const i = heads.findIndex((h, j) => re.test(h) && !Object.values(map).includes(j));
      if (i >= 0) map[k] = i;
    }
    if (map.dials === undefined && map.contacts === undefined) return null;
    const used = Object.values(map);
    let name = heads.findIndex((h, j) => !used.includes(j) && /^agent$|agent name|team member|^name$|^user$/.test(h));
    if (name < 0) name = heads.findIndex((h, j) => !used.includes(j) && report.rows.some((r) => typeof r[j] === "string" && r[j].trim()));
    if (name < 0) return null;
    map.name = name;
    return map;
  }
  function activityRows(act) {
    const n = (r, k) => (act.map[k] === undefined ? 0 : money(r[act.map[k]]));
    return act.report.rows
      .filter((r) => text(r[act.map.name]))
      .map((r) => { const o = { name: text(r[act.map.name]) }; for (const k of Object.keys(ACTIVITY)) o[k] = n(r, k); return o; });
  }
  const has = (act, k) => act.map[k] !== undefined;

  function renderActivity(v) {
    const box = $("#d-activity");
    const act = v.activity;
    if (!act) {
      box.innerHTML = `<section class="card note-card"><svg class="card__icon card__icon--accent" aria-hidden="true"><use href="#i-phone"/></svg>
        <div><h2>Dials, contacts and appointments</h2>
        <p>These aren't in the transactions export. To show them here and on the meeting screen, upload clarityNOW's agent activity table (Dashboard → Lead Gen → Agent Performance) as its own report, with columns like <b>Dials</b>, <b>Contacts</b>, <b>L. Set</b>, <b>B. Signed</b>.</p></div></section>`;
      return;
    }
    let rows = activityRows(act);
    if (v.agent !== "all") rows = rows.filter((r) => r.name === v.agent);
    const tot = (k) => sum(rows, (r) => r[k]);
    const per = esc(act.report.period || act.report.name);
    const tiles = [];
    const tileHtml = (title, icon, value, foot) => `<section class="card kpi"><div class="kpi__top"><div><div class="kpi__eyebrow">${per}</div><h2 class="kpi__title">${title}</h2></div><svg class="card__icon" aria-hidden="true"><use href="#i-${icon}"/></svg></div><div class="kpi__value">${value}</div><div class="kpi__foot">${foot}</div></section>`;
    if (has(act, "dials")) tiles.push(tileHtml("Dials", "phone", tot("dials").toLocaleString(), muted(`${rows.filter((r) => r.dials > 0).length} agents dialing`)));
    if (has(act, "contacts")) tiles.push(tileHtml("Contacts", "users", tot("contacts").toLocaleString(), muted(has(act, "dials") ? `${tot("dials") ? ((tot("contacts") / tot("dials")) * 100).toFixed(1) : 0}% contact rate` : "")));
    if (has(act, "lset") || has(act, "bset")) tiles.push(tileHtml("Appts Set", "calendar", (tot("bset") + tot("lset")).toLocaleString(), muted(`${tot("bset")} buyers · ${tot("lset")} listings`)));
    if (has(act, "lheld") || has(act, "bheld")) tiles.push(tileHtml("Appts Held", "calendar", (tot("bheld") + tot("lheld")).toLocaleString(), muted(`${tot("bheld")} buyers · ${tot("lheld")} listings`)));
    if (has(act, "bsigned")) tiles.push(tileHtml("Buyers Signed", "handshake", tot("bsigned").toLocaleString(), ""));
    if (has(act, "ltaken")) tiles.push(tileHtml("Listings Taken", "home", tot("ltaken").toLocaleString(), ""));

    const cols = Object.keys(ACTIVITY).filter((k) => has(act, k));
    const sortKey = has(act, "dials") ? "dials" : "contacts";
    const sorted = [...rows].sort((a, b) => b[sortKey] - a[sortKey]);
    box.innerHTML =
      `<div class="kpis">${tiles.join("")}</div>` +
      `<div class="grid grid--even">${["dials", "contacts"].filter((k) => has(act, k)).map((k) => `
        <section class="card"><div class="card__head"><div><h2>${k === "dials" ? "Dials Made" : "Contacts Made"}</h2><p class="card__sub">Top 3 · ${per}</p></div></div>
        ${podium(activityTop(rows, k), k === "dials" ? "Dials made" : "Contacts made")}</section>`).join("")}</div>` +
      `<section class="card"><div class="card__head"><div><h2>Agent Performance</h2><p class="card__sub">From the "${esc(act.report.name)}" report · ${per}</p></div></div>
        <div class="table-scroll"><table class="data-table"><thead><tr><th>Agent</th>${cols.map((k) => `<th class="num" title="${ACTIVITY[k][0]}">${SHORT[k]}</th>`).join("")}</tr></thead><tbody>` +
      (sorted.length ? sorted.map((r) => `<tr><td class="who">${avatar(r.name)}${esc(r.name)}</td>${cols.map((k) => `<td class="num">${r[k].toLocaleString()}</td>`).join("")}</tr>`).join("")
        : `<tr><td colspan="${cols.length + 1}">No activity for this agent in the report.</td></tr>`) +
      `</tbody></table></div></section>`;
  }
  const activityTop = (rows, k) => [...rows].filter((r) => r[k] > 0).sort((a, b) => b[k] - a[k]).map((r) => ({ name: r.name, value: r[k] }));

  // ---------------------------------------------------------------------------
  // Team meeting screen: one page to put up on Wednesdays
  // ---------------------------------------------------------------------------
  function renderMeeting(v, k) {
    $("#d-meet-sub").textContent = `${v.agent === "all" ? "Whole team" : v.agent} · ${v.label} · as of ${fmtDate(v.asOf)}`;
    $("#d-meet-kpis").innerHTML = pcCards(v, k).join("");
    const rows = sortRows(agentRows(v), "tVol", "desc").slice(0, 10);
    $("#d-meet-lb").innerHTML = `<table class="data-table meet-table"><thead><tr><th>#</th><th>Team member</th><th class="num">Pending units</th><th class="num">Pending volume</th><th class="num">Closed units</th><th class="num">Closed volume</th><th class="num">Total units</th><th class="num">Total volume</th></tr></thead><tbody>` +
      (rows.length ? rows.map((r, i) => `<tr><td class="rank">${i + 1}</td><td class="who">${avatar(r.name)}${esc(r.name)}</td>${lbCells(r, fmtMoney)}</tr>`).join("") : `<tr><td colspan="8">No deals in this period.</td></tr>`) +
      `</tbody></table>`;
    const act = v.activity;
    const boards = act
      ? ["dials", "contacts"].filter((x) => has(act, x)).map((x) => [x === "dials" ? "Dials Made" : "Contacts Made", podium(activityTop(activityRows(act), x), x === "dials" ? "Dials made" : "Contacts made"), act.report.period || act.report.name])
      : [["Top Closed Volume", "cVol"], ["Top Closed Units", "cUnits"]].map(([t, m]) => {
          const [label, fmt] = PODIUM_METRICS[m];
          return [t, podium(sortRows(agentRows(v), m, "desc").filter((r) => r[m] > 0).map((r) => ({ name: r.name, value: r[m] })), label, fmt), v.label];
        });
    $("#d-meet-boards").innerHTML = boards.map(([t, html, per]) => `<section class="meet-board"><h2>${esc(t)} <small>${esc(per)}</small></h2>${html}</section>`).join("");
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
    $("#d-f-podium").addEventListener("change", (e) => { podiumState.metric = e.target.value; if (ctx) renderPodium(ctx); });
    $("#d-f-saletype").addEventListener("change", (e) => { leadState.saleType = e.target.value; if (ctx) renderSources(ctx); });
    $("#d-meet-full").addEventListener("click", () => {
      const panel = $("#panel-meeting");
      if (document.fullscreenElement) document.exitFullscreen();
      else if (panel.requestFullscreen) panel.requestFullscreen().catch(() => {});
    });
    document.addEventListener("fullscreenchange", () => {
      $("#d-meet-full").textContent = document.fullscreenElement ? "Exit full screen" : "Full screen";
    });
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
    renderQuarterly(v);
    renderTransactions(v);
    renderActivity(v);
    renderLeadKpis(v, k);
    renderSources(v);
    renderFinKpis(v, k);
    renderMeeting(v, k);
    return {
      agents: v.agents,
      subtitle: `${v.agent === "all" ? "All agents" : v.agent} · ${v.label} · as of ${fmtDate(v.asOf)}`,
      year: v.year,
    };
  }

  // Agent list for the filter without a full render
  function agents(report, map) {
    return [...new Set(parse(report, map).map((d) => d.agent))].sort((a, b) => a.localeCompare(b));
  }

  function setPhotos(map) { photos = map || {}; }

  window.HT4UDeals = { detect, render, agents, activityMap, podium, setPhotos, initials };
})();
