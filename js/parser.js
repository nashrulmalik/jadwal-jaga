// Membaca tabel jadwal dari layer teks PDF.
//
// Cara kerjanya: cari baris tanggal 1, 2, 3, ... untuk mengetahui posisi kolom,
// cari baris bernomor di bawahnya untuk mengetahui posisi nama, lalu setiap
// kode shift dimasukkan ke pertemuan kolom dan baris terdekat.
import * as pdfjs from '../vendor/pdfjs/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli',
  'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const WEEKDAYS = { ah: 0, mg: 0, mi: 0, sn: 1, sl: 2, rb: 3, km: 4, jm: 5, sb: 6 };

export class ScheduleError extends Error {}

export async function parseSchedule(data, filename = '') {
  let pdf;
  try {
    pdf = await pdfjs.getDocument({ data }).promise;
  } catch (err) {
    if (err?.name === 'PasswordException') throw new ScheduleError('PDF ini dikunci kata sandi. Simpan ulang tanpa kata sandi, lalu coba lagi.');
    if (err?.name === 'InvalidPDFException') throw new ScheduleError('File ini bukan PDF yang bisa dibaca.');
    throw err;
  }

  const months = new Map();
  let hasText = false;
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      const tokens = tokenize(items);
      hasText ||= tokens.length > 0;
      const table = readTable(tokens);
      if (!table) continue;

      const period = findPeriod(tokens, table, filename);
      const colors = await readColors(page, table);
      const key = `${period.year}-${String(period.month).padStart(2, '0')}`;
      const daysInMonth = new Date(period.year, period.month, 0).getDate();
      const entry = months.get(key) || { key, ...period, daysInMonth, holidays: [], times: {}, people: [] };

      Object.assign(entry.times, readTimes(items));
      entry.holidays = [...new Set([...entry.holidays, ...colors.holidays])].filter((d) => d <= daysInMonth);
      table.rows.forEach((row, i) => {
        entry.people.push({
          name: row.name,
          days: Array.from({ length: daysInMonth }, (_, d) => row.codes[d] || ''),
          requested: colors.requested[i].filter((d) => d <= daysInMonth),
        });
      });
      months.set(key, entry);
    }
  } finally {
    await pdf.loadingTask.destroy();
  }

  if (!hasText) throw new ScheduleError('PDF ini berupa gambar atau hasil scan, jadi tulisannya tidak bisa dibaca. Pakai PDF hasil ekspor dari Google Sheets atau Excel.');
  if (!months.size) throw new ScheduleError('Tabel jadwal tidak ditemukan. PDF harus punya baris tanggal 1 sampai akhir bulan dan kolom nomor serta nama.');

  for (const m of months.values()) disambiguate(m.people);
  return [...months.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// Satu item teks kadang memuat beberapa sel sekaligus, jadi dipecah per kata
// dengan perkiraan posisi yang sebanding dengan panjang hurufnya.
function tokenize(items) {
  const tokens = [];
  for (const it of items) {
    if (!it.str?.trim()) continue;
    const unit = it.width / it.str.length;
    for (const m of it.str.matchAll(/\S+/g)) {
      tokens.push({
        text: m[0],
        left: it.transform[4] + m.index * unit,
        x: it.transform[4] + (m.index + m[0].length / 2) * unit,
        y: it.transform[5],
      });
    }
  }
  return tokens;
}

function groupLines(tokens, tolerance = 2) {
  const lines = [];
  for (const t of [...tokens].sort((a, b) => b.y - a.y)) {
    const last = lines.at(-1);
    if (last && Math.abs(last.y - t.y) <= tolerance) last.tokens.push(t);
    else lines.push({ y: t.y, tokens: [t] });
  }
  for (const l of lines) l.tokens.sort((a, b) => a.x - b.x);
  return lines;
}

function findDayColumns(lines) {
  for (const line of lines) {
    const cols = [];
    for (const t of line.tokens) {
      if (t.text === String(cols.length + 1)) cols.push(t.x);
    }
    if (cols.length >= 28) return { y: line.y, cols: cols.slice(0, 31) };
  }
  return null;
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function readTable(tokens) {
  const header = findDayColumns(groupLines(tokens));
  if (!header) return null;
  const { cols } = header;
  const colWidth = (cols.at(-1) - cols[0]) / (cols.length - 1);
  const tableLeft = cols[0] - colWidth / 2;
  const below = tokens.filter((t) => t.y < header.y - 1);

  // Nomor urut di kolom paling kiri menandai baris: 1, 2, 3, ...
  const nameSide = below.filter((t) => t.x < tableLeft).sort((a, b) => b.y - a.y);
  const anchors = [];
  for (const t of nameSide) {
    if (t.text.replace(/\.$/, '') !== String(anchors.length + 1)) continue;
    if (anchors.length && t.x > anchors[0].x + colWidth) continue;
    anchors.push(t);
  }
  if (!anchors.length) return null;
  const pitch = anchors.length > 1
    ? median(anchors.slice(1).map((a, i) => anchors[i].y - a.y))
    : header.y - anchors[0].y;

  const rows = anchors.map((a) => ({ y: a.y, anchor: a, nameTokens: [], codes: [] }));
  for (const t of below) {
    let row = rows[0];
    for (const r of rows) if (Math.abs(r.y - t.y) < Math.abs(row.y - t.y)) row = r;
    if (Math.abs(row.y - t.y) > pitch * 0.5 || t === row.anchor) continue;
    if (t.x < tableLeft) { row.nameTokens.push(t); continue; }
    if (t.x > cols.at(-1) + colWidth / 2) continue;
    let col = 0; // lebar kolom bisa berbeda-beda, jadi pakai jarak terdekat
    cols.forEach((x, i) => { if (Math.abs(x - t.x) < Math.abs(cols[col] - t.x)) col = i; });
    row.codes[col] = (row.codes[col] || '') + t.text;
  }
  for (const r of rows) {
    r.name = r.nameTokens.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x)).map((t) => t.text).join(' ');
  }

  const weekdays = cols.map((x) => {
    const t = tokens.find((k) => k.y > header.y + 1 && k.y < header.y + pitch * 2.2
      && Math.abs(k.x - x) < colWidth / 2 && k.text.slice(0, 2).toLowerCase() in WEEKDAYS);
    return t ? WEEKDAYS[t.text.slice(0, 2).toLowerCase()] : null;
  });

  return { cols, colWidth, pitch, weekdays, rows: rows.filter((r) => r.name) };
}

