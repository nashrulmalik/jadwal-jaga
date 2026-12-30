// Arti kode shift. Jam bawaan di sini hanya cadangan: kalau PDF punya
// keterangan jam ("P : 07.20 - 14.20"), jam dari PDF yang dipakai.
export const DEFAULT_TIMES = {
  P: ['07.20', '14.20'],
  S: ['14.00', '21.00'],
  M: ['20.40', '07.40'],
  '(P)': ['07.30', '14.30'],
  '(S)': ['13.00', '20.00'],
  P4: ['08.00', '15.00'],
  PCU: ['07.30', '14.30'],
  T: ['11.00', '18.00'],
  TU: ['11.00', '18.00'],
  'T(HD)': ['09.00', '16.00'],
};

const PLACES = {
  P1: 'UGD', S1: 'UGD', M1: 'UGD',
  P2: 'Triage', S2: 'Triage', M2: 'Triage',
  P3: 'Bangsal', S3: 'Bangsal', M3: 'Bangsal',
  P4: 'Klinik umum', PCU: 'MCU',
  '(P)': 'Manajemen', '(S)': 'Manajemen',
  T: 'Tanggung', TU: 'Tanggung UGD', 'T(HD)': 'Tanggung HD',
  I: 'Struktural', OC: 'On call',
  PO: 'Orientasi', SO: 'Orientasi', MO: 'Orientasi',
};

export const KNOWN_CODES = ['P1', 'P2', 'P3', 'P4', 'S1', 'S2', 'S3', 'M1', 'M2', 'M3',
  '(P)', '(S)', 'Pcu', 'T', 'TU', 'C'];

const KIND_LABEL = {
  pagi: 'Pagi', siang: 'Siang', malam: 'Malam', lain: 'Lainnya', cuti: 'Cuti', libur: 'Libur',
};

function kindOf(key) {
  if (!key) return 'libur';
  if (key === 'C') return 'cuti';
  if (/^\(?P/.test(key)) return 'pagi';
  if (/^\(?S/.test(key) || /^T/.test(key)) return 'siang';
  if (/^M/.test(key)) return 'malam';
  return 'lain';
}

export function describe(code, times = {}) {
  const key = code.toUpperCase().replace(/\s/g, '');
  const kind = kindOf(key);
  const off = kind === 'libur' || kind === 'cuti';
  // P1, P2, Po memakai jam P; kode seperti P4 dan Pcu punya jam sendiri.
  const lookup = (table) => table[key] || (/^[PSM](\d|O)$/.test(key) ? table[key[0]] : null);
  return {
    code, kind, off,
    kindLabel: KIND_LABEL[kind],
    place: PLACES[key] || '',
    time: off ? null : lookup(times) || lookup(DEFAULT_TIMES) || null,
  };
}
