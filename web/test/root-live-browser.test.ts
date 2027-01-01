// The root JavaScript app's saving and controls in real Chromium: live runs on locally answered Coinbase quotes and a
// controlled clock, two tabs on one run, storage failures and slow quotes. Nothing leaves this machine.
import {after, before, it} from 'node:test';
import assert from 'node:assert/strict';
import {createServer, type Server} from 'node:http';
import {readFileSync} from 'node:fs';
import type {Browser, BrowserContext, Page} from 'playwright-core';
import {repo} from './server.ts';
import {launch} from './support.ts';
import {verifyRecord} from './verify.ts';

const MINUTE = 60_000, START = Date.UTC(2026, 11, 1, 12, 0, 5);
const CHANGED = 'This run was changed in another tab';
let server: Server, browser: Browser | undefined, baseUrl: string, problem = '';
before(async () => {
  server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname;
    const file = path === '/' ? 'index.html' : path.slice(1);
    if (!/^[a-z-]+\.(js|css|html)$/.test(file) && file !== 'data/sample.json') { response.writeHead(404).end(); return; }
    try {
      const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.json') ? 'application/json' : 'text/html';
      response.writeHead(200, {'content-type': type}).end(readFileSync(repo(file)));
    } catch { response.writeHead(404).end(); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as {port: number}).port}`;
  ({browser, problem} = await launch());
});
after(async () => {
  await browser?.close();
  await new Promise<void>(resolve => server?.close(() => resolve()));
});

interface World {context: BrowserContext; quoteGate: Promise<void> | null}

/** One browser profile with its own storage and clock. Prices rise 0.3% a minute, so the trend rule buys. */
async function world(): Promise<World> {
  const context = await browser!.newContext({acceptDownloads: true});
  const w: World = {context, quoteGate: null};
  await context.clock.install({time: START});
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === baseUrl) return route.continue();
    const product = /^\/products\/(BTC|LINK)-USD\/(candles|ticker)$/.exec(url.pathname);
    if (url.hostname !== 'api.exchange.coinbase.com' || !product) return route.abort();
    if (w.quoteGate) await w.quoteGate;
    try {
      const now = await route.request().frame().evaluate(() => Date.now());
      const price = (time: number): number => (product[1] === 'BTC' ? 60_000 : 12) * Math.exp(0.003 * (time - START) / MINUTE);
      const minute = Math.floor(now / MINUTE) * MINUTE;
      const json = product[2] === 'ticker'
        ? {time: new Date(now).toISOString(), bid: String(price(now) * 0.9999), ask: String(price(now) * 1.0001), price: String(price(now)), trade_id: now, size: '1', volume: '1'}
        : Array.from({length: 60}, (_, i) => { const bucket = minute - i * MINUTE, close = price(bucket + MINUTE); return [bucket / 1000, close, close, close, close, 1]; });
      await route.fulfill({json, headers: {'access-control-allow-origin': '*'}});
    } catch { /* the page went away with its request still open */ }
  });
  return w;
}

const idle = (page: Page) => page.waitForFunction(() => !document.body.classList.contains('busy'));
async function open(w: World): Promise<Page> {
  const page = await w.context.newPage();
  await page.goto(baseUrl);
  await idle(page);
  return page;
}
const text = (page: Page, id: string): Promise<string> => page.locator(`#${id}`).innerText();
const notice = (page: Page) => text(page, 'notice');
const disabled = (page: Page, id: string) => page.evaluate(i => (document.getElementById(i) as HTMLButtonElement).disabled, id);
const waitNotice = (page: Page, part: string) => page.waitForFunction(p => document.getElementById('notice')!.textContent!.includes(p), part);

async function startLive(page: Page, {model = 'same-price', hours = '1'} = {}): Promise<void> {
  await page.click('#view-config');
  await page.selectOption('#model', model);
  await page.selectOption('#horizon', '60000');
  await page.fill('#live-duration', hours);
  await page.click('#config-start-live');
  await page.waitForFunction(() => document.getElementById('mode-badge')!.textContent!.includes('running'));
  await idle(page);
}
/** Move the clock one polling interval and let the tick finish. */
async function tick(w: World, page: Page, count = 1): Promise<void> {
  for (let i = 0; i < count; i++) { await w.context.clock.runFor(10_000); await idle(page); }
}
/** Everything in the browser's run store, through the app's own history.js (kept out of tsc's import rewriting). */
const stored = (page: Page): Promise<any[]> =>
  page.evaluate(async () => (await new Function("return import('/history.js').then(m => m.exportAllRuns())")()).runs);
async function exported(page: Page): Promise<any> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export')]);
  await idle(page);
  return JSON.parse(readFileSync((await download.path())!, 'utf8'));
}
/** Close a tab. Its page-close work runs to the end first; a real close alone may or may not leave time for it. */
async function closeTab(page: Page): Promise<void> {
  await page.evaluate(() => { window.dispatchEvent(new Event('pagehide')); });
  await page.waitForTimeout(500);
  await page.close({runBeforeUnload: true});
}
const ids = (record: any): number => record.account.ledger.length;

