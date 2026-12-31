import { ALL_SUBTESTS, SUBTEST_MAP, TRANSITION_MEDIA, getTodayIso } from "./config.js";
import {
  state, getCurrentUser, getActiveSubtestData, getGroupsForChapter,
  computeVelocityStats, setTopicChecked,
  loadLocalState, resetAllToClean, triggerAutoSave, initFirebase,
  loginWithEmail, logoutAccount, applyPayloadToState
} from "./store.js";
import { renderLineChart, renderChapterBarChart, renderMasteryCharts, renderTryoutCharts, getChartMonthBounds } from "./charts.js";
import { updateCountdownAndKPIs, renderChapterDetailPanel, renderChecklist, renderMasteryBoard, renderTryoutView } from "./views.js";
import { initCalendarModule, renderCalendarView } from "./calendar.js";
import { initNewsModule, renderNewsView } from "./news.js";

let pendingConfirmAction = null;

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  const border = type === 'error' ? 'border-l-rose-500' : type === 'success' ? 'border-l-emerald-500' : 'border-l-[#0099e6]';
  el.className = `bg-[#181a1e] text-white border border-[#32363d] border-l-[3px] ${border} px-4 py-2.5 shadow-xl text-xs font-mono transition-opacity duration-300`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, 2600);
}

function setSaveStatus(status) {
  const dot = document.getElementById('saveStatusDot');
  const mobileDot = document.getElementById('mobileSyncDot');
  const text = document.getElementById('saveStatusText');
  const timeEl = document.getElementById('saveTimeText');
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  if (status === 'saving') {
    dot.className = 'w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0';
    mobileDot.className = 'w-2 h-2 rounded-full bg-amber-500 animate-pulse';
    text.textContent = 'Menyimpan ke Cloud...';
  } else if (status === 'saved') {
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500 shrink-0';
    mobileDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    text.textContent = 'Sinkron Cloud Aktif';
    timeEl.textContent = timeStr;
  } else if (status === 'local') {
    dot.className = 'w-2 h-2 rounded-full bg-slate-400 shrink-0';
    mobileDot.className = 'w-2 h-2 rounded-full bg-slate-400';
    text.textContent = 'Lokal (Belum Login)';
    timeEl.textContent = timeStr;
  } else {
    dot.className = 'w-2 h-2 rounded-full bg-rose-500 shrink-0';
    mobileDot.className = 'w-2 h-2 rounded-full bg-rose-500';
    text.textContent = 'Sync Gagal (Lokal Aman)';
    timeEl.textContent = timeStr;
  }

  updateAuthButton();
}

function updateAuthButton() {
  const btn = document.getElementById('authActionBtn');
  const user = getCurrentUser();
  if (user) {
    btn.textContent = 'KELUAR SYNC';
    btn.className = 'w-full py-2 px-3 border border-emerald-600 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white font-display text-[11px] font-semibold tracking-[0.15em] uppercase transition-colors cursor-pointer';
    btn.title = `Terhubung: ${user.email || user.uid}`;
  } else {
    btn.textContent = 'LOGIN SYNC';
    btn.className = 'btn-sweep w-full py-2 px-3 font-display text-[11px] font-semibold tracking-[0.15em] uppercase cursor-pointer';
    btn.title = 'Masuk untuk sinkronisasi otomatis HP & PC';
  }
}

function populateChapterSelects() {
  const data = getActiveSubtestData();
  const selects = [
    { id: 'checklistChapterFilter', curVal: state.checklistChapter, hasAll: true },
    { id: 'boardChapterFilter', curVal: state.boardChapter, hasAll: true },
    { id: 'groupChapterSelect', curVal: null, hasAll: false },
    { id: 'topicChapterSelect', curVal: null, hasAll: false }
  ];

  selects.forEach(({ id, curVal, hasAll }) => {
    const sel = document.getElementById(id);
    if (!sel) return;
    const prev = curVal !== null ? curVal : sel.value;
    sel.innerHTML = '';
    if (hasAll) {
      const opt = document.createElement('option');
      opt.value = 'all';
      opt.textContent = `Semua Bab Inti (${data.chapters.length})`;
      sel.appendChild(opt);
    }
    data.chapters.forEach(ch => {
      const opt = document.createElement('option');
      opt.value = ch.name;
      opt.textContent = ch.name;
      sel.appendChild(opt);
    });
    if (prev && Array.from(sel.options).some(o => o.value === prev)) sel.value = prev;
  });
}

function renderAll() {
  updateCountdownAndKPIs();

  const mainHeader = document.getElementById('mainPageHeader');
  const subtestView = document.getElementById('view-subtest');
  const tryoutView = document.getElementById('view-tryout');
  const calendarView = document.getElementById('view-calendar');
  const newsView = document.getElementById('view-news');

  if (state.activeView === 'calendar') {
    mainHeader?.classList.add('hidden');
    subtestView.classList.add('hidden');
    tryoutView.classList.add('hidden');
    newsView?.classList.add('hidden');
    calendarView?.classList.remove('hidden');
    const mobileBadge = document.getElementById('mobileSubtestBadge');
    if (mobileBadge) mobileBadge.textContent = 'KAL';
    renderCalendarView();
    return;
  }

  if (state.activeView === 'news') {
    mainHeader?.classList.add('hidden');
    subtestView.classList.add('hidden');
    tryoutView.classList.add('hidden');
    calendarView?.classList.add('hidden');
    renderNewsView();
    document.getElementById('view-news')?.classList.remove('hidden');
    const mobileBadge = document.getElementById('mobileSubtestBadge');
    if (mobileBadge) mobileBadge.textContent = 'NEWS';
    return;
  }

  mainHeader?.classList.remove('hidden');
  calendarView?.classList.add('hidden');
  newsView?.classList.add('hidden');

  if (state.activeView === 'tryout') {
    subtestView.classList.add('hidden');
    tryoutView.classList.remove('hidden');
    renderTryoutCharts();
    renderTryoutView({ onEditTryout: openTryoutModal, onDeleteTryout: confirmDeleteTryout });
    return;
  }

  tryoutView.classList.add('hidden');
  subtestView.classList.remove('hidden');
  populateChapterSelects();

  const baseToggle = document.getElementById('baselineModeToggle');
  if (baseToggle) baseToggle.checked = state.baselineMode;
  const baseBar = document.getElementById('baselineModeBar');
  if (baseBar) baseBar.classList.toggle('bg-amber-50/70', state.baselineMode);

  if (state.activeTab === 'analytics') {
    renderLineChart();
    renderChapterBarChart((chName) => {
      state.selectedChapterName = chName;
      renderChapterDetailPanel();
      renderChapterBarChart();
    });
    renderChapterDetailPanel();
  } else if (state.activeTab === 'checklist') {
    renderChecklist({
      moveChapter,
      openChapterModal,
      openGroupModal,
      openTopicModal,
      confirmDeleteChapter,
      confirmDeleteGroup,
      confirmDeleteTopic,
      renderAll
    });
  } else if (state.activeTab === 'mastery') {
    renderMasteryCharts();
    renderMasteryBoard(renderAll);
  }
}

