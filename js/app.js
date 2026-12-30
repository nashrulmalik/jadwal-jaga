import { parseSchedule, MONTHS, ScheduleError } from './parser.js';
import { describe, KNOWN_CODES } from './shifts.js';
import { drawCalendar, buildIcs } from './export.js';

const $ = (id) => document.getElementById(id);
const STORE = 'jadwal-jaga-v1';
// edits: { "2027-01|nama": { "14": { from: "P1", to: "S2" } } }
let state = { months: [], monthKey: '', name: '', titles: {}, edits: {}, filename: '' };
let editingDay = null;

try {
  state = { ...state, ...JSON.parse(localStorage.getItem(STORE) || '{}') };
} catch { /* penyimpanan rusak atau diblokir: mulai dari kosong */ }

function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* mode privat */ }
}

const month = () => state.months.find((m) => m.key === state.monthKey);
const person = () => month()?.people.find((p) => p.name === state.name);
const editKey = () => `${state.monthKey}|${state.name}`;
const defaultTitle = () => `Jadwal Jaga ${state.name}`;

function buildView() {
  const m = month(), p = person();
  const edits = state.edits[editKey()] || {};
  const days = p.days.map((original, i) => {
    const day = i + 1;
    const edit = edits[day];
    // Kalau PDF revisi sudah mengubah sel ini, perubahan manual yang lama tidak dipakai lagi.
    const changed = Boolean(edit && edit.from === original && edit.to !== original);
    const weekday = new Date(m.year, m.month - 1, day).getDay();
    return {
      day, original, changed, weekday,
      column: (weekday + 6) % 7,
      holiday: weekday === 0 || m.holidays.includes(day),
      requested: p.requested.includes(day),
      ...describe(changed ? edit.to : original, m.times),
    };
  });
  const count = (k) => days.filter((d) => d.kind === k).length;
  const summary = [['pagi', 'pagi'], ['siang', 'siang'], ['malam', 'malam'], ['lain', 'lainnya'], ['cuti', 'cuti'], ['libur', 'libur']]
    .filter(([k]) => count(k)).map(([k, label]) => `${count(k)} ${label}`).join(', ');
  return { name: p.name, title: (state.titles[state.name] ?? '').trim() || defaultTitle(), year: m.year, month: m.month, days, summary };
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}

function render() {
  const m = month();
  $('upload').classList.toggle('compact', Boolean(m));
  $('upload-label').textContent = m ? 'Ganti PDF' : 'Pilih PDF jadwal';
  $('file-info').textContent = m ? state.filename : '';
  $('sample').hidden = Boolean(m);
  $('intro').hidden = Boolean(m);
  $('controls').hidden = !m;
  $('picker').hidden = !m || Boolean(person());
  $('result').hidden = !person();
  if (!m) return;

  $('month-field').hidden = state.months.length < 2;
  $('month').replaceChildren(...state.months.map((x) => new Option(`${MONTHS[x.month - 1]} ${x.year}`, x.key, false, x.key === m.key)));
  const placeholder = new Option('Pilih nama', '', true, !person());
  placeholder.disabled = true;
  $('name').replaceChildren(placeholder, ...m.people.map((p) => new Option(p.name, p.name, false, p.name === state.name)));
  $('mismatch').hidden = !m.weekdayMismatch;

  if (!person()) {
    $('picker-title').textContent = `Jadwal siapa untuk ${MONTHS[m.month - 1]} ${m.year}?`;
    $('names').replaceChildren(...m.people.map((p) => {
      const b = el('button', 'name-chip', p.name);
      b.type = 'button';
      b.onclick = () => choose(p.name);
      return b;
    }));
    return;
  }
  renderCalendar();
}

function renderCalendar() {
  const view = buildView();
  if (document.activeElement !== $('title')) $('title').value = view.title;
  $('title-size').textContent = $('title').value || defaultTitle();
  $('period').textContent = `${MONTHS[view.month - 1]} ${view.year}`;
  $('summary').textContent = view.summary;

  const today = new Date();
  const isToday = (d) => today.getFullYear() === view.year && today.getMonth() + 1 === view.month && today.getDate() === d;
  const blanks = (n) => Array.from({ length: n }, () => el('div', 'cell blank'));
  const cells = view.days.map((d) => {
    const b = el('button', `cell ${d.kind}${d.off ? ' off' : ''}${d.holiday ? ' holiday' : ''}${isToday(d.day) ? ' today' : ''}`);
    b.type = 'button';
    b.dataset.day = d.day;
    b.append(el('span', 'date', d.day));
    if (d.changed) b.append(el('s', 'was', d.original || 'Libur'));
    if (d.code) b.append(el('span', 'code', d.code));
    const sub = d.kind === 'cuti' ? 'Cuti' : d.place;
    if (sub) b.append(el('span', 'place', sub));
    if (d.time) b.append(el('span', 'time', `${d.time[0]}–${d.time[1]}`));
    b.setAttribute('aria-label', `${d.day} ${MONTHS[view.month - 1]}, ${describeText(d)}. Ubah`);
    b.onclick = () => openEditor(d);
    return b;
  });
  const lead = view.days[0].column;
  const tail = (7 - ((lead + cells.length) % 7)) % 7;
  $('grid').style.setProperty('--weeks', (lead + cells.length + tail) / 7);
  $('grid').replaceChildren(...blanks(lead), ...cells, ...blanks(tail));
}

