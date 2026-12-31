import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import { getDatabase, ref, set, onValue } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-database.js";
import {
  FIREBASE_CONFIG, LOCAL_STORAGE_KEY, ALL_SUBTESTS,
  DAY_FEB28, DAY_APR1, isoToDayOffset, getTodayIso
} from "./config.js";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CALIBRATION_WINDOW = 7;
const VELOCITY_PRIOR_RATE = 1.0; // laju acuan awal (materi/hari) untuk kalibrasi Hari 1–6

function isValidIso(str) {
  return typeof str === 'string' && ISO_DATE_RE.test(str);
}

function isoToUtcMs(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffDaysIso(isoA, isoB) {
  if (!isValidIso(isoA) || !isValidIso(isoB)) return 0;
  return Math.round((isoToUtcMs(isoA) - isoToUtcMs(isoB)) / 86400000);
}

export function addDaysIso(iso, deltaDays) {
  const base = isValidIso(iso) ? iso : getTodayIso();
  const dt = new Date(isoToUtcMs(base) + deltaDays * 86400000);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createEmptySubtestData() {
  return { chapters: [], topics: [], dailyLogs: {}, velocityStartDate: '' };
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
  calendarEvents: [],
  calendarNotes: {},
  savedNews: [],

  // State navigasi & UI
  activeView: 'subtest',     // 'subtest' | 'tryout' | 'calendar'
  activeSubtest: 'PK',       // 'PU' | 'PPU' | 'PBM' | 'PK' | 'LBI' | 'LBE' | 'PM'
  activeTab: 'analytics',    // 'analytics' | 'checklist' | 'mastery'
  unit: 'percent',           // 'percent' | 'count'
  model: 'both',             // 'linear' | 'sigmoid' | 'both'
  chartRange: 'all',         // 'all' | 'month'
  chartMonthOffset: 0,       // 0 = bulan berjalan, -/+ = geser bulan
  velocityMode: 'auto',      // 'auto' | 'manual'
  baselineMode: false,       // true = centang dianggap penguasaan awal (tidak masuk laju)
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

// Normalisasi & migrasi otomatis skema Strategi A (Firebase-safe tanpa nilai null)
function normalizeSubtestVelocity(data, todayIso) {
  let migrated = false;
  const hasValidStart = isValidIso(data.velocityStartDate);
  if (!hasValidStart && data.velocityStartDate !== '') {
    data.velocityStartDate = '';
    migrated = true;
  }

  let hasCheckedBaseline = false;
  let earliestTrackedDate = '';

  data.topics.forEach(t => {
    if (!t || typeof t !== 'object') return;
    if (t.checked) {
      if (isValidIso(t.completedAt)) {
        if (t.isBaseline !== false) {
          t.isBaseline = false;
          migrated = true;
        }
        if (!earliestTrackedDate || t.completedAt < earliestTrackedDate) {
          earliestTrackedDate = t.completedAt;
        }
      } else {
        // Centang lama tanpa tanggal -> otomatis baseline agar laju tidak melonjak
        if (t.isBaseline !== true) {
          t.isBaseline = true;
          migrated = true;
        }
        if ('completedAt' in t) {
          delete t.completedAt;
          migrated = true;
        }
        hasCheckedBaseline = true;
      }
    } else {
      if ('completedAt' in t) {
        delete t.completedAt;
        migrated = true;
      }
      if ('isBaseline' in t) {
        delete t.isBaseline;
        migrated = true;
      }
    }
  });

  if (!isValidIso(data.velocityStartDate) && (hasCheckedBaseline || earliestTrackedDate)) {
    data.velocityStartDate = earliestTrackedDate || todayIso;
    migrated = true;
  }

  return migrated;
}

// Satu pintu untuk mengubah status centang topik agar completedAt & baseline selalu konsisten
export function setTopicChecked(topic, isChecked, { subtestId = state.activeSubtest, asBaseline = state.baselineMode } = {}) {
  if (!topic) return;
  const data = getActiveSubtestData(subtestId);
  const today = getTodayIso();

  if (isChecked) {
    topic.checked = true;
    if (asBaseline) {
      topic.isBaseline = true;
      delete topic.completedAt;
    } else {
      topic.isBaseline = false;
      topic.completedAt = today;
      if (!isValidIso(data.velocityStartDate)) {
        data.velocityStartDate = today;
      }
    }
  } else {
    topic.checked = false;
    delete topic.completedAt;
    delete topic.isBaseline;
  }
}

export function syncSubtestIntegrity(subtestId = state.activeSubtest) {
  const data = getActiveSubtestData(subtestId);
  if (!Array.isArray(data.chapters)) data.chapters = [];
  if (!Array.isArray(data.topics)) data.topics = [];
  if (!data.dailyLogs || typeof data.dailyLogs !== 'object') data.dailyLogs = {};
  if (typeof data.velocityStartDate !== 'string') data.velocityStartDate = '';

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

// Mesin laju otomatis Strategi A (Kalibrasi 7 Hari + Rolling 7 Hari Kalender + Laju Wajib)
export function computeVelocityStats(subtestId = state.activeSubtest) {
  const data = getActiveSubtestData(subtestId);
  const stats = computeSubtestStats(subtestId);
  const todayIso = getTodayIso();
  const todayOff = isoToDayOffset(todayIso);

  const daysToFeb28 = DAY_FEB28 - todayOff;
  const daysToApr1 = DAY_APR1 - todayOff;
  const isPastTheoryDeadline = daysToFeb28 <= 0;
  const targetDeadlineDay = !isPastTheoryDeadline ? DAY_FEB28 : DAY_APR1;
  const targetDeadlineLabel = !isPastTheoryDeadline ? '28 Feb 2027' : '01 Apr 2027';
  const daysToTarget = Math.max(0, targetDeadlineDay - todayOff);

  const requiredRate = stats.activeLeft <= 0
    ? 0
    : (daysToTarget > 0 ? stats.activeLeft / daysToTarget : stats.activeLeft);
  const requiredPerWeek = requiredRate * 7;

  const scopedTopics = state.deduplicated
    ? data.topics.filter(t => !t.isDuplicate)
    : data.topics;

  const startIso = isValidIso(data.velocityStartDate) ? data.velocityStartDate : '';
  const windowStartIso = addDaysIso(todayIso, -(CALIBRATION_WINDOW - 1));

  const dailyBuckets = [];
  const bucketMap = new Map();
  for (let i = CALIBRATION_WINDOW - 1; i >= 0; i--) {
    const iso = addDaysIso(todayIso, -i);
    const bucket = { iso, count: 0 };
    dailyBuckets.push(bucket);
    bucketMap.set(iso, bucket);
  }

  let completedInWindow = 0;
  let todayCompleted = 0;
  let baselineCount = 0;
  let trackedTotal = 0;

  scopedTopics.forEach(t => {
    if (!t.checked) return;
    if (t.isBaseline || !isValidIso(t.completedAt)) {
      baselineCount += 1;
      return;
    }
    trackedTotal += 1;
    if (t.completedAt === todayIso) todayCompleted += 1;
    if (t.completedAt >= windowStartIso && t.completedAt <= todayIso) {
      completedInWindow += 1;
      const bucket = bucketMap.get(t.completedAt);
      if (bucket) bucket.count += 1;
    }
  });

  const hasStarted = Boolean(startIso);
  const daysElapsed = hasStarted ? Math.max(0, diffDaysIso(todayIso, startIso)) + 1 : 0;
  const isCalibrating = hasStarted && daysElapsed < CALIBRATION_WINDOW;
  const calibrationDay = Math.min(CALIBRATION_WINDOW, daysElapsed);

  let velocity = 0;
  let rawAverage = 0;
  let priorWeight = 0;

  if (hasStarted) {
    if (isCalibrating) {
      priorWeight = CALIBRATION_WINDOW - calibrationDay;
      rawAverage = completedInWindow / calibrationDay;
      velocity = (completedInWindow + priorWeight * VELOCITY_PRIOR_RATE) / CALIBRATION_WINDOW;
    } else {
      rawAverage = completedInWindow / CALIBRATION_WINDOW;
      velocity = rawAverage;
    }
  }

  const deltaRate = velocity - requiredRate;
  const deltaPerWeek = deltaRate * 7;

  let status = 'OK';
  if (stats.activeTotal === 0) status = 'EMPTY';
  else if (stats.activeLeft === 0) status = 'DONE';
  else if (!hasStarted) status = 'NOT_STARTED';
  else if (velocity >= requiredRate - 0.01) status = 'SURPLUS';
  else if (velocity >= requiredRate * 0.80) status = 'CLOSE';
  else status = 'DEFICIT';

  return {
    hasStarted,
    startIso,
    todayIso,
    daysElapsed,
    calibrationDay,
    calibrationWindow: CALIBRATION_WINDOW,
    isCalibrating,
    priorRate: VELOCITY_PRIOR_RATE,
    priorWeight,
    completedInWindow,
    todayCompleted,
    baselineCount,
    trackedTotal,
    dailyBuckets,
    rawAverage,
    velocity,
    velocityPerWeek: velocity * 7,
    requiredRate,
    requiredPerWeek,
    deltaRate,
    deltaPerWeek,
    daysToFeb28,
    daysToApr1,
    daysToTarget,
    targetDeadlineDay,
    targetDeadlineLabel,
    isPastTheoryDeadline,
    status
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

// Muat payload (mendukung v1/v2/v3 & migrasi otomatis ke skema Strategi A)
export function applyPayloadToState(parsed) {
  if (!parsed || typeof parsed !== 'object') return { migrated: false };

  const nextSubtests = createCleanSubtests();
  const todayIso = getTodayIso();
  let migrated = false;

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
          topics: normalizeArray(src.topics).map(t => ({ ...t })),
          dailyLogs: (src.dailyLogs && typeof src.dailyLogs === 'object') ? src.dailyLogs : {},
          velocityStartDate: isValidIso(src.velocityStartDate) ? src.velocityStartDate : ''
        };
      }
    });
  } else if (parsed.topics !== undefined || parsed.chapters !== undefined) {
    nextSubtests.PK = {
      chapters: normalizeArray(parsed.chapters).map(c => ({
        name: c.name,
        shortName: c.shortName || c.name,
        groups: normalizeArray(c.groups)
      })),
      topics: normalizeArray(parsed.topics).map(t => ({ ...t })),
      dailyLogs: (parsed.dailyLogs && typeof parsed.dailyLogs === 'object') ? parsed.dailyLogs : {},
      velocityStartDate: ''
    };
    migrated = true;
  }

  state.subtests = nextSubtests;
  state.tryouts = normalizeArray(parsed.tryouts);
  if (parsed.tryoutTarget && !Number.isNaN(Number(parsed.tryoutTarget))) {
    state.tryoutTarget = Number(parsed.tryoutTarget);
  }
  state.calendarEvents = normalizeArray(parsed.calendarEvents);
  state.calendarNotes = (parsed.calendarNotes && typeof parsed.calendarNotes === 'object') ? parsed.calendarNotes : {};
  state.savedNews = normalizeArray(parsed.savedNews);

  ALL_SUBTESTS.forEach(s => {
    syncSubtestIntegrity(s.id);
    if (normalizeSubtestVelocity(state.subtests[s.id], todayIso)) {
      migrated = true;
    }
  });

  const curData = getActiveSubtestData();
  state.expandedChapters = new Set(curData.chapters.map(c => c.name));
  return { migrated };
}

export function resetAllToClean() {
  state.subtests = createCleanSubtests();
  state.tryouts = [];
  state.tryoutTarget = 700;
  state.selectedChapterName = '';
  state.expandedChapters.clear();
  state.checklistChapter = 'all';
  state.boardChapter = 'all';
  state.calendarEvents = [];
  state.calendarNotes = {};
  state.savedNews = [];
  state.chartRange = 'all';
  state.chartMonthOffset = 0;
  state.velocityMode = 'auto';
  state.baselineMode = false;
}

export function loadLocalState() {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      resetAllToClean();
      return;
    }
    const { migrated } = applyPayloadToState(JSON.parse(raw));
    if (migrated) saveLocalState();
  } catch (err) {
    console.warn("Gagal membaca localStorage:", err);
    resetAllToClean();
  }
}