// ============================================================================
// NAVIGASI VIEW, SUBTEST & DROPDOWN SIDEBAR
// ============================================================================
function updateActiveNavStyles() {
  document.querySelectorAll('.subtest-btn').forEach(btn => {
    const active = state.activeView === 'subtest' && btn.dataset.subtest === state.activeSubtest;
    btn.classList.toggle('is-active', active);
  });
  document.getElementById('navTryoutBtn').classList.toggle('is-active', state.activeView === 'tryout');
  document.getElementById('navNewsBtn')?.classList.toggle('is-active', state.activeView === 'news');
  document.getElementById('navCalendarSidebarBtn')?.classList.toggle('is-active', state.activeView === 'calendar');
}

let ptSwapTimer = null;
let ptLeaveTimer = null;
let ptEndTimer = null;
let loadingImages = [];
let loadingImgCursor = 0;

const IMG_EXT_RE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;

function extractFileName(rawPath) {
  const clean = String(rawPath || '').split('?')[0].split('#')[0].replace(/\/$/, '');
  const seg = clean.split('/').pop() || '';
  try { return decodeURIComponent(seg); } catch { return seg; }
}

function buildLoadingUrl(fileName) {
  const base = TRANSITION_MEDIA.folder.replace(/\/$/, '');
  return `${base}/${encodeURIComponent(fileName)}`;
}

async function scanLocalDirectory() {
  const res = await fetch(`${TRANSITION_MEDIA.folder}/`, { cache: 'no-store' });
  if (!res.ok) return [];
  const html = await res.text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const names = new Set();

  doc.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href') || '';
    if (!href || href === '../' || href.startsWith('?') || href.startsWith('#')) return;
    const name = extractFileName(href);
    if (IMG_EXT_RE.test(name)) names.add(name);
  });

  return Array.from(names);
}

