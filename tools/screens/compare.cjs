// Side-by-side Before / After images for visual review (e.g. docs/design/D0 vs a fresh capture).
// Usage: node tools/screens/compare.cjs <before-dir> <after-dir> <out-dir> [file.jpg ...]
// With no file names, compares every image present in both folders.
// Needs Playwright with Chromium (preinstalled in Claude Code cloud sessions).
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const [beforeDir, afterDir, outDir, ...given] = process.argv.slice(2);
  if (!outDir) { console.error('Usage: node tools/screens/compare.cjs <before-dir> <after-dir> <out-dir> [file.jpg ...]'); process.exit(2); }
  fs.mkdirSync(outDir, { recursive: true });
  const names = given.length ? given : fs.readdirSync(beforeDir).filter((n) => /\.(jpe?g|png)$/i.test(n) && fs.existsSync(path.join(afterDir, n)));
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1600, height: 560 }, deviceScaleFactor: 1 });
  const uri = (f) => `data:image/${f.endsWith('.png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}`;
  for (const n of names) {
    await p.setContent(`<body style="margin:0;background:#0c0c0e;font:600 15px Inter,system-ui;color:#ccc;display:flex;gap:12px;padding:12px">
      <div style="flex:1"><div style="margin:0 0 6px">Before</div><img style="width:100%;border-radius:6px" src="${uri(path.join(beforeDir, n))}"></div>
      <div style="flex:1"><div style="margin:0 0 6px;color:#c9b3ee">After</div><img style="width:100%;border-radius:6px" src="${uri(path.join(afterDir, n))}"></div></body>`);
    await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(outDir, `cmp-${n.replace(/\.(jpe?g|png)$/i, '.png')}`), fullPage: true });
  }
  await b.close();
  console.log(`${names.length} comparisons in ${outDir}`);
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
