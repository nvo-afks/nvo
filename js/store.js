import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getDatabase, ref, set, onValue } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";
import { FIREBASE_CONFIG, LOCAL_STORAGE_KEY, ALL_SUBTESTS, getTodayIso } from "./config.js";

function createEmptySubtestData() {
  return { chapters: [], topics: [], dailyLogs: {} };
}

export function createCleanSubtests() {
  const obj = {};
  ALL_SUBTESTS.forEach(s => { obj[s.id] = createEmptySubtestData(); });
  return obj;
}

export const state = {
  // Data tersinkronisasi (default bersih total sebelum login)
  subtests: createCleanSubtests(),
  tryouts: [],
  tryoutTarget: 700,

  // State navigasi & UI
  activeView: 'subtest',     // 'subtest' | 'tryout'
  activeSubtest: 'PK',       // 'PU' | 'PPU' | 'PBM' | 'PK' | 'LBI' | 'LBE' | 'PM'
  activeTab: 'analytics',    // 'analytics' | 'checklist' | 'mastery'
  unit: 'percent',           // 'percent' | 'count'
  model: 'both',             // 'linear' | 'sigmoid' | 'both'
  rate: 1.17,
  deduplicated: false,

  // Filter & pilihan aktif
  selectedChapterName: '',
  expandedChapters: new Set(),
  checklistSearch: '',
  checklistChapter: 'all',
  checklistStatus: 'all',
  boardSearch: '',
  boardChapter: 'all',
  tryoutSearch: ''
};

// Firebase runtime handles
let db = null;
let auth = null;
let currentUser = null;
let unsubscribeRtdb = null;
let saveTimeout = null;
let isRemoteUpdating = false;
let onDataChangeCallback = () => {};
let onStatusChangeCallback = () => {};
let onToastCallback = () => {};

export function getCurrentUser() { return currentUser; }

export function getActiveSubtestData(subtestId = state.activeSubtest) {
  if (!state.subtests[subtestId]) {
    state.subtests[subtestId] = createEmptySubtestData();
  }
  return state.subtests[subtestId];
}

export function normalizeArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val.filter(Boolean) : Object.values(val).filter(Boolean);
}

export function syncSubtestIntegrity(subtestId = state.activeSubtest) {
  const data = getActiveSubtestData(subtestId);
  if (!Array.isArray(data.chapters)) data.chapters = [];
  if (!Array.isArray(data.topics)) data.topics = [];
  if (!data.dailyLogs || typeof data.dailyLogs !== 'object') data.dailyLogs = {};

  const chMap = new Map(data.chapters.map(c => [c.name, c]));
  data.topics.forEach(t => {
    if (!t.chapter) return;
    if (!chMap.has(t.chapter)) {
      const newCh = {
        name: t.chapter,
        shortName: t.chapter.length > 20 ? t.chapter.slice(0, 18) + '…' : t.chapter,
        groups: []
      };
      data.chapters.push(newCh);
      chMap.set(t.chapter, newCh);
    }
    const chObj = chMap.get(t.chapter);
    if (!Array.isArray(chObj.groups)) chObj.groups = [];
    if (t.group && !chObj.groups.includes(t.group)) chObj.groups.push(t.group);
  });

  if (subtestId === state.activeSubtest) {
    if (data.chapters.length > 0 && !data.chapters.some(c => c.name === state.selectedChapterName)) {
      state.selectedChapterName = data.chapters[0].name;
    } else if (data.chapters.length === 0) {
      state.selectedChapterName = '';
    }
  }
}

export function getShortChapterName(chName, subtestId = state.activeSubtest) {
  const data = getActiveSubtestData(subtestId);
  const found = data.chapters.find(c => c.name === chName);
  return found?.shortName || chName;
}

export function getGroupsForChapter(chName, subtestId = state.activeSubtest) {
  const data = getActiveSubtestData(subtestId);
  const chObj = data.chapters.find(c => c.name === chName);
  const list = Array.isArray(chObj?.groups) ? [...chObj.groups] : [];
  data.topics.filter(t => t.chapter === chName).forEach(t => {
    if (t.group && !list.includes(t.group)) list.push(t.group);
  });
  return list;
}