async function scanGitHubFolder() {
  const cleanFolder = TRANSITION_MEDIA.folder.replace(/^\.?\//, '').replace(/\/$/, '');
  const apiUrl = `https://api.github.com/repos/${TRANSITION_MEDIA.githubRepo}/contents/${cleanFolder}?ref=${TRANSITION_MEDIA.githubBranch}`;
  const res = await fetch(apiUrl, { headers: { Accept: 'application/vnd.github.v3+json' } });
  if (!res.ok) return [];
  const items = await res.json();
  if (!Array.isArray(items)) return [];
  return items
    .filter(item => item.type === 'file' && IMG_EXT_RE.test(item.name))
    .map(item => item.name);
}

async function initTransitionImages() {
  const isLocal = ['localhost', '127.0.0.1', ''].includes(window.location.hostname);
  let names = [];

  try {
    if (isLocal) {
      names = await scanLocalDirectory();
    } else {
      names = await scanGitHubFolder();
    }
  } catch (err) {
    console.warn('Deteksi folder loading gagal, memakai cache lokal:', err);
  }

  if (names.length > 0) {
    loadingImages = names.map(name => ({
      name,
      stem: name.replace(/\.[^.]+$/, '').toUpperCase(),
      url: buildLoadingUrl(name)
    }));
    try { localStorage.setItem(TRANSITION_MEDIA.cacheKey, JSON.stringify(loadingImages)); } catch {}
  } else {
    try {
      const cached = JSON.parse(localStorage.getItem(TRANSITION_MEDIA.cacheKey) || '[]');
      if (Array.isArray(cached)) loadingImages = cached;
    } catch {}
  }

  loadingImages.forEach(img => {
    const pre = new Image();
    pre.src = img.url;
  });
}

function pickTransitionImage(imageKey) {
  if (loadingImages.length === 0) return '';

  const keyUpper = String(imageKey || '').toUpperCase();
  const exact = loadingImages.find(img => img.stem === keyUpper);
  if (exact) return exact.url;

  if (loadingImages.length === 1) return loadingImages[0].url;

  if (TRANSITION_MEDIA.mode === 'random') {
    const idx = Math.floor(Math.random() * loadingImages.length);
    return loadingImages[idx].url;
  }
  if (TRANSITION_MEDIA.mode === 'first') {
    return loadingImages[0].url;
  }

  const chosen = loadingImages[loadingImgCursor % loadingImages.length];
  loadingImgCursor += 1;
  return chosen.url;
}

function runPageTransition(leftLabel, rightLabel, imageKey, onSwap) {
  const overlay = document.getElementById('pageTransition');
  const leftEl = document.getElementById('ptTextLeft');
  const rightEl = document.getElementById('ptTextRight');
  const sharedImg = document.getElementById('ptSharedImg');

  if (!overlay) {
    onSwap();
    return;
  }

  clearTimeout(ptSwapTimer);
  clearTimeout(ptLeaveTimer);
  clearTimeout(ptEndTimer);

  if (leftEl) leftEl.textContent = leftLabel;
  if (rightEl) rightEl.textContent = rightLabel;

  if (sharedImg) {
    const src = pickTransitionImage(imageKey);
    if (src) sharedImg.setAttribute('href', src);
    else sharedImg.removeAttribute('href');
  }

  overlay.classList.remove('is-entering', 'is-leaving');
  void overlay.offsetWidth;
  overlay.classList.add('is-entering');

  ptSwapTimer = setTimeout(() => {
    onSwap();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, 340);

  ptLeaveTimer = setTimeout(() => {
    overlay.classList.remove('is-entering');
    overlay.classList.add('is-leaving');
  }, 760);

  ptEndTimer = setTimeout(() => {
    overlay.classList.remove('is-leaving');
  }, 1280);
}

function selectSubtest(subtestId) {
  if (state.activeView === 'subtest' && state.activeSubtest === subtestId) {
    closeMobileDrawer();
    return;
  }

  const sub = SUBTEST_MAP[subtestId];
  closeMobileDrawer();

  runPageTransition(sub.category, sub.code, subtestId, () => {
    state.activeView = 'subtest';
    state.activeSubtest = subtestId;
    state.checklistSearch = '';
    state.checklistChapter = 'all';
    state.checklistStatus = 'all';
    state.boardSearch = '';
    state.boardChapter = 'all';
    state.baselineMode = false;

    document.getElementById('checklistSearch').value = '';
    document.getElementById('checklistStatusFilter').value = 'all';
    document.getElementById('boardSearch').value = '';

    const data = getActiveSubtestData(subtestId);
    state.selectedChapterName = data.chapters[0]?.name || '';
    state.expandedChapters = new Set(data.chapters.map(c => c.name));

    updateActiveNavStyles();
    renderAll();
  });
}

function openTryoutPage() {
  if (state.activeView === 'tryout') {
    closeMobileDrawer();
    return;
  }

  closeMobileDrawer();

  runPageTransition('NVO', 'TRYOUT', 'TRYOUT', () => {
    state.activeView = 'tryout';
    updateActiveNavStyles();
    renderAll();
  });
}

function openCalendarPage() {
  if (state.activeView === 'calendar') {
    closeMobileDrawer();
    return;
  }

  closeMobileDrawer();

  runPageTransition('NVO', 'KALENDER', 'KALENDER', () => {
    state.activeView = 'calendar';
    updateActiveNavStyles();
    renderAll();
  });
}

function openNewsPage() {
  if (state.activeView === 'news') {
    closeMobileDrawer();
    return;
  }

  closeMobileDrawer();

  runPageTransition('NVO', 'BERITA', 'BERITA', () => {
    state.activeView = 'news';
    updateActiveNavStyles();
    renderAll();
  });
}

function switchSubTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-panel').forEach(p => {
    p.classList.add('hidden');
    p.classList.remove('animate-panel');
  });
  const activePanel = document.getElementById(`tab-${tabName}`);
  activePanel.classList.remove('hidden');
  void activePanel.offsetWidth;
  activePanel.classList.add('animate-panel');

  document.querySelectorAll('.subtab-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.tab === tabName);
  });
  renderAll();
}

function bindDropdown(toggleId, bodyId, chevronId) {
  const toggle = document.getElementById(toggleId);
  const body = document.getElementById(bodyId);
  const chevron = document.getElementById(chevronId);
  if (!toggle || !body) return;
  toggle.addEventListener('click', () => {
    const open = body.classList.toggle('is-open');
    if (chevron) chevron.style.transform = open ? 'rotate(90deg)' : 'rotate(0deg)';
  });
}

// Mobile Drawer
const sidebar = document.getElementById('appSidebar');
const backdrop = document.getElementById('sidebarBackdrop');
function openMobileDrawer() { sidebar.classList.remove('-translate-x-full'); backdrop.classList.remove('hidden'); }
function closeMobileDrawer() { sidebar.classList.add('-translate-x-full'); backdrop.classList.add('hidden'); }

// ============================================================================
// MODALS & OPERASI CRUD (BAB, CAKUPAN, SUB-TOPIK, TRYOUT)
// ============================================================================
const confirmModal = document.getElementById('confirmModal');
function openConfirmModal(title, message, actionLabel, onConfirm) {
  document.getElementById('confirmModalTitle').textContent = title;
  document.getElementById('confirmModalMessage').textContent = message;
  document.getElementById('confirmModalActionBtn').textContent = actionLabel;
  pendingConfirmAction = onConfirm;
  confirmModal.classList.remove('hidden');
  confirmModal.classList.add('flex');
}
function closeConfirmModal() {
  confirmModal.classList.add('hidden');
  confirmModal.classList.remove('flex');
  pendingConfirmAction = null;
}

function moveChapter(index, delta) {
  const data = getActiveSubtestData();
  const target = index + delta;
  if (target < 0 || target >= data.chapters.length) return;
  [data.chapters[index], data.chapters[target]] = [data.chapters[target], data.chapters[index]];
  triggerAutoSave();
  renderAll();
}

function confirmDeleteChapter(chName, itemCount) {
  openConfirmModal(
    `Hapus Bab "${chName}"?`,
    `Seluruh cakupan dan ${itemCount} sub-topik pada bab ini akan dihapus dari subtest ${state.activeSubtest}.`,
    'Hapus Bab',
    () => {
      const data = getActiveSubtestData();
      data.chapters = data.chapters.filter(c => c.name !== chName);
      data.topics = data.topics.filter(t => t.chapter !== chName);
      state.expandedChapters.delete(chName);
      if (state.selectedChapterName === chName) state.selectedChapterName = data.chapters[0]?.name || '';
      if (state.checklistChapter === chName) state.checklistChapter = 'all';
      if (state.boardChapter === chName) state.boardChapter = 'all';
      triggerAutoSave();
      renderAll();
      showToast(`Bab "${chName}" dihapus.`, 'success');
    }
  );
}

