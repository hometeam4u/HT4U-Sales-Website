# HomeTeam4u — marketing site + demo dashboard

Static site (plain HTML/CSS/JS, no build step). Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000   # then visit http://localhost:8000
```

## Structure

| File | What it is |
|---|---|
| `index.html` | Marketing homepage: hero, features, deep-dives, how it works, stats, solutions by role, testimonials, pricing, FAQ, contact form |
| `dashboard.html` | Interactive demo dashboard in an app shell (collapsible sidebar, office switcher, period filter with custom dates) with five tabs, laid out like clarityNOW's leaderboards: **CEO** (Pending/Closed units and volume with goal progress, Goal/Gap countdown, pipeline snapshot, GCI actual vs. goal line chart), **Sales** (Top 3 podium, sortable Sales Leader List with goal pace, Quarterly Production, recent transactions, CSV export), **Lead Gen** (14/30-day dials, contacts and appointments vs. the prior period, Dials/Contacts Made podiums, Agent Performance, Lead Source Report by buyer or seller side), **Financial** (Monthly Summary with COS and gross profit, pipeline) and **Meeting** (one full-screen page for the weekly team meeting) |
| `css/styles.css` | Site-wide styles. Brand colors and fonts are tokens at the top in `:root` |
| `css/dashboard.css` | Dashboard styles, shared by the demo and the private team dashboard (podiums, summary tables, meeting screen) |
| `js/main.js` | Mobile nav, tabs, pricing toggle, contact form validation |
| `js/dashboard.js` | Seeded sample data and all dashboard rendering |
| `team.html`, `js/team.js`, `css/team.css` | **Private team dashboard**: password sign-in, then real data from uploaded clarityNOW reports |
| `api/` | Vercel serverless functions for the private dashboard (sign-in, reports). `api/_lib/` holds shared code and is not exposed |
| `scripts/dev-server.js` | Local preview of the whole site including the private dashboard (not deployed) |

## Placeholders to replace

- **Brand name**: "HomeTeam4u" appears in titles, header, footer and hero copy in both HTML files. Logo files are in `assets/` (`logo.png` full logo, `logo-mark.png` / `logo-mark-white.png` house symbol, `favicon.png`), made from the official HomeTeam4u logo. Per the Brand Style Guide 2026, don't recolor, crop, rotate or add effects to them.
- **Brand styling**: colors, fonts and heading styles follow the HomeTeam4u Brand Style Guide 2026 (Montserrat, Monochromatic Blue palette). Tokens are in `:root` in `css/styles.css`.
- **Customer logos, stats band, testimonials**: all placeholder copy in `index.html`.
- **Pricing**: amounts are in `data-monthly` / `data-annual` attributes.
- **Contact form**: validates in the browser only. Hook it up to a backend in `js/main.js` (see the `TODO`).
- **Dashboard data**: replace `buildSampleData()` in `js/dashboard.js` with an API call that returns the same `agents` / `transactions` shapes (documented at the top of the file). `TODAY` is pinned to 2026-12-21 so the demo stays stable. Change it to `new Date()` when you use real data. Unit and volume goals are derived from each agent's GCI goal (`unitGoalFor`), and the Goal/Gap countdown assumes `LIST_TO_CLOSE_DAYS` (60) from taking a listing to closing it.

## Private team dashboard (`/team.html`)

Real numbers live here, not in `dashboard.html` (which stays a public demo on sample data).

- Sign in with the **team** password to view, or the **admin** password to also upload and delete reports.
- Admins export a report from clarityNOW (Excel or CSV) and upload it under **Manage data**. Uploading a report with the same name replaces it, which is how the numbers are refreshed. The file type is detected from its contents, so an export with the wrong extension still works.
- The page shows whatever columns the report has: totals, a leaderboard and a sortable, searchable table with CSV export.
- **Transaction reports** (one row per deal, like clarityNOW's Transactions export, recognised by its Primary Agent / Close Date / Sale Price columns) get the same views as the public demo: **CEO** (goal progress, Goal / Gap countdown, pipeline, monthly GCI chart), **Sales** (agent leaderboard, recent closings), **Lead Gen** (lead sources, mortgage and title companies) and **Financial** (gross profit, fees, pending pipeline, monthly results), with agent and period filters. Code: `js/team-deals.js`.
- These views follow clarityNOW's own leaderboards: **Pending/Closed** units and volume cards, a **Sales Leader List** (pending, closed and total units and volume per agent), **Top 3** podiums you can rank by any metric, **Quarterly Production**, a **Lead Source Report** filtered by buyer or seller side, and a **Monthly Summary** (closings, pendings, GCI, COS, gross profit). The period filter has **Custom dates…** for trip or bonus windows.
- **Team meeting** tab: one screen to project (with a full-screen button), showing the Pending/Closed cards, the top 10 of the Sales Leader List, and Dials Made / Contacts Made podiums.
- **Activity** (dials, contacts, appointments) isn't in the transactions export. Upload clarityNOW's Lead Gen "Agent Performance" table as its own report (columns like Dials, Contacts, L. Set, B. Signed) and it shows on the Lead Gen and Team meeting tabs. Without it, the meeting screen ranks closed volume and units instead.
- **Agent photos**: admins add them under **Manage data** → **Agent photos**. The name has to match how it's spelled in the clarityNOW reports. The browser crops each photo to a square and shrinks it (about 20 KB) before upload. Photos are stored in Supabase (`/api/photos`, up to 100) and show on the Top 3 podiums and next to names in the leaderboards. Agents without a photo show their initials.
- **Team goals** (annual GCI, units, volume) are set by an admin under **Manage data** and stored in Supabase (`/api/goals`), because the export has no goals. Pending GCI is estimated from the team's average commission rate until clarityNOW records it.
- Client email and phone columns are never shown or exported.
- **Data is stored in a private Supabase table, never in this repo.** The repo is public: do not commit exports. `.gitignore` blocks `.xlsx`, `.xls` and `.csv` files as a safety net.

### One-time setup (Supabase + Vercel)

1. **Supabase table**: in Supabase, open **SQL Editor** → **New query**, paste all of [`supabase/setup.sql`](supabase/setup.sql) and click **Run**. It creates the `ht4u_kv` table with Row Level Security on and no policies, so Supabase's public (anon) key can't read it.
2. **Connect Supabase to Vercel**: either add the Supabase integration (Vercel project → **Storage** or **Integrations** → Supabase), which sets the variables for you, or add them by hand from Supabase → **Project Settings** → **API**:
   - `SUPABASE_URL`: the project URL, e.g. `https://abcd1234.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY`: the **service_role** / secret key. Never put it in the site's code or the repo; it only belongs in Vercel's environment variables.
3. **Passwords**: project → **Settings** → **Environment Variables**, add for Production and Preview:
   - `TEAM_PASSWORD`: shared with the team, view only
   - `ADMIN_PASSWORD`: for whoever uploads reports
   - `SESSION_SECRET`: a long random string (at least 32 characters), e.g. from `openssl rand -base64 48`
4. **Redeploy** so the functions pick up the new variables.

Changing a password doesn't sign people out; changing `SESSION_SECRET` signs everyone out.

### Preview locally

```sh
node scripts/dev-server.js   # then visit http://localhost:3000/team.html
```

Uses a local file in `.local-data/` (ignored by Git) instead of Supabase (unless `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set in your shell). Passwords default to `team-local` / `admin-local`.