// Hitung statistik untuk 1 subtest
export function computeSubtestStats(subtestId = state.activeSubtest) {
  const data = getActiveSubtestData(subtestId);
  const rawTotal = data.topics.length;
  const rawDone = data.topics.filter(t => t.checked).length;
  const rawLeft = rawTotal - rawDone;

  const nonDupTopics = data.topics.filter(t => !t.isDuplicate);
  const effTotal = nonDupTopics.length;
  const effDone = nonDupTopics.filter(t => t.checked).length;
  const effLeft = effTotal - effDone;

  const activeTotal = state.deduplicated ? effTotal : rawTotal;
  const activeDone = state.deduplicated ? effDone : rawDone;
  const activeLeft = activeTotal - activeDone;
  const activePct = activeTotal > 0 ? (activeDone / activeTotal) * 100 : 0;

  const byChapter = data.chapters.map(chObj => {
    const items = data.topics.filter(t => t.chapter === chObj.name);
    const filtered = state.deduplicated ? items.filter(t => !t.isDuplicate) : items;
    const done = filtered.filter(t => t.checked).length;
    const total = filtered.length;
    const left = total - done;
    const pct = total > 0 ? (done / total) * 100 : 0;

    const nonDupItems = items.filter(t => !t.isDuplicate);
    const effChDone = nonDupItems.filter(t => t.checked).length;
    const effChTotal = nonDupItems.length;
    const dupCount = items.length - effChTotal;
    const groupsCount = getGroupsForChapter(chObj.name, subtestId).length;

    return {
      name: chObj.name,
      shortName: chObj.shortName || chObj.name,
      done, left, total, pct,
      rawDone: items.filter(t => t.checked).length,
      rawTotal: items.length,
      rawLeft: items.length - items.filter(t => t.checked).length,
      effDone: effChDone,
      effTotal: effChTotal,
      dupCount,
      groupsCount,
      remainingItems: items.filter(t => !t.checked)
    };
  });

  return {
    rawTotal, rawDone, rawLeft,
    effTotal, effDone, effLeft,
    activeTotal, activeDone, activeLeft, activePct,
    byChapter
  };
}

// Hitung statistik Tryout
export function computeTryoutStats() {
  const sortedAsc = [...state.tryouts].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || 0) - (b.createdAt || 0));
  const count = sortedAsc.length;
  if (count === 0) {
    return { count: 0, latest: null, delta: null, avg: 0, best: null, worst: null, sortedAsc: [], sortedDesc: [], subtestAverages: {} };
  }

  const scores = sortedAsc.map(t => Number(t.score) || 0);
  const avg = scores.reduce((a, b) => a + b, 0) / count;
  const latest = sortedAsc[count - 1];
  const prev = count > 1 ? sortedAsc[count - 2] : null;
  const delta = prev ? (Number(latest.score) - Number(prev.score)) : null;

  let best = sortedAsc[0];
  let worst = sortedAsc[0];
  sortedAsc.forEach(t => {
    if (Number(t.score) > Number(best.score)) best = t;
    if (Number(t.score) < Number(worst.score)) worst = t;
  });

  // Rata-rata per subtest dari entri TO yang memiliki rincian nilai subtest
  const subtestAverages = {};
  ALL_SUBTESTS.forEach(s => {
    const vals = sortedAsc
      .map(t => t.subScores?.[s.id])
      .filter(v => v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v)))
      .map(Number);
    subtestAverages[s.id] = vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  });

  return {
    count,
    latest,
    delta,
    avg,
    best,
    worst,
    sortedAsc,
    sortedDesc: [...sortedAsc].reverse(),
    subtestAverages
  };
}

// Muat payload (mendukung format baru multi-subtest & migrasi otomatis format lama PK)
export function applyPayloadToState(parsed) {
  const nextSubtests = createCleanSubtests();

  if (parsed.subtests && typeof parsed.subtests === 'object') {
    ALL_SUBTESTS.forEach(s => {
      const src = parsed.subtests[s.id];
      if (src) {
        nextSubtests[s.id] = {
          chapters: normalizeArray(src.chapters).map(c => ({
            name: c.name,
            shortName: c.shortName || c.name,
            groups: normalizeArray(c.groups)
          })),
          topics: normalizeArray(src.topics),
          dailyLogs: (src.dailyLogs && typeof src.dailyLogs === 'object') ? src.dailyLogs : {}
        };
      }
    });
  } else if (parsed.topics !== undefined || parsed.chapters !== undefined) {
    // Migrasi otomatis data lama (sebelum fitur multi-subtest) ke PK
    nextSubtests.PK = {
      chapters: normalizeArray(parsed.chapters).map(c => ({
        name: c.name,
        shortName: c.shortName || c.name,
        groups: normalizeArray(c.groups)
      })),
      topics: normalizeArray(parsed.topics),
      dailyLogs: (parsed.dailyLogs && typeof parsed.dailyLogs === 'object') ? parsed.dailyLogs : {}
    };
  }

  state.subtests = nextSubtests;
  state.tryouts = normalizeArray(parsed.tryouts);
  if (parsed.tryoutTarget && !Number.isNaN(Number(parsed.tryoutTarget))) {
    state.tryoutTarget = Number(parsed.tryoutTarget);
  }

  ALL_SUBTESTS.forEach(s => syncSubtestIntegrity(s.id));
  const curData = getActiveSubtestData();
  state.expandedChapters = new Set(curData.chapters.map(c => c.name));
}

