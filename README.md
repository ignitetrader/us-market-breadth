# Breadth Pulse: a US market breadth dashboard

A free, static website that tracks how many US stocks are joining the market's move. Sections are ordered by importance, starting with a plain-English verdict, and each one has a "How to read this" guide. It shows a daily breadth score, new highs vs new lows, how many stocks sit above their moving averages, which industries cluster at new highs, a momentum scanner, a near-highs list, a relative-strength (RS) rating and a position sizer.

## One page, grouped sidebar

Everything lives on one page. The left sidebar has 17 items in five groups; clicking one shows only that section ("All sections" shows the whole page). Old links such as `#r-top` or `#h-30` still jump to the right place.

* **Today**
  * **Start here (Verdict)**: drawn by `site/verdict.js`: a bias gauge with suggested exposure, the nine checks as tiles (select one for the full explanation), event warnings, a **Heavyweights** map (every stock averaging $5B+ a day over 10 sessions, sized by dollars traded and coloured by its long or short verdict; select one for details), and today's changes with 60-session traces.
  * **Trade ideas**: five cards, A+, A, B, C and D, grading every liquid mega cap by the Sweaty Palms guide (price against the 9/21-day EMA and the 50/200-day averages, plus heavy-volume up days), each name with a long/short verdict.
  * **Events & news**: Fed decisions, major data releases, holidays and earnings for the next 10 trading days.
