import { MONTHS } from './parser.js';

const HEADS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Ahad'];
const INK = { pagi: '#a45200', siang: '#08697f', malam: '#46349a', lain: '#3a423d', cuti: '#2c6b34' };
const HEART = 'M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7.5-10 13z';

export async function drawCalendar(view) {
  await Promise.all(['400 20px Hind', '500 20px Hind', '700 20px Hind'].map((f) => document.fonts.load(f)));
  const W = 1600, pad = 70, headH = 62, cellW = (W - pad * 2) / 7, cellH = 190, top = 170;
  const lead = view.days[0].column;
  const weeks = Math.ceil((lead + view.days.length) / 7);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = top + headH + weeks * cellH + 110;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, W, canvas.height);
  c.textBaseline = 'alphabetic';

  // Judul, hati, bulan: dipusatkan sebagai satu kesatuan dan dikecilkan bila kepanjangan.
  const period = `${MONTHS[view.month - 1]} ${view.year}`;
  let size = 46;
  const heart = () => size * 1.75;
  const width = () => { c.font = `500 ${size}px Hind`; return c.measureText(view.title).width + heart() + c.measureText(period).width; };
  while (width() > W - pad * 2 && size > 18) size -= 2;
  let x = (W - width()) / 2;
  c.fillStyle = '#d42f77';
  c.fillText(view.title, x, 106);
  x += c.measureText(view.title).width;
  c.save();
  c.translate(x + heart() / 2 - size / 2, 106 - size * 0.8);
  c.scale(size / 24, size / 24);
  c.fill(new Path2D(HEART));
  c.restore();
  c.fillText(period, x + heart(), 106);

  c.textAlign = 'center';
  HEADS.forEach((h, i) => {
    c.fillStyle = '#eef0ee';
    c.fillRect(pad + i * cellW, top, cellW, headH);
    c.fillStyle = i === 6 ? '#c62828' : '#26302a';
    c.font = '500 27px Hind';
    c.fillText(h, pad + (i + 0.5) * cellW, top + 41);
  });

  for (const d of view.days) {
    const i = lead + d.day - 1;
    const cx = pad + (i % 7) * cellW, cy = top + headH + Math.floor(i / 7) * cellH, mid = cx + cellW / 2;
    if (d.off) { c.fillStyle = '#d8ead2'; c.fillRect(cx, cy, cellW, cellH); }
    c.textAlign = 'left';
    c.font = `${d.holiday ? 700 : 400} 26px Hind`;
    c.fillStyle = d.holiday ? '#c62828' : '#56605a';
    c.fillText(d.day, cx + 14, cy + 36);
    c.textAlign = 'center';
    if (d.changed) {
      c.font = '400 23px Hind';
      c.fillStyle = '#56605a';
      const text = d.original || 'Libur';
      const w = c.measureText(text).width;
      c.fillText(text, cx + cellW - 16 - w / 2, cy + 36);
      c.fillRect(cx + cellW - 18 - w, cy + 27, w + 4, 2);
    }
    if (d.code) {
      c.font = '700 50px Hind';
      c.fillStyle = INK[d.kind];
      c.fillText(d.code, mid, cy + 100, cellW - 16);
      const sub = d.kind === 'cuti' ? 'Cuti' : d.place;
      c.font = '400 22px Hind';
      c.fillStyle = '#3a423d';
      if (sub) c.fillText(sub, mid, cy + 133);
      if (d.time) c.fillText(`${d.time[0]}–${d.time[1]}`, mid, cy + (sub ? 163 : 133));
    }
  }

  c.strokeStyle = '#26302a';
  c.lineWidth = 2;
  const bottom = top + headH + weeks * cellH;
  c.beginPath();
  for (let i = 0; i <= 7; i++) { c.moveTo(pad + i * cellW, top); c.lineTo(pad + i * cellW, bottom); }
  for (const y of [top, ...Array.from({ length: weeks + 1 }, (_, i) => top + headH + i * cellH)]) { c.moveTo(pad - 1, y); c.lineTo(W - pad + 1, y); }
  c.stroke();

  c.fillStyle = '#d8ead2';
  c.fillRect(pad, bottom + 32, 34, 28);
  c.textAlign = 'left';
  c.fillStyle = '#3a423d';
  c.font = '400 24px Hind';
  c.fillText('Libur atau cuti', pad + 46, bottom + 55);
  c.textAlign = 'right';
  c.fillText(view.summary, W - pad, bottom + 55);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Gambar gagal dibuat'))), 'image/png'));
}

const p2 = (n) => String(n).padStart(2, '0');
const esc = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');

// Jam di jadwal adalah WIB (UTC+7, tanpa perubahan musim), disimpan sebagai UTC.
function stamp(year, month, day, time) {
  const [h, m] = time.split('.').map(Number);
  const d = new Date(Date.UTC(year, month - 1, day, h - 7, m));
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}00Z`;
}

function dateOnly(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  return `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
}

export function buildIcs(view) {
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const slug = view.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jadwal Jaga//ID', 'CALSCALE:GREGORIAN'];
  for (const d of view.days.filter((k) => !k.off)) {
    out.push('BEGIN:VEVENT', `UID:${view.year}${p2(view.month)}${p2(d.day)}-${slug}@jadwal-jaga`, `DTSTAMP:${now}`);
    if (d.time) {
      const [start, end] = d.time;
      out.push(`DTSTART:${stamp(view.year, view.month, d.day, start)}`,
        `DTEND:${stamp(view.year, view.month, d.day + (end <= start ? 1 : 0), end)}`);
    } else {
      out.push(`DTSTART;VALUE=DATE:${dateOnly(view.year, view.month, d.day)}`,
        `DTEND;VALUE=DATE:${dateOnly(view.year, view.month, d.day + 1)}`);
    }
    out.push(`SUMMARY:${esc(`Jaga ${d.code}${d.place ? ` ${d.place}` : ''}`)}`, 'END:VEVENT');
  }
  out.push('END:VCALENDAR', '');
  return new Blob([out.join('\r\n')], { type: 'text/calendar' });
}
