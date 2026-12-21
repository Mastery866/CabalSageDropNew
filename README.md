# Unique drop tracker

Import the #unique-drops text from Discord, rank players, price items, and spot big drops.
Built with React and Tailwind (loaded from a CDN, so there is nothing to build) and a small Node server with no dependencies.

## Run it

You need Node 18 or newer.

```
node server.js
```

Open http://localhost:3000. Everyone who opens the site sees the same drops, prices and settings.

| Setting | How |
| --- | --- |
| Port | `PORT=8080 node server.js` |
| Keep more or fewer backups | `BACKUP_KEEP=60 node server.js` (default 30) |
| Save to Supabase | `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` (see below) |
| Use a mounted disk | `DATA_DIR=/var/data` |
| Lock changes | `ADMIN_TOKEN=yourSecret node server.js`, then enter the same token in the **Setup** tab. Reading stays open. |

Without `ADMIN_TOKEN`, anyone who can reach the site can change the data, including clearing it. Set one before putting it on the internet.

## What the site does

- **Opens on today.** A plain visit filters to the current UTC day. Pick **All days** (or press Reset) to see everything; links you copy keep whatever you chose.
- **Today so far.** A band at the top: drops today, top finder, biggest drop and a countdown to the UTC reset.
- **Quick search.** `Ctrl+K` (or `/`) jumps to any player, item, map or page.
- **Items.** Every item has a page (click any item): price, total drops, best map, top finders, first and last find, drops per day and **price over time**. Hovering an item anywhere shows a small preview card. The Items tab lists them all.
- **Prices: On / Off (hide prices for newbies).** A button in the top bar (and in **More** on a phone) hides every price for the person who presses it. The choice is saved in that visitor's own browser (localStorage) and affects only them. In **Setup > Prices for new visitors** the owner picks what a first-time visitor sees (shown or hidden; new installs start with prices shown). A visitor who has pressed the button keeps their own choice. With prices off, these are all hidden: price and value columns, value totals, price and value charts, the Today strip value, big-drop alerts and the big-drop celebration, BIG tags and the Big hitter badge, the item price history, prices in the search box, the "Copy for Discord" text, the copied one-line texts, the CSV exports (the price columns are left out) and the share images. Rankings still follow value behind the scenes and say so ("Ranked by value", with a short note). The rarity glow stays. The backup file always keeps every price. The Prices tab is only offered to editors while prices are off. This hides prices on the page; it is not a secret, because the price list is still part of the site data. The link in the address bar and the default of showing today are not affected.
- **When drops are found.** A 24-bar chart of the busiest hours, drawn in the **visitor's own time zone** (the zone name is shown on the chart), so a player in Manila and a player in New York each see their own clock. It is on the Insights tab (follows the filters), inside every map on the Maps tab (follows the filters, so pick All days for a bigger sample), and on every item page (all time). It only shows when players *logged* drops, not a better chance of one dropping, and says so. It appears once there are at least 20 drops with a recorded time; below that it says "Not enough data yet". Drops with no recorded time are left out and the chart says how many. It reads only the clock, never the date, so a time-zone shift moves a drop to another hour and never splits it across days. Summer time is applied per drop, for the day it happened.
- **Rarity colours.** A gold, purple or blue glow around item icons. Rarity follows the price list (top 20% Legendary, next 25% Epic, next 30% Rare); with no prices it follows how rarely an item drops. Items at or above the big drop alert are always Legendary.
- **Price history.** Every price change made in the Prices tab is recorded (in the settings, so it is part of backups).
- **Seasons.** Weekly (Monday to Sunday) or monthly leaderboards in UTC. When a season ends, an editor's browser saves its winners once, so later price edits do not rewrite them. Viewers see saved winners; seasons from before this version are worked out from the current drops and prices.
- **Hall of fame.** Biggest drop, most drops in a day, longest streak, busiest day, most different items, and the first finder of every item. Player profiles show badges such as "10 drops in a day" (the tiers are listed at the bottom of the Hall of fame).
- **Big drop celebration.** When a big drop is added while someone has the page open, a gold animation and a toast appear ("Lyka just found Astral Bikecard - QW7"). Preview it in Setup. Old days, your own imports and saved copies never trigger it.
- **Phone.** A bottom bar (Players, Drops, Items, Maps, More), and a sticky strip under the top bar showing the active filters.
- **Polish.** Compact or comfortable tables, a copy button on every table row, and keyboard shortcuts (press `?`).

## Free hosting that sleeps (Render)

