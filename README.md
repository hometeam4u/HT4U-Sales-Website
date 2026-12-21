# HT4U Analytics — marketing site + demo dashboard

Static site (plain HTML/CSS/JS, no build step). Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Structure

| File | What it is |
|---|---|
| `index.html` | Marketing homepage: hero, features, deep-dives, how it works, stats, solutions by role, testimonials, pricing, FAQ, contact form |
| `dashboard.html` | Interactive demo dashboard: KPI tiles, monthly GCI vs. goal, lead-source chart, sortable agent leaderboard, pipeline, recent transactions, CSV export |
| `css/styles.css` | Site-wide styles. Brand colors and fonts are tokens at the top in `:root` |
| `css/dashboard.css` | Dashboard-only styles |
| `js/main.js` | Mobile nav, tabs, pricing toggle, contact form validation |
| `js/dashboard.js` | Seeded sample data and all dashboard rendering |

## Placeholders to replace

- **Brand name / logo**: "HT4U Analytics" and the inline SVG house mark in both HTML files. The mark is a stand-in drawn to match the HomeTeam4u logo; swap in the official logo file (per the Brand Style Guide 2026, don't recolor, crop, rotate or add effects to it).
- **Brand styling**: colors, fonts and heading styles follow the HomeTeam4u Brand Style Guide 2026 (Montserrat, Monochromatic Blue palette). Tokens are in `:root` in `css/styles.css`.
- **Customer logos, stats band, testimonials**: all placeholder copy in `index.html`.
- **Pricing**: amounts are in `data-monthly` / `data-annual` attributes.
- **Contact form**: validates in the browser only. Hook it up to a backend in `js/main.js` (see the `TODO`).
- **Dashboard data**: replace `buildSampleData()` in `js/dashboard.js` with an API call that returns the same `agents` / `transactions` shapes (documented at the top of the file). `TODAY` is pinned to 2026-12-21 so the demo stays stable. Change it to `new Date()` when you use real data.