function browserTest(name: string, run: (w: World) => Promise<void>): void {
  it(name, async t => {
    if (!browser) { t.skip(problem); return; }
    const w = await world();
    try { await run(w); } finally { await w.context.close(); }
  });
}

browserTest('a stale tab cannot replace a finished run, and can start another without losing either copy', async w => {
  const first = await open(w);
  await startLive(first, {hours: '0.02'});
  const stale = await open(w);
  assert.match(await text(stale, 'mode-badge'), /paused/);
  await tick(w, first, 8);
  assert.match(await text(first, 'mode-badge'), /complete/);
  const [finished] = await stored(first);
  assert.equal(finished.status, 'completed');

  await stale.click('#view-config');
  await stale.click('#new-account');
  await waitNotice(stale, CHANGED);
  await idle(stale);
  assert.deepEqual(await stored(stale), [finished], 'the finished record is untouched');
  assert.match(await notice(stale), /The newer copy is in History\. Open it there, or use Export run to keep this copy\.$/);
  assert.match(await text(stale, 'saved-note'), new RegExp(CHANGED));
  assert.equal(await disabled(stale, 'play'), true, 'the older copy cannot be resumed');
  await stale.click('#view-run');
  assert.ok(await stale.locator('#assets button').evaluateAll(all => all.every(b => (b as HTMLButtonElement).disabled)));
  const copy = await exported(stale);
  assert.equal(copy.status, 'running');
  assert.equal(copy.createdAt, finished.createdAt, 'even the unsaved copy states when the run was created');
  assert.ok(verifyRecord(copy).configHashOk && verifyRecord(copy).marketHashOk);
  assert.deepEqual(await stored(stale), [finished], 'exporting does not save over it either');

  await stale.click('#view-config');
  assert.match(await text(stale, 'new-account'), /Keep both/);
  await stale.click('#new-account');
  await waitNotice(stale, 'Configure a new run');
  await idle(stale);
  let runs = await stored(stale);
  assert.equal(runs.length, 2);
  assert.deepEqual(runs.find(r => r.id === finished.id), finished);
  const kept = runs.find(r => r.id !== finished.id);
  assert.match(kept.name, /separate copy$/);
  assert.deepEqual(kept.account, copy.account);
  await stale.click('#config-start-replay');
  await stale.waitForFunction(() => document.getElementById('notice')!.textContent!.includes('Replay ready'));
  await idle(stale);
  runs = await stored(stale);
  assert.equal(runs.length, 3);
  assert.deepEqual(runs.find(r => r.id === finished.id), finished);
});

browserTest('a manual trade saved in one tab survives the other tab, which stops ticking and catches up by reloading', async w => {
  const first = await open(w);
  await startLive(first);
  const second = await open(w);
  await second.locator('#assets button[data-asset="BTC"][data-side="buy"]').click();
  await waitNotice(second, 'Manual paper buy recorded');
  await idle(second);
  const [traded] = await stored(second);
  assert.equal(traded.manualTradeCount, 1);

  for (let i = 0; i < 7 && !(await notice(first)).includes(CHANGED); i++) await tick(w, first);
  assert.match(await notice(first), new RegExp(CHANGED));
  assert.match(await text(first, 'mode-badge'), /paused/);
  assert.deepEqual(await stored(first), [traded]);
  const clock = await text(first, 'clock');
  await tick(w, first, 2);
  assert.equal(await text(first, 'clock'), clock, 'live ticking stopped');
  assert.match(await notice(first), new RegExp(CHANGED), 'and the explanation stays');

  await first.reload();
  await idle(first);
  assert.deepEqual(await stored(first), [traded], 'closing the stale page saved nothing');
  assert.equal(await text(first, 'cash'), await text(second, 'cash'));
  await first.click('#play');
  await first.waitForFunction(() => document.getElementById('notice')!.textContent!.includes('Live quote received'));
  await idle(first);
  await first.click('#play');
  await waitNotice(first, 'Paused.');
  assert.ok(ids((await stored(first))[0]) >= ids(traded), 'the reloaded tab saves normally');
});

