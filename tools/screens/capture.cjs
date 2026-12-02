// Captures every screen of the app with the built-in sample production, at desktop (1440x900)
// and iPad landscape size, and reports any tab that crashed or threw an error.
// Usage (see tools/screens/README.md):  node tools/screens/capture.cjs <out-dir> [--scale 2] [--url http://localhost:4173/]
// Needs Playwright with Chromium (preinstalled in Claude Code cloud sessions).
const fs = require('fs');
const { chromium, devices } = require('playwright');
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const OUT = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const URL = opt('--url', 'http://localhost:4173/');
const SCALE = Number(opt('--scale', '1'));
if (!OUT) { console.error('Usage: node tools/screens/capture.cjs <out-dir> [--scale 2] [--url ...]'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const TABS = ['screenplay','characters','bible','av','boards','designer','storyboard','breakdown','shots','stripboard','dood','locations','calendar','tasks','paperwork','budget','gear','docs','contacts','funding','expenses','licenses','callsheets','sides','festivals','presskit','social','distribution','reference','reports','setup'];
const SIZES = { desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: SCALE }, tablet: { ...devices['iPad (gen 7) landscape'] } };
(async () => {
  const b = await chromium.launch();
  const report = [];
  for (const [name, opts] of Object.entries(SIZES)) {
    const ctx = await b.newContext(opts);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(URL);
    await p.waitForSelector('.pwa-home-status');
    await p.waitForTimeout(800);
    { const vp = p.viewportSize(); await p.mouse.move(vp.width - 2, vp.height - 2); }
    await p.screenshot({ path: `${OUT}/${name}-00-home.jpg`, type: 'jpeg', quality: 82 });
    await p.click('text=More options');
    await p.click('text=Try the sample production');
    await p.waitForSelector('.app', { timeout: 20000 });
    await p.waitForTimeout(2000);
    const notNow = p.locator('button', { hasText: 'Not now' });
    if (await notNow.count()) await notNow.first().click();
    await p.waitForTimeout(400);
    let i = 1;
    for (const t of TABS) {
      const before = errs.length;
      await p.evaluate((t) => window.dispatchEvent(new CustomEvent('opengate:goto', { detail: t })), t);
      await p.waitForTimeout(1300);
      if (t === 'designer') {
        const sel = p.locator('select').first();
        const val = await sel.evaluate((el) => [...el.options].find((o) => /^17\./.test(o.text.trim()))?.value);
        if (val) { await sel.selectOption(val); await p.waitForTimeout(800); const fit = p.locator('button', { hasText: 'Fit to plan' }); if (await fit.count()) await fit.first().click(); await p.waitForTimeout(600); }
      }
      const vp = p.viewportSize(); await p.mouse.move(vp.width - 2, vp.height - 2); await p.waitForTimeout(250);
      const broken = await p.evaluate(() => /Something went wrong|This tab hit a problem|crashed/i.test(document.body.innerText));
      const file = `${name}-${String(i).padStart(2, '0')}-${t}.jpg`;
      await p.screenshot({ path: `${OUT}/${file}`, type: 'jpeg', quality: 82 });
      report.push({ size: name, tab: t, file, broken, errors: errs.slice(before) });
      i++;
    }
    await ctx.close();
  }
  await b.close();
  const problems = report.filter((r) => r.broken || r.errors.length);
  console.log(problems.length ? 'PROBLEMS:\n' + JSON.stringify(problems, null, 1) : 'No crashes or errors.');
  console.log(`${report.length + 2} screenshots in ${OUT}`);
  if (problems.length) process.exit(1);
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