function confirmDeleteGroup(chName, groupName, itemCount) {
  openConfirmModal(
    `Hapus Cakupan "${groupName}"?`,
    `${itemCount} sub-topik di dalam cakupan "${groupName}" akan ikut dihapus.`,
    'Hapus Cakupan',
    () => {
      const data = getActiveSubtestData();
      data.topics = data.topics.filter(t => !(t.chapter === chName && t.group === groupName));
      const chObj = data.chapters.find(c => c.name === chName);
      if (chObj?.groups) chObj.groups = chObj.groups.filter(g => g !== groupName);
      triggerAutoSave();
      renderAll();
      showToast(`Cakupan "${groupName}" dihapus.`, 'success');
    }
  );
}

function confirmDeleteTopic(item) {
  openConfirmModal(
    'Hapus Sub-Topik?',
    `Sub-topik "${item.title}" akan dihapus dari bab ${item.chapter}.`,
    'Hapus',
    () => {
      const data = getActiveSubtestData();
      data.topics = data.topics.filter(t => t.id !== item.id);
      triggerAutoSave();
      renderAll();
      showToast('Sub-topik dihapus.', 'success');
    }
  );
}

// Modal Bab Inti
const chapterModal = document.getElementById('chapterModal');
function openChapterModal(editName = '') {
  const data = getActiveSubtestData();
  const ch = editName ? data.chapters.find(c => c.name === editName) : null;
  document.getElementById('chapterModalTitle').textContent = editName ? 'Edit Bab Inti' : `Tambah Bab (${state.activeSubtest})`;
  document.getElementById('chapterEditOldName').value = editName;
  document.getElementById('chapterNameInput').value = ch ? ch.name : '';
  document.getElementById('chapterShortInput').value = ch ? ch.shortName : '';
  chapterModal.classList.remove('hidden');
  chapterModal.classList.add('flex');
  document.getElementById('chapterNameInput').focus();
}
function closeChapterModal() { chapterModal.classList.add('hidden'); chapterModal.classList.remove('flex'); }

// Modal Cakupan
const groupModal = document.getElementById('groupModal');
function openGroupModal({ chapter = '', group = '', isEdit = false } = {}) {
  const data = getActiveSubtestData();
  if (data.chapters.length === 0) {
    showToast('Buat minimal 1 Bab Inti terlebih dahulu.', 'error');
    return;
  }
  populateChapterSelects();
  document.getElementById('groupChapterSelect').value = chapter && data.chapters.some(c => c.name === chapter) ? chapter : data.chapters[0].name;
  document.getElementById('groupModalTitle').textContent = isEdit ? 'Edit Cakupan' : 'Tambah Cakupan Baru';
  document.getElementById('groupOldChapter').value = isEdit ? chapter : '';
  document.getElementById('groupOldName').value = isEdit ? group : '';
  document.getElementById('groupNameInput').value = isEdit ? group : '';
  document.getElementById('groupFirstTopicInput').value = '';
  document.getElementById('groupFirstTopicWrapper').classList.toggle('hidden', isEdit);
  groupModal.classList.remove('hidden');
  groupModal.classList.add('flex');
  document.getElementById('groupNameInput').focus();
}
function closeGroupModal() { groupModal.classList.add('hidden'); groupModal.classList.remove('flex'); }

// Modal Sub-Topik
const topicModal = document.getElementById('topicModal');
function updateTopicGroupDatalist(chName) {
  const dl = document.getElementById('topicGroupDatalist');
  dl.innerHTML = '';
  getGroupsForChapter(chName).forEach(g => {
    const opt = document.createElement('option');
    opt.value = g;
    dl.appendChild(opt);
  });
}
function openTopicModal({ topic = null, chapter = '', group = '' } = {}) {
  const data = getActiveSubtestData();
  if (data.chapters.length === 0) {
    showToast('Buat minimal 1 Bab Inti terlebih dahulu.', 'error');
    return;
  }
  populateChapterSelects();
  const chSel = document.getElementById('topicChapterSelect');
  if (topic) {
    document.getElementById('topicModalTitle').textContent = 'Edit Sub-Topik';
    document.getElementById('topicEditId').value = topic.id;
    chSel.value = topic.chapter;
    updateTopicGroupDatalist(topic.chapter);
    document.getElementById('topicGroupInput').value = topic.group;
    document.getElementById('topicTitleInput').value = topic.title;
    document.getElementById('topicCheckedInput').checked = Boolean(topic.checked);
    document.getElementById('topicDuplicateInput').checked = Boolean(topic.isDuplicate);
  } else {
    const targetCh = chapter && data.chapters.some(c => c.name === chapter) ? chapter : data.chapters[0].name;
    document.getElementById('topicModalTitle').textContent = 'Tambah Sub-Topik Baru';
    document.getElementById('topicEditId').value = '';
    chSel.value = targetCh;
    updateTopicGroupDatalist(targetCh);
    document.getElementById('topicGroupInput').value = group || getGroupsForChapter(targetCh)[0] || 'Materi Utama';
    document.getElementById('topicTitleInput').value = '';
    document.getElementById('topicCheckedInput').checked = false;
    document.getElementById('topicDuplicateInput').checked = false;
  }
  topicModal.classList.remove('hidden');
  topicModal.classList.add('flex');
  document.getElementById('topicTitleInput').focus();
}
function closeTopicModal() { topicModal.classList.add('hidden'); topicModal.classList.remove('flex'); }

