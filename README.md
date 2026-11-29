# Open Spots Finder

A tool that reads the men's basketball roster of every NCAA D1, D2 and D3 program (1,000+ schools) and works out which programs have open roster spots for a given high-school class and position.

**Live write-up:** https://austinbrinker-jpg.github.io/open-spots/
**Live demo:** https://app.academicathletes.com/?demo=1 (the real member app with a sample player, no login needed)

Built solo by Austin Brinker for Academic Athletes Consulting LLC, Sep–Nov 2026. Shared with permission.

## What's in this repo

| File | What it does |
| --- | --- |
| `index.html` | The case study page: the problem, how an opening is counted, what was built, the results. |
| `src/roster-parser.js` | Runs inside a school's roster page and counts players by class (Fr/So/Jr/Sr/Gr) and position (G/F/C). Handles the three main college athletics site platforms, with fallbacks for custom layouts. |
| `src/coach-sweep.js` | Compares each school's live staff page with the database and decides which changes are safe to apply: new coaches, departed coaches, corrected emails. |
| `test/coach-sweep.test.js` | Tests for the sweep's safety rules. Run with `node --test`. |
| `platform/` | The full production front end of the live site (see below). Code © Austin Brinker, built for Academic Athletes under exclusive license. Shown for review; no license to reuse is granted. |

### `platform/`: the live product

| File | What it is |
| --- | --- |
| `index.html` | The family app: player profile, match engine, My list, Explore, roster openings, coach contacts, player card, Activity feed. |
| `data-layer.js` | Loads schools, openings and coach contacts from Supabase and shapes them for the app. |
| `athletic.js` | Athletic tier engine: rates a player from 5 (high-major D1) to 1 (developmental), using height norms measured from 103 college rosters (1,567 players). |
| `auth.html` | Sign-up and sign-in for families and coaches, including coach invite links. |
| `coach.html` | The coach side: athlete search, watchlist, in-app messages, staff admin for invites and approvals. |
| `p.html` | Public share page for a player's profile (token-based). |
| `admin.html`, `client.html`, `insights.html` | Staff tools: the War Room dashboard, the Client Vault, and a 2027 recruiting insights page. |
| `logos.js` | Vetted map of 1,020 school marks, with a takedown process. |
| `config.js` | Public Supabase URL and anon key. Access is enforced by row-level security in Postgres, not by hiding the key. |

Database rules (row-level security policies and RPC functions), payment webhooks and all member data stay in Supabase and Stripe. They are not in this repo.

## How it works

**1. Read every roster.** Each school's roster page is loaded in a real browser and `parseRoster` runs on it. School sites run on a few platforms, so the parser tries readers in order and uses the first one that finds players:

1. Sidearm: driven by the academic-year element on each player card.
2. WMT: roster card items with labeled class and position fields.
3. Layout-agnostic: finds every small element whose text is a class year ("Jr.", "R-So", "Graduate Student"), climbs to the smallest box that holds only that player, and reads the position and name inside it.
4. Line scan: a last resort over the page text.

Output per school: total players, a class-by-position count grid, which reader matched, the season shown on the page, and how many players had no listed position.

**2. Turn rosters into openings.** For each school and future class:

- **Floor** = players who will have graduated by then, by position. These spots open for sure.
- **Ceiling** = floor + the school's average yearly roster losses from transfers and departures (from past seasons).
- D1 rosters get a caveat because of the five-seasons-in-five-years eligibility rule, which keeps some seniors around.

Example: UAlbany 2026-27 has 15 players. For the class of 2027, it shows 1–7 openings; for 2028, 5–11.

**3. Keep coach contacts current.** `coach-sweep.js` runs after each staff-page pass. Its rules are built so a bad page can't damage good data:

- Nothing is deleted. Departed coaches are archived and can be restored.
- Departures are only applied when the page clearly parsed: at least 3 staff found, at least half the expected staff, and a head coach present.
- A head coach is only archived when a different head coach was found.
- Only coaching roles are added. Strength staff, trainers, student managers and media roles are skipped.
- Emails are only taken from the page. They are never guessed.

Last full sweep: 1,056 staff pages checked, 1,802 missing coaches added, 538 departed coaches archived, 282 emails corrected, 48 head coach changes caught.

## Why it runs in the browser

Most athletics sites render rosters with JavaScript and block plain server requests. Running in a real browser gets the same page a visitor sees. Progress is saved every few schools, so a dropped connection costs one batch, not the run.

## Stack

Static HTML and JavaScript on Vercel, Supabase (Postgres, auth, row-level security, RPC functions), Stripe, and the browser-based pipeline above. I used Claude as a pair programmer for writing and debugging code, and I directed and reviewed every change that shipped.