function describeText(d) {
  if (d.off) return d.kindLabel;
  return [d.code, d.place, d.time && `${d.time[0]}–${d.time[1]}`].filter(Boolean).join(', ');
}

function choose(name) {
  state.name = name;
  save();
  render();
  $('name').focus({ preventScroll: true });
}

function openEditor(d) {
  editingDay = d;
  const m = month();
  const weekday = new Intl.DateTimeFormat('id-ID', { weekday: 'long' }).format(new Date(m.year, m.month - 1, d.day)).replace('Minggu', 'Ahad');
  $('editor-title').textContent = `${weekday}, ${d.day} ${MONTHS[m.month - 1]}`;
  $('editor-info').textContent = describeText(d)
    + (d.requested ? '. Di PDF ditandai sebagai permintaan tidak jaga' : '')
    + (d.changed ? `. Di PDF: ${d.original || 'Libur'}` : '');
  const used = m.people.flatMap((p) => p.days).filter(Boolean);
  const codes = [...new Set([...KNOWN_CODES, ...used])];
  $('codes').replaceChildren(...['', ...codes].map((code) => {
    const b = el('button', 'code-chip', code || 'Libur');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(code === d.code));
    b.onclick = () => applyEdit(code);
    return b;
  }));
  $('custom').value = '';
  $('restore').hidden = !d.changed;
  $('editor').showModal();
}

function applyEdit(code) {
  const { day, original } = editingDay;
  const edits = (state.edits[editKey()] ||= {});
  if (code === original) delete edits[day];
  else edits[day] = { from: original, to: code };
  save();
  $('editor').close();
  renderCalendar();
  $('grid').querySelector(`[data-day="${day}"]`)?.focus();
}

function showError(text) {
  $('error').textContent = text;
  $('error').hidden = !text;
}

async function loadFile(file) {
  if (!file) return;
  showError('');
  document.body.setAttribute('aria-busy', 'true');
  $('upload-label').textContent = 'Membaca PDF…';
  try {
    const months = await parseSchedule(new Uint8Array(await file.arrayBuffer()), file.name);
    state.months = months;
    state.filename = file.name;
    if (!month()) state.monthKey = months[0].key;
    if (!person()) state.name = '';
    save();
  } catch (err) {
    if (!(err instanceof ScheduleError)) console.error(err);
    showError(err instanceof ScheduleError ? err.message : 'PDF gagal dibaca. Coba muat ulang halaman, lalu pilih filenya lagi.');
  } finally {
    document.body.removeAttribute('aria-busy');
    $('file').value = '';
    render();
  }
}

function download(blob, name) {
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const fileBase = (v) => `Jadwal ${v.name.replace(/[\\/:*?"<>|.]+/g, '').trim()} ${MONTHS[v.month - 1]} ${v.year}`;

$('file').onchange = (e) => loadFile(e.target.files[0]);
$('sample').onclick = async () => {
  try {
    const res = await fetch('contoh.pdf');
    if (!res.ok) throw new Error(res.status);
    await loadFile(new File([await res.blob()], 'contoh.pdf'));
  } catch {
    showError('Contoh PDF gagal diunduh. Periksa koneksi internet, lalu coba lagi.');
  }
};
$('month').onchange = (e) => {
  state.monthKey = e.target.value;
  if (!person()) state.name = '';
  save();
  render();
};
$('name').onchange = (e) => choose(e.target.value);
$('title').oninput = (e) => {
  state.titles[state.name] = e.target.value;
  $('title-size').textContent = e.target.value || defaultTitle();
  save();
};
$('title').onblur = () => renderCalendar();
$('title').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('png').onclick = async () => {
  try {
    const view = buildView();
    download(await drawCalendar(view), `${fileBase(view)}.png`);
  } catch (err) { console.error(err); showError('Gambar gagal dibuat. Coba lagi, atau pakai tombol Cetak.'); }
};
$('ics').onclick = () => { const v = buildView(); download(buildIcs(v), `${fileBase(v)}.ics`); };
$('print').onclick = () => window.print();

const probe = new File([''], 'a.png', { type: 'image/png' });
$('share').hidden = !navigator.canShare?.({ files: [probe] });
$('share').onclick = async () => {
  try {
    const view = buildView();
    await navigator.share({ files: [new File([await drawCalendar(view)], `${fileBase(view)}.png`, { type: 'image/png' })] });
  } catch (err) {
    if (err.name !== 'AbortError') showError('Gagal membagikan. Pakai Simpan gambar, lalu kirim dari galeri.');
  }
};

$('editor-form').onsubmit = (e) => {
  e.preventDefault();
  const code = $('custom').value.trim();
  if (code) applyEdit(code);
};
$('restore').onclick = () => applyEdit(editingDay.original);
$('close').onclick = () => $('editor').close();
$('editor').onclick = (e) => { if (e.target === $('editor')) $('editor').close(); };

addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  loadFile(e.dataTransfer.files[0]);
});

render();
