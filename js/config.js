// Konfigurasi Firebase Realtime Database (nvo1-d4dd2)
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyB1L0Qk6UpgGs3gXIaE5ZuALGyEx-SkAlA",
  authDomain: "nvo1-d4dd2.firebaseapp.com",
  databaseURL: "https://nvo1-d4dd2-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "nvo1-d4dd2",
  storageBucket: "nvo1-d4dd2.firebasestorage.app",
  messagingSenderId: "847709069788",
  appId: "1:847709069788:web:8984a7dc1ed04bc4c8af19",
  measurementId: "G-TK3YFXG4F6"
};

export const LOCAL_STORAGE_KEY = 'nvo_utbk_tracker_v2';

// Struktur Subtest UTBK-SNBT
export const SUBTEST_GROUPS = [
  {
    id: 'TPS',
    label: 'TPS',
    fullLabel: 'Tes Potensi Skolastik',
    items: [
      { id: 'PU',  code: 'PU',  name: 'Penalaran Umum' },
      { id: 'PPU', code: 'PPU', name: 'Pengetahuan & Pemahaman Umum' },
      { id: 'PBM', code: 'PBM', name: 'Pemahaman Bacaan & Menulis' },
      { id: 'PK',  code: 'PK',  name: 'Pengetahuan Kuantitatif' }
    ]
  },
  {
    id: 'TL',
    label: 'TL',
    fullLabel: 'Tes Literasi',
    items: [
      { id: 'LBI', code: 'LBI', name: 'Literasi Bahasa Indonesia' },
      { id: 'LBE', code: 'LBE', name: 'Literasi Bahasa Inggris' },
      { id: 'PM',  code: 'PM',  name: 'Penalaran Matematika' }
    ]
  }
];

export const ALL_SUBTESTS = SUBTEST_GROUPS.flatMap(g =>
  g.items.map(item => ({ ...item, category: g.id, categoryLabel: g.fullLabel }))
);

export const SUBTEST_MAP = Object.fromEntries(ALL_SUBTESTS.map(s => [s.id, s]));

// Konstanta & Utilitas Tanggal
export const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const BASE_DATE_UTC = Date.UTC(2026, 7, 25); // 25 Agu 2026

export function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getTodayIso() {
  return toIsoDate(new Date());
}

export function isoToDayOffset(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - BASE_DATE_UTC) / MS_PER_DAY);
}

export function formatDateFromOffset(offset) {
  const d = new Date(BASE_DATE_UTC + Math.round(offset) * MS_PER_DAY);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function formatIsoShort(isoStr) {
  if (!isoStr) return '-';
  const [y, m, d] = isoStr.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${d} ${months[(m || 1) - 1]} ${y}`;
}

export const DAY_START = isoToDayOffset("2026-08-25");
export const DAY_OKT19 = isoToDayOffset("2026-10-19");
export const DAY_NOV22 = isoToDayOffset("2026-11-22");
export const DAY_DES22 = isoToDayOffset("2026-12-22");
export const DAY_JAN1  = isoToDayOffset("2027-01-01");
export const DAY_FEB28 = isoToDayOffset("2027-02-28");
export const DAY_APR1  = isoToDayOffset("2027-04-01");

// Format & Keamanan Teks
export function formatNum(val, dec = 1) {
  return Number(val || 0).toFixed(dec).replace('.', ',');
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Ambil warna tema dari css/theme.css secara dinamis untuk Chart.js
export function getThemeColor(varName, fallback = '#0099e6') {
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return val || fallback;
}

// Pengaturan Folder Gambar Transisi (Otomatis membaca isi ./assets/loading/)
export const TRANSITION_MEDIA = {
  folder: './assets/loading',        // Path folder gambar dari root proyek
  githubRepo: 'nvo-afks/nvo',        // Untuk deteksi otomatis saat live di GitHub Pages
  githubBranch: 'main',
  mode: 'cycle',                     // 'cycle' (ganti urut tiap klik) | 'random' (acak) | 'first' (gambar pertama)
  cacheKey: 'nvo_loading_imgs_v1'
};