export function resetAllToClean() {
  state.subtests = createCleanSubtests();
  state.tryouts = [];
  state.tryoutTarget = 700;
  state.selectedChapterName = '';
  state.expandedChapters.clear();
  state.checklistChapter = 'all';
  state.boardChapter = 'all';
}

export function loadLocalState() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      resetAllToClean();
      return;
    }
    applyPayloadToState(JSON.parse(raw));
  } catch (err) {
    console.warn("Gagal membaca localStorage:", err);
    resetAllToClean();
  }
}

export function saveLocalState() {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({
      version: 2,
      subtests: state.subtests,
      tryouts: state.tryouts,
      tryoutTarget: state.tryoutTarget,
      updatedAt: new Date().toISOString()
    }));
  } catch (err) {
    console.warn("Gagal menyimpan localStorage:", err);
  }
}

export function recordTodayLog(subtestId = state.activeSubtest) {
  const data = getActiveSubtestData(subtestId);
  const stats = computeSubtestStats(subtestId);
  if (stats.rawTotal === 0) return;
  data.dailyLogs[getTodayIso()] = {
    done: stats.rawDone,
    total: stats.rawTotal,
    doneDedup: stats.effDone,
    totalDedup: stats.effTotal
  };
}

export function triggerAutoSave({ recordLog = true } = {}) {
  if (recordLog && state.activeView === 'subtest') {
    recordTodayLog(state.activeSubtest);
  }
  saveLocalState();
  if (isRemoteUpdating) return;

  if (!db || !currentUser) {
    onStatusChangeCallback('local');
    return;
  }

  onStatusChangeCallback('saving');
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => { saveStateToCloud(false); }, 300);
}

export async function saveStateToCloud(silent = false) {
  if (!db || !currentUser) {
    onStatusChangeCallback('local');
    return;
  }
  try {
    const userDataRef = ref(db, `users/${currentUser.uid}/utbk_progress`);
    await set(userDataRef, {
      version: 2,
      subtests: state.subtests,
      tryouts: state.tryouts,
      tryoutTarget: state.tryoutTarget,
      updatedAt: new Date().toISOString()
    });
    onStatusChangeCallback('saved');
  } catch (err) {
    console.error("Gagal menyimpan ke Realtime Database:", err);
    onStatusChangeCallback('error');
    if (!silent) onToastCallback('Gagal sinkron ke cloud, perubahan tetap aman di lokal.', 'error');
  }
}

export function initFirebase({ onDataChange, onStatusChange, onToast }) {
  onDataChangeCallback = onDataChange;
  onStatusChangeCallback = onStatusChange;
  onToastCallback = onToast;

  try {
    const app = initializeApp(FIREBASE_CONFIG);
    auth = getAuth(app);
    db = getDatabase(app);

    onAuthStateChanged(auth, (user) => {
      currentUser = user;
      if (unsubscribeRtdb) {
        unsubscribeRtdb();
        unsubscribeRtdb = null;
      }

      if (currentUser) {
        subscribeToRealtimeDb();
      } else {
        onStatusChangeCallback('local');
        onDataChangeCallback();
      }
    });
  } catch (err) {
    console.error("Firebase init error:", err);
    onStatusChangeCallback('error');
  }
}

function subscribeToRealtimeDb() {
  if (!db || !currentUser) return;
  const userDataRef = ref(db, `users/${currentUser.uid}/utbk_progress`);

  unsubscribeRtdb = onValue(
    userDataRef,
    (snapshot) => {
      if (snapshot.exists()) {
        isRemoteUpdating = true;
        applyPayloadToState(snapshot.val());
        isRemoteUpdating = false;
        saveLocalState();
        onDataChangeCallback();
        onStatusChangeCallback('saved');
      } else {
        // Jika database cloud benar-benar kosong, simpan data lokal hanya jika sudah terisi
        const hasAnyData = ALL_SUBTESTS.some(s => state.subtests[s.id].topics.length > 0 || state.subtests[s.id].chapters.length > 0) || state.tryouts.length > 0;
        if (hasAnyData) saveStateToCloud(true);
        else onStatusChangeCallback('saved');
        onDataChangeCallback();
      }
    },
    (error) => {
      console.error("Realtime Database read error:", error);
      onStatusChangeCallback('error');
      if (error.code === 'PERMISSION_DENIED') {
        onToastCallback('Akses ditolak Rules Firebase. Cek UID di tab Rules.', 'error');
      }
    }
  );
}

export async function loginWithEmail(email, password) {
  if (!auth) throw new Error('Firebase belum siap.');
  return signInWithEmailAndPassword(auth, email, password);
}

export async function logoutAccount() {
  if (!auth) return;
  await signOut(auth);
  // Bersihkan tampilan dan cache lokal saat keluar agar kembali bersih
  localStorage.removeItem(LOCAL_STORAGE_KEY);
  resetAllToClean();
  onDataChangeCallback();
}