export function saveLocalState() {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify({
      version: 3,
      subtests: state.subtests,
      tryouts: state.tryouts,
      tryoutTarget: state.tryoutTarget,
      calendarEvents: state.calendarEvents,
      calendarNotes: state.calendarNotes,
      savedNews: state.savedNews,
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
      version: 3,
      subtests: state.subtests,
      tryouts: state.tryouts,
      tryoutTarget: state.tryoutTarget,
      calendarEvents: state.calendarEvents,
      calendarNotes: state.calendarNotes,
      savedNews: state.savedNews,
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
        const { migrated } = applyPayloadToState(snapshot.val());
        isRemoteUpdating = false;
        saveLocalState();
        onDataChangeCallback();
        onStatusChangeCallback('saved');
        // Persist hasil migrasi baseline/velocityStartDate ke cloud sekali saja
        if (migrated) saveStateToCloud(true);
      } else {
        const hasAnyData =
          ALL_SUBTESTS.some(s => state.subtests[s.id].topics.length > 0 || state.subtests[s.id].chapters.length > 0) ||
          state.tryouts.length > 0 ||
          state.calendarEvents.length > 0 ||
          Object.keys(state.calendarNotes).length > 0;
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
  localStorage.removeItem(LOCAL_STORAGE_KEY);
  resetAllToClean();
  onDataChangeCallback();
}