// Renders scripts/og.html to public/og.png (1200×630) with headless Chrome.
// Usage: node scripts/og.mjs
// Needs Google Chrome. For the Nunito font, run scripts/build-logo.py once
// (it downloads Nunito into scripts/.cache/); without it a system font is used.
// The shot is then shrunk with pngquant (`brew install pngquant`, or set
// PNGQUANT to its path): about 400 KB becomes about 80 KB.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const out = join(dir, '../public/og.png');
const CHROME =
  process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Put the still wordmark into the page, sized by CSS
const logo = readFileSync(join(dir, '../public/logo-options/a-swell.svg'), 'utf8')
  .replace('<svg ', '<svg class="lo" ');
const html = readFileSync(join(dir, 'og.html'), 'utf8').replace('<!--LOGO-->', logo);
const page = join(dir, '.og-render.html');
writeFileSync(page, html);

const profile = mkdtempSync(join(tmpdir(), 'og-chrome-'));
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(
  CHROME,
  ['--headless=new', `--remote-debugging-port=${port}`, '--disable-gpu', '--hide-scrollbars',
    `--user-data-dir=${profile}`, 'about:blank'],
  { stdio: 'ignore' },
);
// A wrong CHROME path fails here, not in the loop below
let startError;
const failed = new Promise((_, reject) =>
  chrome.once('error', (e) => reject((startError = new Error(`Cannot start Chrome at ${CHROME}: ${e.message}`)))),
);
failed.catch(() => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  let targets;
  for (let i = 0; i < 50 && !targets; i++) {
    try { targets = await Promise.race([failed, fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json())]); }
    catch (e) { if (e === startError) throw e; await sleep(200); }
  }
  if (!targets) throw new Error('Chrome did not open its debugging port');
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    pending.get(m.id)?.(m.result);
    pending.delete(m.id);
  });
  const send = (method, params = {}) =>
    new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(page).href });
  await sleep(1000);
  await send('Runtime.evaluate', { expression: 'document.fonts.ready', awaitPromise: true });
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(out, Buffer.from(data, 'base64'));
  ws.close();
} finally {
  // A Chrome that never started has no pid and sends no exit event
  if (chrome.pid) {
    const exited = new Promise((r) => chrome.once('exit', r));
    chrome.kill();
    await exited;
  }
  rmSync(page, { force: true });
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
try {
  execFileSync(process.env.PNGQUANT || 'pngquant',
    ['--quality', '80-95', '--speed', '1', '--strip', '--force', '--output', out, out]);
} catch {
  console.warn('pngquant not found or failed: og.png is left unshrunk.');
}
console.log(`Wrote ${out}`);