// Modal Tryout
const tryoutModal = document.getElementById('tryoutModal');
function openTryoutModal(item = null) {
  document.getElementById('tryoutModalTitle').textContent = item ? 'Edit Catatan Tryout' : 'Tambah Nilai Tryout';
  document.getElementById('tryoutEditId').value = item ? item.id : '';
  document.getElementById('tryoutDateInput').value = item ? item.date : getTodayIso();
  document.getElementById('tryoutNameInput').value = item ? item.name : `TO #${state.tryouts.length + 1}`;
  document.getElementById('tryoutScoreInput').value = item ? item.score : '';
  document.getElementById('tryoutNoteInput').value = item ? (item.note || '') : '';

  ALL_SUBTESTS.forEach(s => {
    const inp = document.getElementById(`tryoutSub-${s.id}`);
    if (inp) inp.value = item?.subScores?.[s.id] ?? '';
  });

  tryoutModal.classList.remove('hidden');
  tryoutModal.classList.add('flex');
  document.getElementById('tryoutScoreInput').focus();
}
function closeTryoutModal() { tryoutModal.classList.add('hidden'); tryoutModal.classList.remove('flex'); }

function confirmDeleteTryout(item) {
  openConfirmModal(
    `Hapus "${item.name}"?`,
    `Data tryout tanggal ${item.date} dengan nilai ${item.score} akan dihapus dari statistik.`,
    'Hapus TO',
    () => {
      state.tryouts = state.tryouts.filter(t => t.id !== item.id);
      triggerAutoSave({ recordLog: false });
      renderAll();
      showToast('Data tryout dihapus.', 'success');
    }
  );
}

// ============================================================================
// BINDING EVENT LISTENERS
// ============================================================================
function syncModeButtons() {
  const isPct = state.unit === 'percent';
  document.getElementById('unitPercentBtn').className = isPct ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  document.getElementById('unitCountBtn').className = !isPct ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  document.getElementById('dedupOffBtn').className = !state.deduplicated ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  document.getElementById('dedupOnBtn').className = state.deduplicated ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  document.getElementById('dedupToggle').checked = state.deduplicated;
}

