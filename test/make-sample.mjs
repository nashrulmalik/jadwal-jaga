// Membuat contoh.pdf dengan nama fiktif. Jalankan: node test/make-sample.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

export const YEAR = 2027, MONTH = 2, DAYS = 28;
export const NAMES = ['dr. Melati', 'dr. Kenanga Putri', 'dr. Anggrek', 'dr. Dahlia', 'dr. Teratai', 'dr. Cempaka'];
const CYCLE = ['P1', 'P2', 'S1', 'S2', 'M1', 'M2', '', '', '(P)', 'Pcu', 'S3', 'M3', '', 'C', 'P3', 'P4', 'TU', ''];
export const codeFor = (row, day) => CYCLE[(day * 1 + row * 5) % CYCLE.length];
export const HOLIDAYS = [6, 7, 14, 21, 28];
export const BLACK = { row: 2, day: 9 };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wd = ['Ah', 'Sn', 'Sl', 'Rb', 'Km', 'Jm', 'Sb'];
  const days = Array.from({ length: DAYS }, (_, i) => i + 1);
  const bg = (r, d) => (r === BLACK.row && d === BLACK.day ? '#000' : HOLIDAYS.includes(d) ? '#f00' : '#fff');
  const times = [['P', '07.20 - 14.20'], ['S', '14.00 - 21.00'], ['M', '20.40 - 07.40'], ['(P)', '07.30 - 14.30'], ['P4', '08.00 - 15.00'], ['Pcu', '07.30 - 14.30'], ['T/TU', '11.00 - 18.00']];
  const html = `<style>body{font:10px serif}table{border-collapse:collapse}.g td{border:1px solid #000;width:24px;height:15px;text-align:center;padding:0}.g .n{width:110px;text-align:left}</style>
  <h3>RUMAH SAKIT CONTOH<br>TAHUN 2026</h3><p>Bulan Februari ${YEAR}</p><table class=g>
  <tr><td><td class=n>${days.map((d) => `<td>${wd[new Date(YEAR, MONTH - 1, d).getDay()]}`).join('')}<td>JML</tr>
  <tr><td>NO<td class=n>NAMA${days.map((d) => `<td>${d}`).join('')}<td>JAGA</tr>
  ${NAMES.map((n, r) => `<tr><td>${r + 1}<td class=n>${n}${days.map((d) => `<td style="background:${bg(r, d)}">${codeFor(r, d)}`).join('')}<td>${days.filter((d) => codeFor(r, d)).length}</tr>`).join('')}
  </table><br><table>${times.map(([c, t]) => `<tr><td>${c}<td>: ${t}</tr>`).join('')}</table>`;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(html);
  await page.pdf({ path: fileURLToPath(new URL('../contoh.pdf', import.meta.url)), format: 'A4', landscape: true, printBackground: true });
  await browser.close();
}