* **Market health**: market breadth today (S&P 500, Nasdaq 100 and Russell 2000 index cards; click one to see breadth for that index's own stocks; new highs vs lows, advance vs decline and Weinstein stage analysis; momentum breadth: up vs down from the open, up vs down on 2x volume, up vs down 4%), indexes & VIX, and a breadth table & charts (last 10/30 sessions: up/down 4.5%+ today, up/down 20%+ in 5 days, stocks above/below the 20- and 50-day, colour-coded against the past year; charts of stocks above the 20 and 50 DMA and % above both with 80/50/20 lines).
* **Where the money is**: sectors (with the plain-language rotation read), leading industry groups (top 7 and the strongest stocks in each) and ETFs (holdings by RS, plus commodities, bonds, dollar and bitcoin).
* **Find trades**: **Pullback watchlist** (`site/chase.js`: leaders split into buy zone, close, extended and below the 20-day, plus a one-stock check before you buy); and the stock screener with six presets: RS leaders, near highs, momentum, liquid mega caps (industry rank and long/short verdict), momentum bursts (bullish / bearish, 2LYNCH score, next-day plan) and setups (daily tight / pullback and weekly "3 weeks tight").
* **Tools**: position sizer, trade journal (browser-only, R multiples, expectancy, CSV import/export), **Education** (a library of articles, videos, PDFs and notes you add, edit and delete on the site; with a GitHub token it saves to `site/data/education.json` and PDFs to `site/edu/` in your repo), and routine, glossary & data notes.
* Every section opens with a one-line takeaway (green = supportive, grey = mixed, red = caution) and a "data as of" stamp that turns red when the data is 2+ sessions old.

## A daily routine with this site

1. **After the close (10 min):** read the Verdict (exposure and what changed), check Events ahead, then Trade ideas. Note the 1 to 3 setups and log the plan in the journal.
2. **Before the open:** set price alerts at each idea's entry (TradingView). Skip any idea with earnings or a high-impact release before the trigger.
3. **After the open:** wait about 30 minutes, then act only if a stock breaks its entry with good volume and hasn't already run 60% of its ATR. Never chase a missed entry.
4. **Managing trades:** staged stops, sell a third at 2R, trail the rest under the 10-day average. Close the trade in the journal.
5. **Weekly (Sunday):** review the journal (expectancy, losses over 1R, which setups and grades work), Where the money is (leading groups) and the Liquid mega caps list.

## How it is built

```
            ┌───────────────── GitHub Actions (cron) ─────────────────┐
 Wikipedia  │  pipeline/build_data.py                                 │
 S&P 1500 ──┼─▶ universe + sectors ─┐                                 │
 Yahoo      │                       ├─▶ metrics ─▶ site/data/us.json  │──▶ GitHub Pages
 (yfinance)─┼─▶ 2y daily OHLCV ─────┘                                 │     (static site)
            └─────────────────────────────────────────────────────────┘
                                         browser: index.html + app.js read the JSON,
                                         draw SVG charts, filter/sort tables, copy CSV
```

* **Data job** (`pipeline/build_data.py`, Python + pandas): downloads ~2 years of daily prices, drops illiquid names (median 50-day dollar volume < $20M) and computes everything once. The output is a single JSON file (~200–500 KB).
* **Front end** (`site/`): plain HTML, CSS and JavaScript, no framework and no build step. Charts are hand-drawn SVG. All filters run in the browser, so the site needs no server.
* **Schedule and hosting** (`.github/workflows/update-data.yml`): runs every 30 minutes during market hours (at :07 and :37) plus once after the close and deploys to GitHub Pages. GitHub runs scheduled jobs on a best-effort basis: they can start late or be skipped when GitHub is busy, and the header badge turns amber ("Not refreshing") when that happens. Only the after-close and manual runs commit the JSON, so the repository stays small. If the free data source fails, the last good file stays live.

## Extra data: earnings, economic calendar, news, put/call, distribution days

`pipeline/extras.py` adds these. Each one is optional and fails soft: if a source is down or has no key, its panel says so and the rest of the site still works.

| Data | Source | Key needed? | How to turn it on |
|---|---|---|---|
| Distribution days (S&P 500, Nasdaq) | Computed from index price + volume (Yahoo) | No | Always on |
| Earnings dates | Finnhub earnings calendar; falls back to Nasdaq's public calendar | Free Finnhub key recommended | Sign up at finnhub.io, add secret `FINNHUB_KEY` |
| Market news | Finnhub general news | Free Finnhub key | Same `FINNHUB_KEY` |
| Economic calendar (CPI, jobs, GDP, PCE, PPI, retail sales, JOLTS) | Published BLS and Census dates, BEA schedule, plus FRED when it has them | Nothing; FRED key optional | Update `SCHEDULED` in `pipeline/extras.py` once a year |
| Fed rate decisions (FOMC) | Official Fed meeting calendar, built into `pipeline/extras.py` (`FOMC_DECISIONS`) | None | Update the list once a year from federalreserve.gov/monetarypolicy/fomccalendars.htm |
| Put/call ratios | Cboe daily market statistics page | No (unofficial, may break) | Always on |

Add keys under **Settings > Secrets and variables > Actions > New repository secret**. Locally, run `export FINNHUB_KEY=... FRED_KEY=...` before `build_data.py`. Keys stay in the data job and never reach the browser.

## Run it locally

```bash
pip install -r pipeline/requirements.txt

# Offline demo with synthetic prices (no network needed)
python pipeline/build_data.py --demo

# Real data, free sources: all US stocks over $1B (default), or S&P 500 / 900 / 1500
python pipeline/build_data.py --universe us_all --min-cap 1000000000
python pipeline/build_data.py --universe sp1500

# Serve the site
cd site && python -m http.server 8000   # open http://localhost:8000
```

Opening `index.html` straight from disk won't work, because browsers block `fetch()` on `file://`. Use the small server above.

## Deploy for free (GitHub Pages)

1. Create a GitHub repository and push this folder to `main`.
2. In the repository, go to **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Go to **Actions > Update data and deploy** and click **Run workflow**. The site is published at `https://<you>.github.io/<repo>/`.

Cloudflare Pages or Netlify work the same way: point them at `site/` and run the Python job with their scheduled builds or a GitHub Action.

## Reliable 30-minute updates (cron-job.org)

GitHub's own schedule is best-effort and on some repos never fires. A free outside timer can start the workflow instead:

1. **Make a token.** GitHub > Settings > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token. Repository access: only this repo. Permissions: Actions = Read and write. Copy the token.
2. **Create the timer.** Sign up at cron-job.org, then Create cronjob:
   * URL: `https://api.github.com/repos/OWNER/REPO/actions/workflows/update-data.yml/dispatches`
   * Schedule: Custom, time zone America/New_York, days Mon-Fri, hours 9-15, minutes 7 and 37 (plus 16:07 for the close).
   * Advanced: method POST, headers `Accept: application/vnd.github+json`, `Authorization: Bearer YOUR_TOKEN`, `X-GitHub-Api-Version: 2022-11-28`, request body `{"ref":"main","inputs":{"intraday":"true"}}`.
3. **Add the end-of-day job.** Same settings, at 16:50 Mon-Fri, with body `{"ref":"main"}` so the day's final data is committed.
4. **Test it.** Use "Test run" in cron-job.org. A 204 response means GitHub accepted it, and a new run appears in the Actions tab.

## What each number means

| Metric | Definition |
|---|---|
| Breadth score (0–100) | Average of: % above 20-day MA, % above 50-day MA, % above 200-day MA, 10-day average share of advancers, 5-day average share of 1-month new highs among highs+lows |
| Regime | 65+ broad strength · 50–64 constructive · 35–49 mixed · below 35 broad weakness |
| New high / low (1M, 6M, 52W) | Today's intraday high (low) is above (below) the highest high (lowest low) of the prior 21 / 126 / 252 sessions |
| Verdict | Nine rule-based checks (score, % above 200d, McClellan, 52w highs vs lows, S&P 500 trend, equal-weight vs cap-weight, distribution days, VIX, 10-day momentum-burst ratio) scored green/grey/red and averaged (0 = all bearish, 2 = all bullish) into a two-sided market bias: Long bias / Lean long / Two-sided / Lean short / Short bias. It sets separate Long and Short exposure and the size label on every stock verdict (full size with the bias, half or small against it). Washed-out or stretched markets cap the side that would be chasing. Stock verdicts are symmetric: Buy setup, Short setup, Short watch, Wait, Avoid. The screener has a Short setups preset |
| Market Monitor | Stockbee-style: stocks up/down 4%+ on higher volume each day, 5- and 10-day up/down ratios (above 2 = breakouts working, below 0.5 = breakdowns working), up/down 25% in a quarter and a month, up/down 50% in a month, up/down 13% in 34 days, % above the 40-day average |
| Momentum burst | Close up (down) 4%+ on higher volume than the day before, 100k+ shares, closing in the top (bottom) 30% of the range; scored on 2LYNCH proxies (not up 2 days, linear move or flat base, young move, prior day down or narrow, tight base on drying volume, close near the high); TI65 = 7-day / 65-day average price |
| Stage analysis | 30-week (150-day) average and its 20-day slope: 1 = above a falling average, 2 = above a rising one, 3 = below a rising one, 4 = below a falling one. Shown under Market breadth as a split bar, a history chart (% of stocks per stage) and a sortable sector table with a health label; each stock carries `stg` (1–4) and `ix` (index membership: s/n/r) |
| Up from open | Close (or latest price) above today's open |
| Up on volume | Up on the day with volume at least 2x the 50-day average (and 100k+ shares) |
| A/D line | Cumulative sum of advancers minus decliners |
| McClellan oscillator | 19-day EMA minus 39-day EMA of ratio-adjusted net advances (1000 × (adv−dec)/(adv+dec)) |
| Indexes | S&P 500, Nasdaq, Russell 2000, RSP, SPY, VIX from Yahoo: last, returns, % off 52w high, above 50d/200d |
| Sector scoreboard | Per GICS sector: % above 50d/200d, median 1M and 3M return, % at 3M high, median RS |
| Universe | `--universe us_all` (default): every US-listed common stock with market cap ≥ `--min-cap` ($1B), plus recent IPOs whose market cap isn't published yet, from Nasdaq's public screener, using Nasdaq's sector/industry names; falls back to the S&P 1500 (Wikipedia, GICS) if the screener fails. Then stocks trading under $20M a day are dropped |
| Missing stocks | `pipeline/universe_fill.py`: about once a day the list is compared with the official symbol directory (nasdaqtrader.com). Liquid stocks it lacks, such as new listings while Nasdaq's screener is down, are added with market cap and industry from Yahoo, and funds are removed |
| ETFs | `pipeline/etfs.py`: 49 broad, sector, industry, commodity, bond and crypto ETFs (SPY, QQQ, SMH, IGV, XBI, KRE, ITA, XHB, IYT, XRT, XOP, GDX, IBIT…): returns 1D to YTD, 3M return vs SPY, % off high, trend vs 20/50/200d, RS rank among the ETFs. Edit `ETF_GROUPS` to change the list |
| ETF holdings | Full daily holdings for State Street SPDR funds (SPY, XLK…XLU, XBI, KRE, XOP, XHB, XRT…) from ssga.com; top 10 holdings from Yahoo for other issuers. Shown in the ETF section's "Stocks by RS" view, sorted by RS and coloured by freshest high |
| Group score (rotation view) | Per industry with 5+ stocks, percentile rank across groups of: median 1M return, median 3M return, % above 50d, % within 5% of 52w high, % in the top 20% of all stocks by 3M return; averaged ×100. Scored weekly for 13 weeks |
| Extended / buy zone | Extended: price more than 2 ADR above the 10-day average or 3 ADR above the 20-day; the verdict becomes Wait. Buy zone: 0.5 ADR below the 20-day to 0.5 ADR above the 10-day. Don't pay above: entry + 60% of ATR, or the extended price if lower. Shorts mirror it: flushed = more than 2 ADR below the 10-day or 3 ADR below the 20-day (verdict becomes Short watch), short zone = bounced to the falling 10/20-day averages. The page opens on the side the market bias favours. Market stretched: NYMO 60+ or 80%+ of stocks above the 20-day (a note only; it does not change size) |
| Setups | Daily tight: 10-day range < 8%, above rising 50d, within 15% of 52w high. Pullback: +15% in 3M, above 50d and 200d, down over 5 days, within 3% of 20d avg. Weekly: last 3 weekly closes within 1.5%, above 50d |
| Industry groups | Stocks grouped by GICS sub-industry or sector; bar = share at fresh 3M highs (dark) and 1M highs (light); each ticker chip coloured by the freshest high it made today (52W > 6M > 3M > 1M > none) |
| Distribution day | Index closes down ≥0.2% on higher volume than the prior session; counted over 25 sessions, removed once the index closes 5% above that day |
| Monthly thrust | Stocks up 25%+ over 20 sessions minus stocks down 25%+ |
| Industry clusters | Share of each GICS sub-industry (or sector) at a 3-month high today; groups need 3+ stocks |
| RS rating (1–99) | Percentile rank of 0.4×3-month + 0.2×6-month + 0.2×9-month + 0.2×12-month return. In the spirit of IBD's rating; not their proprietary number |
| Position sizer | Shares = min(account × risk% ÷ per-share risk, account × max-capital% ÷ entry) |

All thresholds are constants at the top of `build_data.py` and in `app.js` (`REG`).

## Data sources: free vs paid

| Need | Free (used here) | Paid / keyed upgrade |
|---|---|---|
| Daily prices, 1,500 stocks | Yahoo Finance via `yfinance`: unofficial, ~15 min delayed, may rate-limit from cloud IPs | Polygon.io (grouped daily bars: whole market in one call), Tiingo, EODHD, Financial Modeling Prep, Alpaca |
| Constituents + sectors | Wikipedia S&P 500/400/600 tables | FMP / EODHD index constituents, Norgate Data |
| Intraday or real-time | None reliable for free | Polygon, Alpaca (SIP feed), IEX Cloud alternatives |
| Survivorship-free history | Not available free | Norgate Data, Sharadar (Nasdaq Data Link) |

To switch providers, replace `load_prices_yahoo()` so it returns the same wide DataFrames (`open/high/low/close/volume`, dates × tickers). Store the API key as a GitHub Actions secret and read it from an environment variable. Never put a key in the front end.

Yahoo's terms restrict data to personal use. If you publish the site publicly or commercially, use a licensed provider.

## Files

```
pipeline/build_data.py      data job (live + --demo)
pipeline/views.py           group scores, money flow by company size, chart setups
pipeline/etfs.py            industry-group ETF list, performance and holdings
pipeline/members.py         S&P 500 / Nasdaq 100 / Russell 2000 members (SPY holdings, Wikipedia, iShares IWM) and their breadth counts
pipeline/extras.py          earnings, economic calendar, news, put/call, distribution days
pipeline/requirements.txt
site/index.html             page structure
site/styles.css             design (light and dark follow the system setting)
site/app.js                 overview view: charts, tables, filters, exports, position sizer
site/views.js               sector rotation and breadth history sections
site/decide.js              decision box, section takeaways, "data as of" stamps
site/ideas.js               "Today's trade ideas": rule-based swing setups with entry, stop, targets and size
site/edu.js                 Education library (saves to the repo through the GitHub API with your token)
site/journal.js             trade journal (browser storage, R multiples, expectancy, CSV import/export)
site/data/us.json           generated data (demo data until the job runs)
.github/workflows/update-data.yml
```

## Ideas for the next version

* An India or other-market page: add a universe loader (for example, NSE indices) and write `data/in.json`.
* A breadth history archive (one JSON per day) for backtesting the regime signal.
* Email or Telegram alerts when the regime changes or a trade idea triggers, sent from the same GitHub Action.
* Intraday relative volume and opening-range checks (needs an intraday data feed; the free daily data can't do this).
* A gap-resistance check (old unfilled gaps just above the entry), which today you still check on the chart.

*Market information only, not investment advice.*

## Reliability

- **Price cache:** the workflow keeps about 3 years of daily prices in the GitHub Actions cache (`pipeline/.cache`, not committed). Each run downloads only the last month and merges it; tickers that Yahoo re-adjusted for a split or dividend, and new tickers, are fetched in full. With no cache (first run, or older than 20 days) it does a full download.
- **Failure alert:** every run writes `site/data/status.json`. If the data build fails, the site keeps the last good data, shows a red "Data update failed" banner with the error, and the run is marked failed (the `alert` job) so GitHub emails you.
- **Fallbacks:** thin partial days from Yahoo are dropped, NaN values become null instead of breaking the file, and ETF holdings fall back to `site/data/etf-holdings-cache.json` when a download is refused.

## Where the money is (Sectors, Industry groups)

`site/money.js` turns the rotation data into one decision flow: a **money map** (risk-on / risk-off from growth vs defensive sectors over 1 month, the 3 sectors money is flowing into and out of, and where to hunt longs and shorts), a **sector rotation table** (each sector placed as Leading, Improving, Weakening or Lagging from its 3-month and 1-month return vs the average stock, with its Stage 2 / Stage 4 split), and a **long / short group board** (the 7 strongest and 7 weakest industry groups with their best candidates and TradingView downloads). The full group explorer stays below it.

## Themes: AI and Agriculture & food

Two pages in the sidebar's *Themes* section (`site/ai.js`), one per basket: **AI** and **Agriculture & food** (fertilizer & crop inputs, farm machinery & irrigation, grain traders & processors, protein & packaged food, farmland, water & distribution). Layers are ranked by a 0–100 strength score: the average rank across layers on median RS, share above the 50-day, and 1M and 3M return vs the market. AI: a hand-picked list of about 150 AI-linked stocks split into six layers (chips, networking & hardware, power & data centres, AI labs & platforms, AI software, robotics & devices), whatever their industry group. Each layer shows its rotation quadrant, 1M and 3M return vs the median stock, share above the 50-day, median RS, setup counts and its stocks. A second view, **RS trend (12M → 1M)**, lists every name with its 12, 6, 3 and 1-month return ranked against all stocks (1–99), the 1M vs 12M change and a trend label (Improving, Steady strong, Mixed, Steady weak, Slipping); click a column to sort. Edit `THEMES` in `ai.js` to change the list; the data job reads the same list and always keeps those tickers (past the $1B cap and liquidity filters), logging any it cannot find as `[ai-watch]`. Chips flag earnings within 2 weeks (orange dot) and IPOs under 3 months. CSV and TradingView downloads. Each page opens with a **decision box**: theme call (Buy the theme / Be selective / Stay away), where to hunt (strongest Leading or Improving layers), top 3 buy setups with entry and stop (or the closest strong names and what they need), watch next (fast RS improvers and Turnaround watch names), avoid / short, and earnings this week. The RS trend view also shows the RS rating, % vs the 50 and 200-day (with the 200-day slope), % off the 52-week high and the verdict reason, with the header row and Stock column frozen. **Turnaround watch** (all pages): a stock weak long term but above its 50-day with a 1M RS of 70+ is no longer called a short watch.

## Rising and falling themes

Page under *Where the money is*. The idea: the money is made when an industry group climbs from the middle of the ranking into the strongest ones, not by sitting in the #1 group (and on the short side, when a group slides from the middle into the weakest).

- The data job (`views.themes`) ranks every group daily for the last 15 sessions and stores, now and 5 sessions ago, the share above the 50-day, the share within 5% of a 26-week and 52-week high, the median RS rating and the median 1-month return (`rotation.themes` in us.json).
- **Leaders vs risers** (the whole page): two short paragraphs written from the data, one table and a one-line view. Leaders = the top 3 today; risers = up to 5 groups that started in the middle and climbed about 8% of the ranking or more in 5 sessions with their stocks confirming. Columns: verdict (two-leg rank read: Improving, Turning up, Holding gains, Steady, Basing, Rolling over, Turning down, Weakening, Mixed), rank 5 sessions ago → now, % above the 50-DMA and near a 26-week high with point changes, median RS, steam check (risers: Accelerating / Holding / Stalling / Faded; leaders: Holding / Slipping). Then the strongest names in the best riser and one short-side line for a top group that is slipping.
- Decision workflow: step 3 lists leading and lagging sectors as separate chip rows; steps 4L/4S show the top and bottom 3 groups with their best stocks; 4L+/4S+ the top 5 leading and lagging ETFs that have qualifying holdings; 5L/5S every liquid mega cap with a buy setup, or a short setup and short watch.
- **ETF themes** (toggle at the top): the same read with one fund per theme (sector and theme ETFs; not broad-market or commodity funds). `etfs.themes` ranks each fund daily on its own 1 and 3-month return, distance from the 50-day and from the 52-week high, plus the share of its holdings above the 50-day and near a 26-week high (`etfThemes` in us.json). Breadth columns, median RS and stock chips come from the holdings. The Decision workflow lists the confirmed rising and falling funds under steps 4L+ and 4S+.

## Decision workflow

`site/flow.js` renders the **Decision workflow** (Today group) as one top-down flow. It opens with **Today's game plan**: size per side, the event gate, the long and short focus and how many setups each side has. Then: 1 market bias → 2 health check (stages, new highs vs lows, % above the 50-day, SPY/QQQ vs their 50 and 200-day; if it disagrees with the bias, halve size) → 3 event gate (high-impact events in the next 3 sessions, earnings) → 4 where the money is (sectors in and out, top and weak theme funds from the ETF board) → 5 themes (the riser, the leader, the slipping group, AI and food theme calls) → a long and a short path: 6 where to hunt (three boxes per side with only the liquid Themes names: Liquid mega caps by industry, AI and Agriculture & food by layer; sub-groups sorted by median RS) → 7 setups to act on (Buy/Short setups among those names only, top 10 per side with Show all, Next up short watches and a TradingView list download, no earnings within 3 days, with entry, stop, risk and shares from the Position sizer scaled by today's size; favoured side first) → 8 execute and journal. The ETFs page opens with a long / short board of theme funds that have US stocks to trade, then a compact table with a Rotation label per fund.

### Sectors and chip colours

* Sectors are rebuilt GICS-style in `pipeline/build_data.py` (`gics_sector`): Nasdaq's own sector field puts Visa and Walmart in Consumer Discretionary and Alphabet and GE in Technology. The sector now comes from the industry, with ticker overrides for large names whose industry label misleads (V/MA → Financials, WMT/COST/PG → Consumer Staples, GOOGL/META/NFLX → Communication Services, GE/UBER → Industrials). Bitcoin miners get their own group under Information Technology.
* Short plans: trade-plan levels are now stored for weak names trading $20M+ a day (was $100M), so short setups are no longer limited to the biggest names.
* Stock chips that carry a trade call use one colour scheme everywhere (workflow, money flow, group board, ETF board, earnings, mega-cap industries, daily setups, sector lists): green = buy setup, purple = short setup, pink = short watch, grey = no setup. The new-highs boards keep their freshness shades (52-week / 6-month / 3-month / 1-month high) with their own legend.
* Recent listings (under a year of prices, e.g. SPCX, ANT) get a provisional RS: their return since listing ranked against every stock's return over the same number of sessions (flag `rsp`; needs 10+ sessions). SPCX is moved from Nasdaq's software label to Aerospace / Industrials.

### NYMO & NAMO (Breadth table & charts page)

* The data job computes ratio-adjusted McClellan oscillators for the NYSE-listed (`nymo`) and Nasdaq-listed (`namo`) stocks of the universe (the exchange comes from a second Nasdaq screener request), plus their summation indexes (`nysi`, `nasi`: running totals).
* The panel at the top of Breadth table & charts gives a **direction now** (next few days: zone, 3-day change, zero-line crosses) and a **next few weeks** call (summation direction, adjusted for overbought / washed-out readings), gauges on a -150..+150 scale with the ±60 / ±80 / -100 levels, divergence checks against the S&P 500 and Nasdaq 100 over the last 40 sessions, three charts (oscillators, summation, price) and a 10-session table. Levels follow artoftrading.net (-60 oversold, -80 extreme fear, -100 rare) and breakpointtrades (sell the first rally into overbought after a sell-off, divergences).