On Render's free plan the site sleeps after about 15 minutes without visitors, and the first request can take 30 to 50 seconds. A sleeping server cannot show anything itself, so:

- **Returning visitors** get the page straight away. A service worker (`sw.js`) keeps the page files in the browser, and the last data is kept too. They see their saved copy with a "waking up the server" notice, then it fills in when the server answers.
- **First-ever visits** still wait for the host, because nothing is saved yet. To avoid that, ping `https://your-site/healthz` every 10 minutes with a free monitor such as UptimeRobot or cron-job.org. That keeps the service awake.

## Tests

`node --test` runs the tests for the seasons, records, badges, rarity, price history, search and "when drops are found" (hours in the visitor's time zone) logic.

## Protection against losing data

- **Confirmation.** Replace all data, Clear all data and Restore from file each show how many saved drops would be removed and ask you to type a word (REPLACE, CLEAR, RESTORE). Add to my data never removes anything.
- **Automatic backups.** Before the server replaces or clears drops it saves everything to `data/backups/backup-<time>-<replace|clear>.json`. The newest 30 are kept. These files are in the same format as Setup > Save backup, so **Setup > Restore from file** loads them. If a backup cannot be written, the change is refused.
- **Server check.** Even if something calls the API directly, a replace or clear that would remove saved drops is refused (HTTP 409) unless the request has `"force": true`.
- **Damaged data files.** If `data/drops.json`, `prices.json` or `config.json` exists but cannot be read, the server will not start and leaves the file alone. Fix it or copy a backup over it. A missing file is fine (first run).

### Keep your data on Render (free plan)

Render's free plan wipes the disk on every restart, deploy and after the site sleeps, so `data/` is lost. Keep the data in a free Supabase database instead. The server then reads it at start and saves every change to it, so nothing is lost on restart.

1. Create a project at https://supabase.com (free).
2. Open **SQL Editor**, paste the contents of `supabase-setup.sql` and run it.
3. Open **Project Settings > API** and copy the **Project URL** and the **service_role** key (keep this key secret; never put it in the page or in GitHub).
4. In Render, open your service > **Environment** and add:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | the Project URL, for example `https://abcd1234.supabase.co` |
| `SUPABASE_SERVICE_KEY` | the service_role key |
| `ADMIN_TOKEN` | a password only you know (you enter it in the Setup tab) |

5. Save. Render redeploys. The log should say `data: Supabase table "tracker_data"`.
6. Open the site and import your drops again (or use Setup > Restore from file if you kept a backup).

If the database cannot be reached at start, the server stops instead of starting empty, so it can never overwrite saved data with nothing. Automatic backups (taken before a replace or clear) are kept in the same table; the newest 10 are kept (`BACKUP_KEEP`). To sleep less often, point a free monitor such as UptimeRobot at `/healthz`.

On a paid Render plan you can instead attach a Disk and set `DATA_DIR` to its mount path (for example `/var/data`).

### Deploying without losing data

Uploading new files never touches your data when you use Supabase. Without it, the `data/` folder is your live data: do not overwrite it, and on a host with a temporary disk download **Setup > Save backup** regularly.

## Time zone (UTC)

The game resets its day at UTC midnight, so the site shows every day and time in UTC, for every visitor. Today, Yesterday and Last 7 days follow UTC too.

The one exception is the **When drops are found** chart, which converts those UTC times to each visitor's own time zone. Discord shows times in the time zone of whoever copies the channel. In **Setup > Time zone** set the zone your pastes are in (the Philippines is 8). New pastes are converted to UTC when you add them.

Drops saved before this change are still in the old zone. In **Setup > Time zone**, press **Convert saved drops to UTC** once. A backup is taken first. Pasting the same Discord text again afterwards is still recognised as already saved. The "Last updated" time is an exact moment, so it shows correctly in each visitor's own zone.

## Share image

Open a player in the Players tab (or their profile) and press **Create image**. The site draws a card in its own look (art banner, stat tiles, every item with its icon, quantity and value, and a total) and shows it in a window with **Copy image** (then paste into Discord with Ctrl+V), **Download PNG**, and **Share** on phones. The card follows the filters you have set, or covers all time from the profile page. It needs the icons in `assets/icons/` and the fonts the page already loads.

## Top 10 image and Farm guide

- **Top 10 image:** on the Players tab, **Top 10 image** draws the top players for the current filters as one card (medal, avatar, name, their three most common items as icons, a share bar and the value, plus a total). Copy it into Discord or download it.
- **Farm:** pick an item to see which maps it dropped on, ranked. "Seen" is how many times it dropped there, "Of item" is that map's share of all drops of the item, and "Of map" is how much of that map's unique drops were this item. It also marks a Top pick and Best odds, shows who found it, and the UTC hours it tends to drop. It uses only logged unique drops, not kill counts, so it is a guide that improves as more drops are logged. Click a map row to open it: who found the item there and how many each (all players, with a Show all toggle), per-day chart, the latest drops, what else drops on that map, and the value found there. Best odds weighs how many drops were logged, so a tiny map cannot win on luck. The choice is saved in the link (`#farm?farm=Item`).

## Pages

- **Players:** ranking, podium, per-player item tables, Copy for Discord, and **View profile**.
- **Player profile:** a player's whole history: totals, best drop, favorite maps, a drops-over-time chart, best drops and a paged history. Link it with the address bar (`...?profile=...`).
- **Maps:** every map with its drops, how many players farm it, who farms there and what drops there. Open a map for the detail, or filter the site to it.
- **Compare:** last 7 days (or a Mon-Sun week) against the one before it: drops, value, active players, a day-by-day chart, top players with rank change, top items and maps. It uses all drops and ignores the filter bar.
- **Item icons:** put a 96x96 PNG in `assets/icons/` named after the item (lowercase, letters and numbers only, words joined by hyphens, apostrophes removed). Example: `Mazel's Soul Shard` is `mazels-soul-shard.png`. Items without a file show a coloured letter tile. A "1-slot" or "2-slot" ending shares the base item's icon with a small number badge.

## What visitors see

- **Last updated** is shown in the visitor's own time zone (a Philippines visitor sees GMT+8). The server stores the time in `data/meta.json`.
- **Auto refresh.** Open pages check the server every 20 seconds and when the tab comes back into view. New drops appear in place and a message says how many were added.
- **Quiet page updates.** When you upload new `index.html`, `app.js`, `core.js` or `store.js`, open pages notice and reload themselves at a calm moment (tab hidden, 30 seconds without activity, or when switching tabs). Filters and the tab are kept in the address bar, so the view comes back the same. Visitors who still have a page open from *before* this version need one manual refresh.
- **Share link.** Every filter lives in the address bar. Use Copy link in the filter bar.
- **Copy for Discord.** Open a player in the Players tab. It copies their drops for the current filters as bold headings plus an aligned table.

## Put it in Discord

Post your site's address in a channel (for example next to #unique-drops). People open it in their browser.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The page and its styles (Cabal Sage look). Loads React, Tailwind and Google Fonts from a CDN. |
| `assets/` | `logo.png` (crest) and `bg.webp` (page background art), served by `server.js`. |
| `supabase-setup.sql` | One-time table setup for Supabase storage. |
| `app.js` | The React interface. |
| `store.js` | Saves data: to this server when it is running, otherwise to the browser. |
| `core.js` | Reads the Discord text, merges drops, works out values and alerts. Also used by the server. |
| `server.js` | Serves the page and a small API. |
| `data/drops.json` | All drops. Created on the first import. |
| `data/backups/` | Automatic snapshots taken before a replace or clear. |
| `data/prices.json` | Item prices in Alz. |
| `data/config.json` | Currency name and the big drop alert amount. |

The JSON files are plain text. You can back them up, edit them while the server is stopped, or use **Setup > Save backup** to export everything as one file and **Restore from file** to load it again.

## API

All JSON.

| Call | What it does |
| --- | --- |
| `GET /api/state` | `{rev, sample, drops, prices, config}` |
| `POST /api/drops` | `{mode: "add" \| "replace" \| "clear", force?: true, drops: [...]}`. `replace` and `clear` return 409 if they would remove saved drops and `force` is not `true`. |
| `PUT /api/prices` | `{prices: {"Item name": 5000000}}` |
| `PUT /api/config` | `{config: {currency: "Alz", alertThreshold: 20000000}}` |

Changes send the header `x-admin-token` when `ADMIN_TOKEN` is set.

A drop looks like `{player, tag, item, map, date: "2026-12-18", minutes: 744, time: "12:24 PM", key}`.

## Dungeon map icons
Dungeon entry images live in `assets/maps/<slug>.png` (slug = map name in lowercase with dashes, e.g. `devils-tower-part1.png`).
Names are matched loosely (case, apostrophes, "Lv.", text in parentheses), so "Devil's Tower Part 1" finds `devils-tower-part1.png`.
To add a map: drop a PNG in `assets/maps/` and add its slug to `MAP_SLUGS` in `app.js`. Maps without an image show a pin tile.
