// Uji menyeluruh di browser. Jalankan: node test/run.mjs [folder-screenshot]
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NAMES, DAYS, HOLIDAYS, BLACK, codeFor } from './make-sample.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = process.argv[2];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.woff2': 'font/woff2' };
const server = http.createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname.replace(/^\/jadwal\//, '/');
  try {
    const body = await readFile(join(root, path === '/' ? 'index.html' : path));
    res.writeHead(200, { 'content-type': types[extname(path)] || 'text/html' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/jadwal/`; // subfolder, seperti GitHub Pages

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  if (shots) await page.screenshot({ path: join(shots, 'awal.png') });

  await page.click('#sample');
  await page.waitForSelector('.name-chip');
  assert.deepEqual(await page.locator('.name-chip').allTextContents(), NAMES);
  if (shots) await page.screenshot({ path: join(shots, 'nama.png') });

  const [m] = await page.evaluate(() => JSON.parse(localStorage['jadwal-jaga-v1']).months);
  assert.equal(m.key, '2027-02');
  assert.equal(m.weekdayMismatch, false);
  assert.deepEqual(m.holidays, HOLIDAYS);
  assert.deepEqual(m.times.M, ['20.40', '07.40']);
  assert.deepEqual(m.times.TU, ['11.00', '18.00']);
  m.people.forEach((p, r) => {
    assert.deepEqual(p.days, Array.from({ length: DAYS }, (_, i) => codeFor(r, i + 1)), p.name);
    assert.deepEqual(p.requested, r === BLACK.row ? [BLACK.day] : []);
  });

  await page.click('.name-chip >> nth=1');
  assert.equal(await page.locator('button.cell').count(), DAYS);
  assert.equal(await page.locator('button.cell.off').count(), m.people[1].days.filter((c) => !c || c === 'C').length);

  // Tukar jaga, bertahan setelah muat ulang, lalu dikembalikan.
  const cell = page.locator('[data-day="3"]');
  const before = codeFor(1, 3) || 'Libur';
  await cell.click();
  await page.locator('.code-chip', { hasText: /^S2$/ }).click();
  await page.reload();
  assert.equal(await cell.locator('.code').textContent(), 'S2');
  assert.equal(await cell.locator('.was').textContent(), before);
  await cell.click();
  await page.click('#restore');
  assert.equal(await cell.locator('.was').count(), 0);

  // Judul diketik sebagai teks biasa, bukan HTML.
  await page.fill('#title', 'Jadwal <b>Ummi</b>');
  await page.keyboard.press('Enter');
  assert.equal(await page.inputValue('#title'), 'Jadwal <b>Ummi</b>');

  let wait = page.waitForEvent('download');
  await page.click('#ics');
  const ics = await readFile(await (await wait).path(), 'utf8');
  const work = m.people[1].days.filter((c) => c && c !== 'C').length;
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, work);
  const night = m.people[1].days.findIndex((c) => /^M/.test(c)) + 1;
  const pad = (n) => String(n).padStart(2, '0');
  assert.ok(ics.includes(`DTSTART:202702${pad(night)}T134000Z\r\nDTEND:202702${pad(night + 1)}T004000Z`), 'shift malam berakhir esok hari');
  wait = page.waitForEvent('download');
  await page.click('#png');
  const png = await readFile(await (await wait).path());
  assert.equal(png.readUInt32BE(16), 1600);

  // Cetak landscape muat satu halaman di A4 dan A3, untuk bulan 4, 5, dan 6 minggu.
  const original = await page.evaluate(() => localStorage['jadwal-jaga-v1']);
  for (const [weeks, year, month, n] of [[4, 2027, 2, 28], [5, 2027, 1, 31], [6, 2027, 8, 31]]) {
    await page.evaluate(([json, y, mo, days]) => {
      const s = JSON.parse(json);
      s.monthKey = 'uji';
      Object.assign(s.months[0], { key: 'uji', year: y, month: mo, daysInMonth: days });
      for (const p of s.months[0].people) p.days = Array.from({ length: days }, (_, i) => p.days[i % 28]);
      localStorage['jadwal-jaga-v1'] = JSON.stringify(s);
    }, [original, year, month, n]);
    await page.reload();
    assert.equal(await page.locator('.cell').count(), weeks * 7);
    for (const format of ['A4', 'A3']) {
      const pdf = await page.pdf({ format, landscape: true, printBackground: true, ...(shots && { path: join(shots, `cetak-${format}-${weeks}.pdf`) }) });
      assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g).length, 1, `${format}, ${weeks} minggu`);
    }
  }
  await page.evaluate((json) => { localStorage['jadwal-jaga-v1'] = json; }, original);
  await page.reload();

  // File yang salah memberi pesan dan tidak menghapus jadwal yang sudah ada.
  await page.setInputFiles('#file', { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('bukan pdf') });
  await page.waitForSelector('#error:not([hidden])');
  assert.equal(await page.locator('button.cell').count(), DAYS);

  await page.setViewportSize({ width: 360, height: 740 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  assert.deepEqual(errors, []);
  console.log('Semua uji lolos');
} finally {
  await browser.close();
  server.close();
}
