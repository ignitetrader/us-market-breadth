// Opens every page of the site on a desktop and a phone screen and reports anything broken.
// Usage: node audit/pages.js <base url> <output dir>     (needs playwright and Chrome). Add ?m=in to the url for the India pages:
// those are also checked for wording that only fits the US (S&P 500, SPY, dollar prices, ...).
const path = require('path'), fs = require('fs'), cp = require('child_process');
let pw; try { pw = require('playwright'); } catch { pw = require(path.join(cp.execSync('npm root -g').toString().trim(), 'playwright')); }
const base = process.argv[2] || 'https://ignitetrader.github.io/us-market-breadth/', out = process.argv[3] || '/tmp/site-audit';
const SIZES = {desktop: {width: 1440, height: 900}, phone: {width: 390, height: 844}};
const BAD = /\b(NaN|undefined|Infinity|Invalid Date)\b|\[object |\$\{|(?<![\w])null(?![\w])/;
const US_ONLY = /[?&]m=in\b/.test(base) ? /S&P|Nasdaq(?! 100 \(US)|NYSE|NASDAQ|\bSPY\b|\bQQQ\b|\bRSP\b|Russell|NYMO|NAMO|US stocks|NVDA|AAPL|\$\d/ : null;
(async () => {
  fs.mkdirSync(out, {recursive: true});
  const proxy = process.env.HTTPS_PROXY && !/localhost|127\.0\.0\.1/.test(base) ? {server: process.env.HTTPS_PROXY} : undefined;
  const b = await pw.chromium.launch({executablePath: ['/usr/bin/google-chrome', '/usr/bin/chromium'].find(fs.existsSync), proxy});
  const issues = [], links = new Set(), add = (where, what) => issues.push({where, what});
  await Promise.all(Object.entries(SIZES).map(async ([size, viewport]) => {
    const page = await (await b.newContext({viewport, ignoreHTTPSErrors: !!proxy})).newPage();
    let at = 'load';
    page.on('pageerror', e => add(`${size} ${at}`, 'script error: ' + e.message));
    page.on('console', m => m.type() === 'error' && add(`${size} ${at}`, 'console: ' + m.text().slice(0, 200)));
    page.on('response', r => r.status() >= 400 && add(`${size} ${at}`, `HTTP ${r.status()} ${r.url().slice(0, 150)}`));
    await page.goto(base, {waitUntil: 'networkidle', timeout: 90000});
    const nav = await page.$$eval('.snav a[href^="#"]', a => a.map(x => x.getAttribute('href').slice(1)));
    if (nav.length < 15) add(size, `only ${nav.length} sidebar links`);
    for (const id of nav.filter(x => x !== 'all')) {
      at = id;
      await page.evaluate(h => { location.hash = h; }, id); await page.waitForTimeout(350);
      const r = await page.evaluate(({bad, us}) => {
        const re = new RegExp(bad), ru = us && new RegExp(us), foreign = [], vis = e => e.checkVisibility(), W = document.documentElement.clientWidth;
        const secs = [...document.querySelectorAll('section.band')].filter(vis);
        const text = [], wide = [], empty = [];
        for (const s of secs) {
          const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); let n;
          while ((n = w.nextNode())) { if (ru && ru.test(n.data) && vis(n.parentElement) && !n.parentElement.closest('#education, #news, script, style')) foreign.push(n.data.trim().slice(0, 110));
            if (re.test(n.data) && vis(n.parentElement) && !/^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) text.push(n.parentElement.outerHTML.slice(0, 160)); }
          for (const e of s.querySelectorAll('[d],[points],[x],[y],[width],[height]')) for (const a of ['d', 'points', 'x', 'y', 'width', 'height']) if (/NaN|undefined/.test(e.getAttribute(a) || '')) text.push(`<${e.tagName} ${a}=NaN> in #${s.id}`);
          for (const t of s.querySelectorAll('tbody')) if (vis(t) && !t.rows.length) empty.push(t.id || t.closest('[id]')?.id);
        }
        if (document.documentElement.scrollWidth > W + 1)
          for (const e of document.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.right > W + 1 && vis(e)) { let p = e.parentElement, clip = false; for (; p; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowX)) { clip = true; break; } if (!clip) wide.push(`${e.tagName}.${e.className}`.slice(0, 80)); } }
        return {secs: secs.map(s => s.id), chars: secs.reduce((a, s) => a + s.innerText.length, 0), text: [...new Set(text)].slice(0, 5), foreign: [...new Set(foreign)].slice(0, 12), wide: [...new Set(wide)].slice(0, 5), over: document.documentElement.scrollWidth - W, empty,
          anchors: [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href').slice(1)),
          ext: secs.flatMap(s => [...s.querySelectorAll('a[href^="http"]')].map(a => a.href))};
      }, {bad: BAD.source, us: US_ONLY?.source});
      r.foreign.forEach(t => add(`${size} ${id}`, 'US wording on the India site: ' + t));
      const spill = await page.evaluate(() => [...document.querySelectorAll('section.band *')].filter(e => !e.children.length && e.textContent.trim() && e.clientWidth && e.scrollWidth > e.clientWidth + 4 && e.checkVisibility() && getComputedStyle(e).overflowX === 'visible' && getComputedStyle(e).display !== 'inline' && !e.closest('svg')).slice(0, 5).map(e => `"${e.textContent.trim().slice(0, 40)}" (${e.tagName}.${e.className}) ${e.scrollWidth}px in ${e.clientWidth}px`));
      spill.forEach(t => add(`${size} ${id}`, 'text spills out of its box: ' + t));
      if (!r.secs.length || r.chars < 150) add(`${size} ${id}`, `page looks empty (${r.chars} characters, sections: ${r.secs})`);
      r.text.forEach(t => add(`${size} ${id}`, 'broken value: ' + t));
      if (r.over > 1) add(`${size} ${id}`, `page is ${r.over}px too wide: ${r.wide.join(', ')}`);
      r.empty.forEach(t => add(`${size} ${id}`, `empty table #${t}`));
      r.ext.forEach(u => links.add(u));
      await page.screenshot({path: path.join(out, `${size}-${id}.png`), fullPage: true});
      // Press every view switch and filter that changes the page only, and watch for errors.
      const n = await page.$$eval('section.band', s => { let n = 0; s.filter(x => x.checkVisibility()).forEach(x => x.querySelectorAll('button[aria-pressed],button[role=tab],[role=tablist] button,.seg button').forEach(b => { if (b.checkVisibility()) b.dataset.audit = n++; })); return n; });
      for (let i = 0; i < n; i++) {
        at = `${id} button ${i}`;
        const label = await page.evaluate(i => { const b = document.querySelector(`[data-audit="${i}"]`); if (!b || !b.isConnected) return null; b.click(); return b.innerText; }, i);
        if (label === null) continue;
        await page.waitForTimeout(40);
        const t = await page.evaluate(bad => { const re = new RegExp(bad); return [...document.querySelectorAll('section.band')].filter(s => s.checkVisibility()).map(s => s.innerText.split('\n').find(l => re.test(l))).filter(Boolean)[0]; }, BAD.source);
        if (t) add(`${size} ${id}, after "${label}"`, 'broken value: ' + t.slice(0, 120));
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (over > 1 && r.over <= 1) add(`${size} ${id}, after "${label}"`, `page is ${over}px too wide`);
      }
      await page.evaluate(() => document.querySelectorAll('[data-audit]').forEach(b => delete b.dataset.audit));
      if (size === 'desktop') {
        const ids = new Set(await page.$$eval('[id]', e => e.map(x => x.id)));
        new Set(r.anchors).forEach(a => { if (a && a !== 'all' && !ids.has(a) && !ids.has(a.split(/[/?=]/)[0])) add(`desktop ${id}`, 'link to a missing section: #' + a); });
      }
      console.error(size, id, n, 'buttons');
    }
  }));
  await b.close();
  const seen = new Map(); issues.forEach(i => { const k = i.where + i.what; seen.set(k, {...i, times: (seen.get(k)?.times || 0) + 1}); });
  const res = {base, at: new Date().toISOString(), issues: [...seen.values()], links: [...links]};
  fs.writeFileSync(path.join(out, 'pages.json'), JSON.stringify(res, null, 1));
  console.log(`${res.issues.length} page issues, ${links.size} outside links`); res.issues.slice(0, 60).forEach(i => console.log(`- ${i.where}: ${i.what}`));
})();