browserTest('resuming a stale tab is caught at its first quote', async w => {
  const first = await open(w);
  await startLive(first);
  await first.click('#play');
  await waitNotice(first, 'Paused.');
  const second = await open(w);
  await second.locator('#assets button[data-asset="LINK"][data-side="buy"]').click();
  await waitNotice(second, 'Manual paper buy recorded');
  await idle(second);
  const before = await stored(second);
  await first.click('#play');
  await waitNotice(first, CHANGED);
  await idle(first);
  assert.match(await text(first, 'mode-badge'), /paused/);
  assert.deepEqual(await stored(first), before);
});

browserTest('History stays usable from a stale tab: open the newer copy, export all', async w => {
  const first = await open(w);
  await startLive(first);
  const second = await open(w);
  await tick(w, first); // the first tab has a quote that the second one lacks
  await first.click('#play');
  await waitNotice(first, 'Paused.');
  const [newer] = await stored(first);

  await second.click('#view-history');
  const [all] = await Promise.all([second.waitForEvent('download'), second.click('#export-all')]);
  assert.deepEqual(JSON.parse(readFileSync((await all.path())!, 'utf8')).runs, [newer]);
  await waitNotice(second, 'not this tab');
  await second.locator('.history-card').first().getByRole('button', {name: 'Open snapshot'}).click();
  await waitNotice(second, 'Read-only snapshot opened');
  await idle(second);
  assert.equal(await text(second, 'clock'), await text(first, 'clock'));
  const runs = await stored(second);
  assert.equal(runs.length, 2, 'the older copy was kept as its own run first');
  assert.deepEqual(runs.find(r => r.id === newer.id), newer);
});

browserTest('a second tab that changed nothing does not stop the first one: closed, exported or saved', async w => {
  const first = await open(w);
  await startLive(first);
  for (const act of ['close', 'export', 'save'] as const) {
    const before = await stored(first), second = await open(w);
    if (act === 'close') {
      await closeTab(second);
    } else if (act === 'export') {
      assert.deepEqual(await exported(second), before[0], 'the file is the stored record');
    } else {
      await second.click('#save-run');
      await waitNotice(second, 'Snapshot saved');
      await idle(second);
    }
    assert.deepEqual(await stored(first), before, `${act}: nothing was written`);
    await tick(w, first, 4); // long enough for a periodic save
    assert.match(await text(first, 'mode-badge'), /running/, act);
    assert.match(await notice(first), /^Live quote received/, act);
    assert.ok((await stored(first))[0].updatedAt > before[0].updatedAt, `${act}: the first tab goes on saving`);
    if (act !== 'close') await second.close();
  }
  // The everyday case: the first tab is paused while the idle copy is opened and closed.
  await first.click('#play');
  await waitNotice(first, 'Paused.');
  await closeTab(await open(w));
  await first.click('#play');
  await waitNotice(first, 'Live quote received');
  assert.match(await text(first, 'mode-badge'), /running/);
});

browserTest('closing an idle second tab leaves the run to restore alone', async w => {
  const first = await open(w);
  await first.click('#start-replay');
  await waitNotice(first, 'Replay ready');
  await idle(first);
  const idleTab = await open(w);
  await first.click('#view-config');
  await first.click('#new-account');
  await waitNotice(first, 'Configure a new run');
  await idle(first);
  await first.fill('#run-name', 'The next run');
  await first.click('#config-start-replay');
  await waitNotice(first, 'Replay ready');
  await idle(first);
  await closeTab(idleTab);
  await first.reload();
  await idle(first);
  assert.equal(await text(first, 'account-label'), 'The next run');
});

browserTest('a live quote that adds nothing to the ledger is not saved before the periodic save is due', async w => {
  const page = await open(w);
  await startLive(page);
  const [started] = await stored(page), clock = await text(page, 'clock');
  await tick(w, page, 2);
  assert.notEqual(await text(page, 'clock'), clock);
  assert.match(await notice(page), /^Live quote received/);
  assert.deepEqual(await stored(page), [started]);
});