function bindEvents() {
  // Mobile drawer
  document.getElementById('mobileMenuBtn').addEventListener('click', openMobileDrawer);
  document.getElementById('closeMobileMenuBtn').addEventListener('click', closeMobileDrawer);
  backdrop.addEventListener('click', closeMobileDrawer);

  // Dropdown sidebar bertingkat
  bindDropdown('navSubtestToggle', 'navSubtestBody', 'navSubtestChevron');
  bindDropdown('navTpsToggle', 'navTpsBody', 'navTpsChevron');
  bindDropdown('navTlToggle', 'navTlBody', 'navTlChevron');

  document.querySelectorAll('.subtest-btn').forEach(btn => {
    btn.addEventListener('click', () => selectSubtest(btn.dataset.subtest));
  });
  document.getElementById('navTryoutBtn').addEventListener('click', openTryoutPage);
  document.getElementById('navNewsBtn')?.addEventListener('click', openNewsPage);

  const calSideBtn = document.getElementById('navCalendarSidebarBtn');
  if (calSideBtn) {
    calSideBtn.addEventListener('click', openCalendarPage);
    calSideBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCalendarPage(); }
    });
  }
  document.getElementById('navCalendarMobileBtn')?.addEventListener('click', openCalendarPage);

  // Sub-tabs di halaman subtest
  document.querySelectorAll('.subtab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchSubTab(btn.dataset.tab));
  });

  // Footer mode switcher
  document.getElementById('unitPercentBtn').addEventListener('click', () => { state.unit = 'percent'; syncModeButtons(); renderAll(); });
  document.getElementById('unitCountBtn').addEventListener('click', () => { state.unit = 'count'; syncModeButtons(); renderAll(); });
  document.getElementById('dedupOffBtn').addEventListener('click', () => { state.deduplicated = false; syncModeButtons(); renderAll(); });
  document.getElementById('dedupOnBtn').addEventListener('click', () => { state.deduplicated = true; syncModeButtons(); renderAll(); });
  document.getElementById('dedupToggle').addEventListener('change', (e) => { state.deduplicated = e.target.checked; syncModeButtons(); renderAll(); });

  // Simulator Tab 1
  document.querySelectorAll('.model-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.model = btn.dataset.model;
      document.querySelectorAll('.model-btn').forEach(b => {
        const active = b.dataset.model === state.model;
        b.className = active
          ? 'model-btn px-2.5 py-1 text-[11px] font-mono font-semibold bg-[#181a1e] text-white cursor-pointer'
          : 'model-btn px-2.5 py-1 text-[11px] font-mono font-semibold txt-muted hover:text-[#14171c] cursor-pointer';
      });
      renderLineChart();
    });
  });

  document.querySelectorAll('.range-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.chartRange = btn.dataset.range;
      if (state.chartRange === 'month' && !Number.isInteger(state.chartMonthOffset)) {
        state.chartMonthOffset = 0;
      }
      renderLineChart();
    });
  });

  document.getElementById('chartPrevMonthBtn')?.addEventListener('click', () => {
    const { minOff } = getChartMonthBounds();
    const cur = Number.isInteger(state.chartMonthOffset) ? state.chartMonthOffset : 0;
    if (cur > minOff) {
      state.chartMonthOffset = cur - 1;
      renderLineChart();
    }
  });

  document.getElementById('chartNextMonthBtn')?.addEventListener('click', () => {
    const { maxOff } = getChartMonthBounds();
    const cur = Number.isInteger(state.chartMonthOffset) ? state.chartMonthOffset : 0;
    if (cur < maxOff) {
      state.chartMonthOffset = cur + 1;
      renderLineChart();
    }
  });

  const rateSlider = document.getElementById('rateSlider');
  let sliderRafId = 0;
  rateSlider?.addEventListener('input', (e) => {
    state.velocityMode = 'manual';
    state.rate = parseFloat(e.target.value);
    if (!sliderRafId) {
      sliderRafId = requestAnimationFrame(() => {
        sliderRafId = 0;
        renderLineChart();
      });
    }
  });

  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.velocityMode = 'manual';
      state.rate = parseFloat(btn.dataset.rate);
      if (rateSlider) rateSlider.value = state.rate.toFixed(2);
      renderLineChart();
    });
  });

  document.getElementById('velocityAutoBtn')?.addEventListener('click', () => {
    state.velocityMode = 'auto';
    renderLineChart();
  });

  document.getElementById('velocityManualBtn')?.addEventListener('click', () => {
    state.velocityMode = 'manual';
    const vel = computeVelocityStats();
    if (vel.hasStarted && vel.velocity > 0) {
      state.rate = Number(vel.velocity.toFixed(2));
      if (rateSlider) {
        const min = parseFloat(rateSlider.min || '0.2');
        const max = parseFloat(rateSlider.max || '3.0');
        rateSlider.value = Math.min(max, Math.max(min, state.rate)).toFixed(2);
      }
    }
    renderLineChart();
  });

  document.getElementById('applyRequiredRateBtn')?.addEventListener('click', () => {
    const vel = computeVelocityStats();
    if (vel.requiredRate <= 0) return;
    state.velocityMode = 'manual';
    state.rate = Number(vel.requiredRate.toFixed(2));
    if (rateSlider) {
      const min = parseFloat(rateSlider.min || '0.2');
      const max = parseFloat(rateSlider.max || '3.0');
      rateSlider.value = Math.min(max, Math.max(min, state.rate)).toFixed(2);
    }
    renderLineChart();
  });

  document.getElementById('baselineModeToggle')?.addEventListener('change', (e) => {
    state.baselineMode = e.target.checked;
    const bar = document.getElementById('baselineModeBar');
    if (bar) bar.classList.toggle('bg-amber-50/70', state.baselineMode);
    showToast(
      state.baselineMode
        ? 'Mode Baseline aktif: centang baru tidak masuk hitungan laju harian.'
        : 'Mode Baseline nonaktif: centang baru direkam ke laju harian.',
      'info'
    );
  });

  document.getElementById('jumpToChecklistBtn').addEventListener('click', () => {
    if (!state.selectedChapterName) return;
    state.checklistChapter = state.selectedChapterName;
    document.getElementById('checklistChapterFilter').value = state.selectedChapterName;
    state.expandedChapters.add(state.selectedChapterName);
    switchSubTab('checklist');
  });

  // Filter Checklist & Penguasaan
  document.getElementById('checklistSearch').addEventListener('input', (e) => { state.checklistSearch = e.target.value; renderAll(); });
  document.getElementById('checklistChapterFilter').addEventListener('change', (e) => { state.checklistChapter = e.target.value; renderAll(); });
  document.getElementById('checklistStatusFilter').addEventListener('change', (e) => { state.checklistStatus = e.target.value; renderAll(); });
  document.getElementById('expandAllBtn').addEventListener('click', () => { getActiveSubtestData().chapters.forEach(c => state.expandedChapters.add(c.name)); renderAll(); });
  document.getElementById('collapseAllBtn').addEventListener('click', () => { state.expandedChapters.clear(); renderAll(); });

  document.getElementById('boardSearch').addEventListener('input', (e) => { state.boardSearch = e.target.value; renderAll(); });
  document.getElementById('boardChapterFilter').addEventListener('change', (e) => { state.boardChapter = e.target.value; renderAll(); });

  // Tombol CRUD Bab / Cakupan / Topik
  document.getElementById('openAddChapterBtn').addEventListener('click', () => openChapterModal());
  document.getElementById('closeChapterModalBtn').addEventListener('click', closeChapterModal);
  document.getElementById('cancelChapterModalBtn').addEventListener('click', closeChapterModal);
  document.getElementById('confirmChapterBtn').addEventListener('click', () => {
    const data = getActiveSubtestData();
    const oldName = document.getElementById('chapterEditOldName').value;
    const newName = document.getElementById('chapterNameInput').value.trim();
    const rawShort = document.getElementById('chapterShortInput').value.trim();
    const shortName = rawShort || (newName.length > 22 ? newName.slice(0, 20) + '…' : newName);
    if (!newName) return showToast('Nama bab wajib diisi.', 'error');
    if (data.chapters.some(c => c.name.toLowerCase() === newName.toLowerCase() && c.name !== oldName)) {
      return showToast('Nama bab tersebut sudah ada.', 'error');
    }
    if (oldName) {
      const chObj = data.chapters.find(c => c.name === oldName);
      if (chObj) { chObj.name = newName; chObj.shortName = shortName; }
      data.topics.forEach(t => { if (t.chapter === oldName) t.chapter = newName; });
      if (state.expandedChapters.has(oldName)) { state.expandedChapters.delete(oldName); state.expandedChapters.add(newName); }
      if (state.selectedChapterName === oldName) state.selectedChapterName = newName;
      showToast('Bab diperbarui.', 'success');
    } else {
      data.chapters.push({ name: newName, shortName, groups: [] });
      state.expandedChapters.add(newName);
      if (!state.selectedChapterName) state.selectedChapterName = newName;
      showToast(`Bab "${newName}" ditambahkan.`, 'success');
    }
    closeChapterModal();
    triggerAutoSave();
    renderAll();
  });

  document.getElementById('openAddGroupBtn').addEventListener('click', () => openGroupModal({ chapter: state.checklistChapter !== 'all' ? state.checklistChapter : getActiveSubtestData().chapters[0]?.name }));
  document.getElementById('closeGroupModalBtn').addEventListener('click', closeGroupModal);
  document.getElementById('cancelGroupModalBtn').addEventListener('click', closeGroupModal);
  document.getElementById('confirmGroupBtn').addEventListener('click', () => {
    const data = getActiveSubtestData();
    const oldCh = document.getElementById('groupOldChapter').value;
    const oldName = document.getElementById('groupOldName').value;
    const targetCh = document.getElementById('groupChapterSelect').value;
    const newName = document.getElementById('groupNameInput').value.trim();
    const firstTopic = document.getElementById('groupFirstTopicInput').value.trim();
    if (!newName) return showToast('Nama cakupan wajib diisi.', 'error');

    const targetChObj = data.chapters.find(c => c.name === targetCh);
    if (!targetChObj) return;
    if (!Array.isArray(targetChObj.groups)) targetChObj.groups = [];

    if (oldName) {
      data.topics.forEach(t => { if (t.chapter === oldCh && t.group === oldName) { t.chapter = targetCh; t.group = newName; } });
      const oldChObj = data.chapters.find(c => c.name === oldCh);
      if (oldChObj?.groups) oldChObj.groups = oldChObj.groups.filter(g => g !== oldName);
      if (!targetChObj.groups.includes(newName)) targetChObj.groups.push(newName);
      showToast('Cakupan diperbarui.', 'success');
    } else {
      if (!targetChObj.groups.includes(newName)) targetChObj.groups.push(newName);
      if (firstTopic) {
        data.topics.push({ id: `t_${Date.now()}`, chapter: targetCh, group: newName, title: firstTopic, checked: false, isDuplicate: false });
      }
      state.expandedChapters.add(targetCh);
      showToast(`Cakupan "${newName}" ditambahkan.`, 'success');
    }
    closeGroupModal();
    triggerAutoSave();
    renderAll();
  });

  document.getElementById('topicChapterSelect').addEventListener('change', (e) => updateTopicGroupDatalist(e.target.value));
  document.getElementById('openAddTopicBtn').addEventListener('click', () => openTopicModal({ chapter: state.checklistChapter !== 'all' ? state.checklistChapter : getActiveSubtestData().chapters[0]?.name }));
  document.getElementById('closeTopicModalBtn').addEventListener('click', closeTopicModal);
  document.getElementById('cancelTopicModalBtn').addEventListener('click', closeTopicModal);
  document.getElementById('confirmTopicBtn').addEventListener('click', () => {
    const data = getActiveSubtestData();
    const editId = document.getElementById('topicEditId').value;
    const ch = document.getElementById('topicChapterSelect').value;
    const grp = document.getElementById('topicGroupInput').value.trim() || 'Materi Utama';
    const title = document.getElementById('topicTitleInput').value.trim();
    const checked = document.getElementById('topicCheckedInput').checked;
    const isDuplicate = document.getElementById('topicDuplicateInput').checked;
    if (!title) return showToast('Nama sub-topik wajib diisi.', 'error');

    const chObj = data.chapters.find(c => c.name === ch);
    if (chObj) {
      if (!Array.isArray(chObj.groups)) chObj.groups = [];
      if (!chObj.groups.includes(grp)) chObj.groups.push(grp);
    }
    if (editId) {
      const ex = data.topics.find(t => t.id === editId);
      if (ex) {
        const prevChecked = Boolean(ex.checked);
        Object.assign(ex, { chapter: ch, group: grp, title, isDuplicate });
        if (prevChecked !== checked) setTopicChecked(ex, checked);
      }
      showToast('Sub-topik diperbarui.', 'success');
    } else {
      const newTopic = { id: `t_${Date.now()}`, chapter: ch, group: grp, title, checked: false, isDuplicate };
      if (checked) setTopicChecked(newTopic, true);
      data.topics.push(newTopic);
      state.expandedChapters.add(ch);
      showToast('Sub-topik ditambahkan.', 'success');
    }
    closeTopicModal();
    triggerAutoSave();
    renderAll();
  });

  // Tryout Events
  document.getElementById('openAddTryoutBtn').addEventListener('click', () => openTryoutModal());
  document.getElementById('closeTryoutModalBtn').addEventListener('click', closeTryoutModal);
  document.getElementById('cancelTryoutModalBtn').addEventListener('click', closeTryoutModal);
  document.getElementById('toSearchInput').addEventListener('input', (e) => { state.tryoutSearch = e.target.value; renderAll(); });
  document.getElementById('toTargetInput').addEventListener('change', (e) => {
    const val = Number(e.target.value);
    if (val > 0) {
      state.tryoutTarget = val;
      triggerAutoSave({ recordLog: false });
      renderAll();
    }
  });

  document.getElementById('tryoutAutoAvgBtn').addEventListener('click', () => {
    const vals = ALL_SUBTESTS
      .map(s => document.getElementById(`tryoutSub-${s.id}`)?.value)
      .filter(v => v !== '' && !Number.isNaN(Number(v)))
      .map(Number);
    if (vals.length === 0) return showToast('Isi minimal 1 nilai subtest terlebih dahulu.', 'error');
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    document.getElementById('tryoutScoreInput').value = avg.toFixed(1);
  });

  document.getElementById('tryoutForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const editId = document.getElementById('tryoutEditId').value;
    const date = document.getElementById('tryoutDateInput').value;
    const name = document.getElementById('tryoutNameInput').value.trim() || `TO #${state.tryouts.length + 1}`;
    const scoreRaw = document.getElementById('tryoutScoreInput').value;
    const note = document.getElementById('tryoutNoteInput').value.trim();

    if (!date || scoreRaw === '' || Number.isNaN(Number(scoreRaw))) {
      return showToast('Tanggal dan Nilai TO wajib diisi.', 'error');
    }

    const subScores = {};
    ALL_SUBTESTS.forEach(s => {
      const v = document.getElementById(`tryoutSub-${s.id}`)?.value;
      if (v !== '' && !Number.isNaN(Number(v))) subScores[s.id] = Number(v);
    });

    const entry = {
      id: editId || `to_${Date.now()}`,
      date,
      name,
      score: Number(scoreRaw),
      subScores,
      note,
      createdAt: editId ? (state.tryouts.find(t => t.id === editId)?.createdAt || Date.now()) : Date.now()
    };

    if (editId) {
      const idx = state.tryouts.findIndex(t => t.id === editId);
      if (idx !== -1) state.tryouts[idx] = entry;
      showToast('Data Tryout diperbarui.', 'success');
    } else {
      state.tryouts.push(entry);
      showToast('Nilai Tryout berhasil dicatat.', 'success');
    }
    closeTryoutModal();
    triggerAutoSave({ recordLog: false });
    renderAll();
  });

  // Konfirmasi Modal
  document.getElementById('cancelConfirmModalBtn').addEventListener('click', closeConfirmModal);
  document.getElementById('confirmModalActionBtn').addEventListener('click', () => {
    const fn = pendingConfirmAction;
    closeConfirmModal();
    if (typeof fn === 'function') fn();
  });

  // Auth Modal
  const authModal = document.getElementById('authModal');
  const authErrorBox = document.getElementById('authErrorBox');
  const openAuthModal = () => {
    authErrorBox.classList.add('hidden');
    authModal.classList.remove('hidden');
    authModal.classList.add('flex');
    document.getElementById('authEmailInput').focus();
  };
  const closeAuthModal = () => { authModal.classList.add('hidden'); authModal.classList.remove('flex'); };

  document.getElementById('authActionBtn').addEventListener('click', async () => {
    if (getCurrentUser()) {
      await logoutAccount();
      showToast('Keluar dari sync. Tampilan kembali bersih.', 'info');
    } else {
      openAuthModal();
    }
  });
  document.getElementById('closeAuthModalBtn').addEventListener('click', closeAuthModal);
  document.getElementById('cancelAuthModalBtn').addEventListener('click', closeAuthModal);
  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('authEmailInput').value.trim();
    const password = document.getElementById('authPasswordInput').value;
    const submitBtn = document.getElementById('submitAuthBtn');
    authErrorBox.classList.add('hidden');
    submitBtn.disabled = true;
    submitBtn.textContent = 'MEMPROSES...';
    try {
      await loginWithEmail(email, password);
      document.getElementById('authPasswordInput').value = '';
      closeAuthModal();
      showToast('Sinkronisasi real-time aktif.', 'success');
    } catch (err) {
      authErrorBox.textContent = `Gagal masuk: ${err.code || err.message}`;
      authErrorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'MASUK & SYNC';
    }
  });

  // Utilitas Data: Export, Import & Bersihkan Data
  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    const payload = JSON.stringify({
      version: 3,
      exportedAt: new Date().toISOString(),
      subtests: state.subtests,
      tryouts: state.tryouts,
      tryoutTarget: state.tryoutTarget,
      calendarEvents: state.calendarEvents,
      calendarNotes: state.calendarNotes,
      savedNews: state.savedNews
    }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nvo_utbk_backup_${getTodayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Cadangan JSON diunduh.', 'success');
  });

  document.getElementById('importJsonBtn').addEventListener('click', () => document.getElementById('importFileInput').click());
  document.getElementById('importFileInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (parsed.subtests || Array.isArray(parsed.topics)) {
          applyPayloadToState(parsed);
          triggerAutoSave({ recordLog: false });
          renderAll();
          showToast('Data JSON berhasil diimpor.', 'success');
        } else {
          showToast('Format JSON tidak valid.', 'error');
        }
      } catch {
        showToast('Gagal membaca file JSON.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('clearDataBtn').addEventListener('click', () => {
    if (state.activeView === 'tryout') {
      openConfirmModal(
        'Kosongkan Semua Data Tryout?',
        'Seluruh riwayat nilai Tryout akan dihapus permanen.',
        'Kosongkan TO',
        () => {
          state.tryouts = [];
          triggerAutoSave({ recordLog: false });
          renderAll();
          showToast('Data Tryout dikosongkan.', 'success');
        }
      );
    } else if (state.activeView === 'calendar') {
      openConfirmModal(
        'Kosongkan Semua Data Kalender?',
        'Seluruh event pada kalender akan dihapus permanen.',
        'Kosongkan Kalender',
        () => {
          state.calendarEvents = [];
          state.calendarNotes = {};
          triggerAutoSave({ recordLog: false });
          renderAll();
          showToast('Data kalender dikosongkan.', 'success');
        }
      );
    } else if (state.activeView === 'news') {
      openConfirmModal(
        'Kosongkan Berita Tersimpan?',
        'Seluruh daftar berita yang dibookmark akan dihapus permanen.',
        'Kosongkan Bookmark',
        () => {
          state.savedNews = [];
          triggerAutoSave({ recordLog: false });
          renderAll();
          showToast('Daftar berita tersimpan dikosongkan.', 'success');
        }
      );
    } else {
      const sub = SUBTEST_MAP[state.activeSubtest];
      openConfirmModal(
        `Kosongkan Subtest ${sub.code}?`,
        `Seluruh bab, cakupan, dan materi pada ${sub.name} akan dikosongkan.`,
        `Kosongkan ${sub.code}`,
        () => {
          state.subtests[sub.id] = { chapters: [], topics: [], dailyLogs: {}, velocityStartDate: '' };
          state.selectedChapterName = '';
          state.expandedChapters.clear();
          triggerAutoSave({ recordLog: false });
          renderAll();
          showToast(`Subtest ${sub.code} dikosongkan.`, 'success');
        }
      );
    }
  });
}

// ============================================================================
// INISIALISASI APLIKASI
// ============================================================================
loadLocalState();
bindEvents();
syncModeButtons();
updateActiveNavStyles();
initNewsModule({ onToast: showToast });
renderAll();
initTransitionImages();
initFirebase({
  onDataChange: renderAll,
  onStatusChange: setSaveStatus,
  onToast: showToast
});
initCalendarModule({
  onNavigateCalendar: () => {
    state.activeView = 'calendar';
    updateActiveNavStyles();
    renderAll();
  },
  onToast: showToast,
  onConfirm: openConfirmModal
});