// Judul dokumen bisa memuat tahun lama, jadi setiap kandidat bulan dan tahun
// dicocokkan dengan nama hari di atas tanggalnya.
function findPeriod(tokens, table, filename) {
  const text = groupLines(tokens).map((l) => l.tokens.map((t) => t.text).join(' ')).join('\n');
  const source = `${text}\n${filename.replace(/[_\-.]+/g, ' ')}`;
  const names = MONTHS.join('|');
  const candidates = [];
  for (const m of source.matchAll(new RegExp(`(${names})\\s+(20\\d\\d)`, 'gi'))) candidates.push([m[1], +m[2]]);

  const foundMonths = [...source.matchAll(new RegExp(`\\b(${names})\\b`, 'gi'))].map((m) => m[1]);
  const years = [...source.matchAll(/\b20\d\d\b/g)].map((m) => +m[0]);
  const now = new Date().getFullYear();
  for (const m of foundMonths) for (const y of [...years, now, now + 1]) candidates.push([m, y]);
  if (!candidates.length) throw new ScheduleError('Nama bulan tidak ditemukan di PDF maupun di nama filenya.');

  const parsed = candidates.map(([m, year]) => ({
    month: MONTHS.findIndex((x) => x.toLowerCase() === m.toLowerCase()) + 1, year,
  }));
  const matches = ({ month, year }) => {
    const known = table.weekdays.map((w, i) => [w, i + 1]).filter(([w]) => w !== null);
    return known.length > 0 && known.every(([w, d]) => new Date(year, month - 1, d).getDay() === w);
  };
  const best = parsed.find(matches);
  if (best) return { ...best, weekdayMismatch: false };
  return { ...parsed[0], weekdayMismatch: table.weekdays.some((w) => w !== null) };
}

function readTimes(items) {
  const times = {};
  const cells = items.filter((i) => i.str?.trim())
    .map((i) => ({ text: i.str.trim(), x: i.transform[4], y: i.transform[5] }));
  const range = /^(.*?)\s*:?\s*(\d{1,2})[.:](\d{2})\s*[-–]\s*(\d{1,2})[.:](\d{2})$/;
  for (const c of cells) {
    const m = c.text.match(range);
    if (!m) continue;
    let label = m[1].replace(/:/g, '').trim();
    if (!label) {
      const left = cells.filter((o) => o.x < c.x && Math.abs(o.y - c.y) < 3).sort((a, b) => b.x - a.x)
        .find((o) => /[A-Za-z]/.test(o.text));
      label = left?.text.replace(/:/g, '').trim() || '';
    }
    const time = [`${m[2].padStart(2, '0')}.${m[3]}`, `${m[4].padStart(2, '0')}.${m[5]}`];
    for (const code of label.toUpperCase().replace(/\s/g, '').split('/')) {
      if (code && code.length <= 6) times[code] = time;
    }
  }
  return times;
}

// Warna sel: kolom merah = tanggal merah, sel hitam = permintaan tidak jaga.
async function readColors(page, table) {
  const none = { holidays: [], requested: table.rows.map(() => []) };
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let pixels;
  try {
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch (err) {
    console.warn('Warna sel tidak terbaca', err);
    return none;
  }
  const at = (px, py) => {
    const [x, y] = viewport.convertToViewportPoint(px, py);
    const i = (Math.round(y) * canvas.width + Math.round(x)) * 4;
    return [pixels[i], pixels[i + 1], pixels[i + 2]];
  };
  const isRed = ([r, g, b]) => r > 190 && g < 90 && b < 90;
  const isBlack = ([r, g, b]) => r < 40 && g < 40 && b < 40;
  // Ambil beberapa titik di dalam sel; huruf bisa menutupi sebagian, jadi cukup mayoritas.
  const { cols } = table;
  const reach = cols.map((x, i) => 0.4 * Math.min(x - (cols[i - 1] ?? -Infinity), (cols[i + 1] ?? Infinity) - x));
  const cell = (row, col, test) => {
    let hits = 0;
    for (const dx of [-1, -0.5, 0, 0.5, 1]) {
      for (const dy of [0, 0.2, 0.4]) hits += test(at(cols[col] + dx * reach[col], row.y + dy * table.pitch));
    }
    return hits >= 9;
  };

  const holidays = [];
  table.cols.forEach((_, c) => {
    const red = table.rows.filter((r) => cell(r, c, isRed)).length;
    if (red > table.rows.length / 2) holidays.push(c + 1);
  });
  const requested = table.rows.map((r) => table.cols.map((_, c) => c + 1).filter((d) => cell(r, d - 1, isBlack)));
  return { holidays, requested };
}

function disambiguate(people) {
  const seen = new Map();
  for (const p of people) {
    const n = (seen.get(p.name) || 0) + 1;
    seen.set(p.name, n);
    if (n > 1) p.name = `${p.name} (${n})`;
  }
}