browserTest('a stale replay tab can neither go on nor save over the newer copy', async w => {
  const first = await open(w);
  await first.click('#start-replay');
  await waitNotice(first, 'Replay ready');
  await idle(first);
  const stale = await open(w);
  await first.click('#step');
  await waitNotice(first, 'Replay paused');
  await stale.click('#step');
  await waitNotice(stale, CHANGED);
  assert.match(await text(stale, 'saved-note'), /The newer copy is in History/);
  const before = await stored(first), clock = await text(stale, 'clock'), cash = await text(stale, 'cash');
  for (const id of ['play', 'step', 'finish', 'save-run']) assert.equal(await disabled(stale, id), true, id);
  // The actions refuse too, not only their buttons.
  for (const selector of ['#play', '#step', '#finish', '#assets button[data-asset="BTC"][data-side="buy"]']) {
    await stale.locator(selector).evaluate(b => { (b as HTMLButtonElement).disabled = false; (b as HTMLButtonElement).click(); });
    await stale.waitForTimeout(150);
    await idle(stale);
    assert.deepEqual([await text(stale, 'clock'), await text(stale, 'cash')], [clock, cash], selector);
  }
  assert.deepEqual(await stored(first), before);
});

browserTest('one tab never conflicts with itself: queued saves, a rename and a frozen millisecond', async w => {
  const page = await open(w);
  await page.click('#start-replay');
  await waitNotice(page, 'Replay ready');
  await idle(page);
  await w.context.clock.pauseAt(START + 3_600_000);
  const seen: string[] = [(await stored(page))[0].updatedAt];
  for (let i = 0; i < 3; i++) {
    await page.evaluate(n => {
      const name = document.getElementById('run-name') as HTMLInputElement;
      name.value = `Renamed ${n}`; name.dispatchEvent(new Event('change'));
      for (let j = 0; j < 3; j++) document.getElementById('save-run')!.click(); // three saves queued at once
    }, i);
    await waitNotice(page, 'Snapshot saved');
    await page.evaluate(() => { document.getElementById('notice')!.textContent = ''; });
    await exported(page);
    const [run] = await stored(page);
    assert.equal(run.name, `Renamed ${i}`);
    seen.push(run.updatedAt);
  }
  assert.deepEqual(seen, [...new Set(seen)].sort(), 'every save moved updatedAt forward although the clock stood still');
  assert.equal((await stored(page)).length, 1);
  assert.doesNotMatch(await text(page, 'saved-note'), /another tab|failed/);
});

browserTest('saveRun compares and sets in one step, and never reopens a completed run', async w => {
  const page = await open(w);
  const record = JSON.parse(readFileSync(repo('parity/fixtures/browser-run-partial-manual.json'), 'utf8'));
  const results = await page.evaluate(async record => {
    const {saveRun} = await new Function("return import('/history.js')")();
    const attempt = (r: unknown, expectedUpdatedAt?: unknown) => saveRun(r, {expectedUpdatedAt}).then((s: any) => s.updatedAt, (e: Error) => e.name);
    const first = await saveRun(record);
    const race = await Promise.all([attempt(record, first.updatedAt), attempt({...record, name: 'other'}, first.updatedAt)]);
    const unseen = await attempt(record, null);
    const same = await saveRun({...record, name: 'ignored'}, {expectedUpdatedAt: race[0], unchanged: true});
    const older = await saveRun(record, {expectedUpdatedAt: first.updatedAt, unchanged: true}).catch((e: Error) => e.name);
    const other = {...record, id: 'never-stored'};
    const missing = await attempt(other, '2026-01-01T00:00:00.000Z');
    const done = await saveRun({...record, status: 'completed'});
    return {first, race, unseen, same, older, missing, reopened: await attempt(record, done.updatedAt), forced: await attempt(record)};
  }, record);
  assert.deepEqual(results.first, record, 'a first save keeps the record exactly');
  assert.ok(results.race[0] > record.updatedAt);
  assert.equal(results.race[1], 'RunConflictError');
  assert.equal(results.unseen, 'RunConflictError', 'a new run never lands on an existing one');
  assert.deepEqual(results.same, {...record, updatedAt: results.race[0]}, 'an unchanged run is not written again');
  assert.equal(results.older, 'RunConflictError', 'but a newer copy is still noticed');
  assert.equal(results.missing, record.updatedAt, 'nothing stored means nothing to lose');
  assert.equal(results.reopened, 'RunConflictError');
  assert.equal(results.forced, 'RunConflictError');
});

browserTest('an order placed after the session end saves the completed run', async w => {
  const page = await open(w);
  await startLive(page, {hours: '0.02'});
  await page.click('#play');
  await waitNotice(page, 'Paused.');
  await page.locator('#assets button[data-asset="BTC"][data-side="buy"]').click();
  await waitNotice(page, 'Manual paper buy recorded');
  await idle(page);
  await w.context.clock.runFor(90_000);
  await page.locator('#assets button[data-asset="BTC"][data-side="sell"]').click();
  await page.waitForFunction(() => document.getElementById('mode-badge')!.textContent!.includes('complete'));
  await idle(page);
  assert.equal(await notice(page), 'Live session completed at the observed quote. Trading is finished; the order was not placed.');
  const [run] = await stored(page), cash = await text(page, 'cash');
  assert.equal(run.status, 'completed');
  assert.equal(run.account.positions.BTC.qty, 0);
  await page.reload();
  await idle(page);
  assert.match(await text(page, 'mode-badge'), /complete/);
  assert.equal(await text(page, 'cash'), cash);
});

browserTest('a reload right after a decision keeps its fills and ledger entries', async w => {
  const page = await open(w);
  await startLive(page, {model: 'trend'});
  const events = async () => Number(/of (\d+) events/.exec(await text(page, 'ledger-note'))![1]);
  // Save at about 40 s, so the decision at 60 s falls well inside the 30 s between periodic saves.
  await tick(w, page, 4);
  await page.click('#play');
  await waitNotice(page, 'Paused.');
  await page.click('#play');
  await waitNotice(page, 'Live quote received');
  await idle(page);
  const start = await events();
  for (let i = 0; i < 7 && await events() === start; i++) await tick(w, page);
  const shown = await events(), rows = await page.locator('#ledger').innerText();
  assert.ok(shown > start, 'a decision round happened');
  assert.match(rows, /buy/);
  await page.reload();
  await idle(page);
  assert.equal(await events(), shown);
  assert.equal(await page.locator('#ledger').innerText(), rows);
});

browserTest('the exported file is the stored record, with the run\'s own creation time', async w => {
  const page = await open(w);
  await page.click('#start-replay');
  await waitNotice(page, 'Replay ready');
  await idle(page);
  const [created] = await stored(page);
  await w.context.clock.runFor(5_000);
  const file = await exported(page), [saved] = await stored(page);
  assert.equal(file.createdAt, created.createdAt);
  assert.deepEqual(file, saved);
});

browserTest('full storage is reported as a storage problem while live trading goes on', async w => {
  const page = await open(w);
  // Before the first write: Chromium reuses an earlier answer about free space for a while.
  const session = await w.context.newCDPSession(page);
  await session.send('Storage.overrideQuotaForOrigin', {origin: baseUrl, quotaSize: 1});
  await startLive(page);
  const clock = await text(page, 'clock');
  for (let i = 0; i < 7 && !(await notice(page)).includes('Could not save'); i++) await tick(w, page);
  const shown = await notice(page);
  assert.match(shown, /^Could not save live snapshot: Run was not saved \([^)]+\)\. Export it before starting another run\. Your run is still open/);
  assert.doesNotMatch(shown, /Trading waits|\.\./);
  assert.notEqual(await text(page, 'clock'), clock);
  await tick(w, page);
  assert.match(await text(page, 'mode-badge'), /running/, 'only a conflict stops the run');
  await page.click('#play');
  await idle(page);
  await page.locator('#assets button[data-asset="BTC"][data-side="buy"]').click();
  await page.waitForFunction(() => document.getElementById('notice')!.textContent!.includes('manual order snapshot'));
  await idle(page);
  assert.match(await notice(page), /^Could not save manual order snapshot/);
  await session.send('Storage.overrideQuotaForOrigin', {origin: baseUrl});
  await page.click('#save-run');
  await waitNotice(page, 'Snapshot saved');
  assert.equal((await stored(page))[0].manualTradeCount, 1);
});

browserTest('Save & start another and Export run are disabled while a quote is loading', async w => {
  const page = await open(w);
  await startLive(page);
  let release = (): void => {};
  w.quoteGate = new Promise(resolve => { release = resolve; });
  await w.context.clock.runFor(10_000);
  await page.waitForFunction(() => document.body.classList.contains('busy'));
  assert.equal(await disabled(page, 'new-account'), true);
  assert.equal(await disabled(page, 'export'), true);
  assert.equal(await disabled(page, 'play'), false, 'Pause stays available');
  w.quoteGate = null; release();
  await idle(page);
  assert.equal(await disabled(page, 'new-account'), false);
  assert.equal((await exported(page)).status, 'running');
});
