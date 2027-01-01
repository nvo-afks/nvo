import { ALL_SUBTESTS, SUBTEST_MAP, TRANSITION_MEDIA, getTodayIso } from "./config.js";
import {
  state, getCurrentUser, getActiveSubtestData, getGroupsForChapter,
  computeVelocityStats, setTopicChecked,
  loadLocalState, triggerAutoSave, initFirebase,
  loginWithEmail, logoutAccount, applyPayloadToState
} from "./store.js";
import { renderLineChart, renderChapterBarChart, renderMasteryCharts, renderTryoutCharts, getChartMonthBounds } from "./charts.js";
import { updateCountdownAndKPIs, renderChapterDetailPanel, renderChecklist, renderMasteryBoard, renderTryoutView } from "./views.js";
import { initCalendarModule, renderCalendarView } from "./calendar.js";
import { initNewsModule, renderNewsView } from "./news.js";
import { initHomeModule, renderHomeView, setHomeHeroImage, leaveHomeView } from "./home.js";

const ROUTE_STORAGE_KEY = 'nvo_active_route_v1';
const VALID_VIEWS = new Set(['home', 'subtest', 'tryout', 'calendar', 'news']);
const VALID_TABS = new Set(['analytics', 'checklist', 'mastery']);

// Kunci 1 gambar tetap untuk Hero & transisi halaman (bebas scan folder / GitHub API)
const LOADING_IMAGE_FILE = 'Load.jpg';
const LOADING_IMAGE_URL = `${TRANSITION_MEDIA.folder.replace(/\/$/, '')}/${encodeURIComponent(LOADING_IMAGE_FILE)}`;

let pendingConfirmAction = null;
let lastChapterSelectKey = '';
let ptSwapTimer = null;
let ptLeaveTimer = null;
let ptEndTimer = null;

// Cache referensi DOM statis agar tidak query berulang di renderAll / navigasi
const el = {
  mainHeader: document.getElementById('mainPageHeader'),
  contentWrap: document.getElementById('mainContentContainer') || document.getElementById('mainPageHeader')?.parentElement,
  homeView: null,
  subtestView: document.getElementById('view-subtest'),
  tryoutView: document.getElementById('view-tryout'),
  calendarView: document.getElementById('view-calendar'),
  newsView: null,
  mobileBadge: document.getElementById('mobileSubtestBadge'),

  navHomeBtn: document.getElementById('navHomeBtn'),
  navTryoutBtn: document.getElementById('navTryoutBtn'),
  navNewsBtn: document.getElementById('navNewsBtn'),
  navCalendarSidebarBtn: document.getElementById('navCalendarSidebarBtn'),
  subtestBtns: Array.from(document.querySelectorAll('.subtest-btn')),
  subtabBtns: Array.from(document.querySelectorAll('.subtab-btn')),
  tabPanels: Array.from(document.querySelectorAll('.tab-panel')),
  modelBtns: Array.from(document.querySelectorAll('.model-btn')),

  toastContainer: document.getElementById('toastContainer'),
  saveStatusDot: document.getElementById('saveStatusDot'),
  mobileSyncDot: document.getElementById('mobileSyncDot'),
  saveStatusText: document.getElementById('saveStatusText'),
  saveTimeText: document.getElementById('saveTimeText'),
  authActionBtn: document.getElementById('authActionBtn'),

  unitPercentBtn: document.getElementById('unitPercentBtn'),
  unitCountBtn: document.getElementById('unitCountBtn'),
  dedupOffBtn: document.getElementById('dedupOffBtn'),
  dedupOnBtn: document.getElementById('dedupOnBtn'),
  dedupToggle: document.getElementById('dedupToggle'),

  baselineModeToggle: document.getElementById('baselineModeToggle'),
  baselineModeBar: document.getElementById('baselineModeBar'),
  checklistSearch: document.getElementById('checklistSearch'),
  checklistChapterFilter: document.getElementById('checklistChapterFilter'),
  checklistStatusFilter: document.getElementById('checklistStatusFilter'),
  boardSearch: document.getElementById('boardSearch'),
  boardChapterFilter: document.getElementById('boardChapterFilter'),
  groupChapterSelect: document.getElementById('groupChapterSelect'),
  topicChapterSelect: document.getElementById('topicChapterSelect'),

  ptOverlay: document.getElementById('pageTransition'),
  ptTextLeft: document.getElementById('ptTextLeft'),
  ptTextRight: document.getElementById('ptTextRight'),
  ptSharedImg: document.getElementById('ptSharedImg'),

  sidebar: document.getElementById('appSidebar'),
  backdrop: document.getElementById('sidebarBackdrop'),
  confirmModal: document.getElementById('confirmModal'),
  chapterModal: document.getElementById('chapterModal'),
  groupModal: document.getElementById('groupModal'),
  topicModal: document.getElementById('topicModal'),
  tryoutModal: document.getElementById('tryoutModal')
};

function debounce(fn, wait = 110) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function saveCurrentRoute() {
  try {
    sessionStorage.setItem(ROUTE_STORAGE_KEY, JSON.stringify({
      activeView: state.activeView,
      activeSubtest: state.activeSubtest,
      activeTab: state.activeTab
    }));
  } catch {}
}

function restoreLastRoute() {
  try {
    const raw = sessionStorage.getItem(ROUTE_STORAGE_KEY);
    if (!raw) {
      state.activeView = 'home';
      saveCurrentRoute();
      return;
    }
    const saved = JSON.parse(raw);
    state.activeView = saved && VALID_VIEWS.has(saved.activeView) ? saved.activeView : 'home';

    if (saved?.activeSubtest && SUBTEST_MAP[saved.activeSubtest]) {
      state.activeSubtest = saved.activeSubtest;
      const data = getActiveSubtestData(state.activeSubtest);
      if (data) {
        state.selectedChapterName = data.chapters[0]?.name || '';
        state.expandedChapters = new Set(data.chapters.map(c => c.name));
      }
    }
    if (saved?.activeTab && VALID_TABS.has(saved.activeTab)) {
      state.activeTab = saved.activeTab;
    }
  } catch {
    state.activeView = 'home';
  }
}

function syncSubTabUi(animate = true) {
  const activeId = `tab-${state.activeTab}`;
  for (let i = 0; i < el.tabPanels.length; i++) {
    const panel = el.tabPanels[i];
    if (panel.id === activeId) {
      panel.classList.remove('hidden');
      if (animate) {
        panel.classList.remove('animate-panel');
        void panel.offsetWidth;
        panel.classList.add('animate-panel');
      } else {
        panel.classList.add('animate-panel');
      }
    } else {
      panel.classList.add('hidden');
      panel.classList.remove('animate-panel');
    }
  }

  for (let i = 0; i < el.subtabBtns.length; i++) {
    const btn = el.subtabBtns[i];
    btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
  }
}

function showToast(message, type = 'info') {
  if (!el.toastContainer) return;
  const node = document.createElement('div');
  const border = type === 'error'
    ? 'border-l-rose-500'
    : type === 'success'
      ? 'border-l-emerald-500'
      : 'border-l-[#0099e6]';
  node.className = `bg-[#181a1e] text-white border border-[#32363d] border-l-[3px] ${border} px-4 py-2.5 shadow-xl text-xs font-mono transition-opacity duration-300`;
  node.textContent = message;
  el.toastContainer.appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    setTimeout(() => node.remove(), 300);
  }, 2600);
}

function setSaveStatus(status) {
  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  if (status === 'saving') {
    el.saveStatusDot.className = 'w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0';
    el.mobileSyncDot.className = 'w-2 h-2 rounded-full bg-amber-500 animate-pulse';
    el.saveStatusText.textContent = 'Menyimpan ke Cloud...';
  } else if (status === 'saved') {
    el.saveStatusDot.className = 'w-2 h-2 rounded-full bg-emerald-500 shrink-0';
    el.mobileSyncDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    el.saveStatusText.textContent = 'Sinkron Cloud Aktif';
    el.saveTimeText.textContent = timeStr;
  } else if (status === 'local') {
    el.saveStatusDot.className = 'w-2 h-2 rounded-full bg-slate-400 shrink-0';
    el.mobileSyncDot.className = 'w-2 h-2 rounded-full bg-slate-400';
    el.saveStatusText.textContent = 'Lokal (Belum Login)';
    el.saveTimeText.textContent = timeStr;
  } else {
    el.saveStatusDot.className = 'w-2 h-2 rounded-full bg-rose-500 shrink-0';
    el.mobileSyncDot.className = 'w-2 h-2 rounded-full bg-rose-500';
    el.saveStatusText.textContent = 'Sync Gagal (Lokal Aman)';
    el.saveTimeText.textContent = timeStr;
  }

  updateAuthButton();
}

function updateAuthButton() {
  const btn = el.authActionBtn;
  if (!btn) return;
  const user = getCurrentUser();
  if (user) {
    btn.textContent = 'KELUAR SYNC';
    btn.className = 'w-full py-2 px-3 border border-emerald-600 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white font-display text-[11px] font-semibold tracking-[0.15em] uppercase transition-colors cursor-pointer';
    btn.title = `Terhubung: ${user.email || user.uid}`;
  } else {
    btn.textContent = 'LOGIN SYNC';
    btn.className = 'btn-sweep w-full py-2 px-3 font-display text-[11px] font-semibold tracking-[0.15em] uppercase cursor-pointer';
    btn.title = 'Masuk untuk sinkronisasi data ke cloud';
  }
}

function populateChapterSelects() {
  const { chapters } = getActiveSubtestData();
  const key = `${state.activeSubtest}\x1e${chapters.map(c => c.name).join('\x1f')}`;

  if (key !== lastChapterSelectKey) {
    lastChapterSelectKey = key;
    const chapterSet = new Set(chapters.map(c => c.name));
    const selects = [
      { node: el.checklistChapterFilter, curVal: state.checklistChapter, hasAll: true },
      { node: el.boardChapterFilter, curVal: state.boardChapter, hasAll: true },
      { node: el.groupChapterSelect, curVal: null, hasAll: false },
      { node: el.topicChapterSelect, curVal: null, hasAll: false }
    ];

    for (let i = 0; i < selects.length; i++) {
      const { node: sel, curVal, hasAll } = selects[i];
      if (!sel) continue;
      const prev = curVal !== null ? curVal : sel.value;
      const frag = document.createDocumentFragment();

      if (hasAll) {
        const opt = document.createElement('option');
        opt.value = 'all';
        opt.textContent = `Semua Bab Inti (${chapters.length})`;
        frag.appendChild(opt);
      }
      for (let j = 0; j < chapters.length; j++) {
        const opt = document.createElement('option');
        opt.value = chapters[j].name;
        opt.textContent = chapters[j].name;
        frag.appendChild(opt);
      }

      sel.replaceChildren(frag);
      if (prev && (prev === 'all' ? hasAll : chapterSet.has(prev))) {
        sel.value = prev;
      }
    }
    return;
  }

  if (el.checklistChapterFilter && el.checklistChapterFilter.value !== state.checklistChapter) {
    el.checklistChapterFilter.value = state.checklistChapter;
  }
  if (el.boardChapterFilter && el.boardChapterFilter.value !== state.boardChapter) {
    el.boardChapterFilter.value = state.boardChapter;
  }
}

function handleSelectChapterBar(chName) {
  state.selectedChapterName = chName;
  renderChapterDetailPanel();
  renderChapterBarChart();
}

const checklistHandlers = {
  moveChapter,
  openChapterModal,
  openGroupModal,
  openTopicModal,
  confirmDeleteChapter,
  confirmDeleteGroup,
  confirmDeleteTopic,
  renderAll
};

const tryoutHandlers = {
  onEditTryout: openTryoutModal,
  onDeleteTryout: confirmDeleteTryout
};

function renderAll() {
  updateCountdownAndKPIs();

  if (state.activeView === 'home') {
    el.contentWrap?.classList.add('hidden');
    renderHomeView();
    el.homeView ||= document.getElementById('view-home');
    el.homeView?.classList.remove('hidden');
    if (el.mobileBadge) el.mobileBadge.textContent = 'HOME';
    return;
  }

el.homeView ||= document.getElementById('view-home');
  el.homeView?.classList.add('hidden');
  leaveHomeView();
  el.contentWrap?.classList.remove('hidden');

  if (state.activeView === 'calendar') {
    el.mainHeader?.classList.add('hidden');
    el.subtestView.classList.add('hidden');
    el.tryoutView.classList.add('hidden');
    el.newsView?.classList.add('hidden');
    el.calendarView?.classList.remove('hidden');
    if (el.mobileBadge) el.mobileBadge.textContent = 'KAL';
    renderCalendarView();
    return;
  }

  if (state.activeView === 'news') {
    el.mainHeader?.classList.add('hidden');
    el.subtestView.classList.add('hidden');
    el.tryoutView.classList.add('hidden');
    el.calendarView?.classList.add('hidden');
    renderNewsView();
    el.newsView ||= document.getElementById('view-news');
    el.newsView?.classList.remove('hidden');
    if (el.mobileBadge) el.mobileBadge.textContent = 'NEWS';
    return;
  }

  el.mainHeader?.classList.remove('hidden');
  el.calendarView?.classList.add('hidden');
  el.newsView?.classList.add('hidden');

  if (state.activeView === 'tryout') {
    el.subtestView.classList.add('hidden');
    el.tryoutView.classList.remove('hidden');
    renderTryoutCharts();
    renderTryoutView(tryoutHandlers);
    return;
  }

  el.tryoutView.classList.add('hidden');
  el.subtestView.classList.remove('hidden');
  populateChapterSelects();

  if (el.baselineModeToggle) el.baselineModeToggle.checked = state.baselineMode;
  if (el.baselineModeBar) el.baselineModeBar.classList.toggle('bg-amber-50/70', state.baselineMode);

  if (state.activeTab === 'analytics') {
    renderLineChart();
    renderChapterBarChart(handleSelectChapterBar);
    renderChapterDetailPanel();
  } else if (state.activeTab === 'checklist') {
    renderChecklist(checklistHandlers);
  } else if (state.activeTab === 'mastery') {
    renderMasteryCharts();
    renderMasteryBoard(renderAll);
  }
}

// ============================================================================
// NAVIGASI VIEW, SUBTEST & TRANSISI 1 GAMBAR TETAP
// ============================================================================
function updateActiveNavStyles() {
  el.navHomeBtn?.classList.toggle('is-active', state.activeView === 'home');
  for (let i = 0; i < el.subtestBtns.length; i++) {
    const btn = el.subtestBtns[i];
    btn.classList.toggle('is-active', state.activeView === 'subtest' && btn.dataset.subtest === state.activeSubtest);
  }
  el.navTryoutBtn?.classList.toggle('is-active', state.activeView === 'tryout');
  el.navNewsBtn?.classList.toggle('is-active', state.activeView === 'news');
  el.navCalendarSidebarBtn?.classList.toggle('is-active', state.activeView === 'calendar');
}

function initTransitionImages() {
  // Bersihkan cache daftar multi-gambar lama bila masih tersisa di browser
  try { localStorage.removeItem(TRANSITION_MEDIA.cacheKey); } catch {}

  setHomeHeroImage(LOADING_IMAGE_URL);
  if (el.ptSharedImg) {
    el.ptSharedImg.setAttribute('href', LOADING_IMAGE_URL);
  }
}

function runPageTransition(leftLabel, rightLabel, onSwap) {
  const overlay = el.ptOverlay;
  if (!overlay) {
    onSwap();
    return;
  }

  clearTimeout(ptSwapTimer);
  clearTimeout(ptLeaveTimer);
  clearTimeout(ptEndTimer);

  if (el.ptTextLeft) el.ptTextLeft.textContent = leftLabel;
  if (el.ptTextRight) el.ptTextRight.textContent = rightLabel;

  if (el.ptSharedImg && el.ptSharedImg.getAttribute('href') !== LOADING_IMAGE_URL) {
    el.ptSharedImg.setAttribute('href', LOADING_IMAGE_URL);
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

function openHomePage() {
  if (state.activeView === 'home') {
    closeMobileDrawer();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  closeMobileDrawer();

  runPageTransition('NVO', 'HOME', () => {
    state.activeView = 'home';
    saveCurrentRoute();
    updateActiveNavStyles();
    renderAll();
  });
}

function selectSubtest(subtestId) {
  if (state.activeView === 'subtest' && state.activeSubtest === subtestId) {
    closeMobileDrawer();
    return;
  }

  const sub = SUBTEST_MAP[subtestId];
  closeMobileDrawer();

  runPageTransition(sub.category, sub.code, () => {
    state.activeView = 'subtest';
    state.activeSubtest = subtestId;
    state.checklistSearch = '';
    state.checklistChapter = 'all';
    state.checklistStatus = 'all';
    state.boardSearch = '';
    state.boardChapter = 'all';
    state.baselineMode = false;

    if (el.checklistSearch) el.checklistSearch.value = '';
    if (el.checklistStatusFilter) el.checklistStatusFilter.value = 'all';
    if (el.boardSearch) el.boardSearch.value = '';

    const data = getActiveSubtestData(subtestId);
    state.selectedChapterName = data.chapters[0]?.name || '';
    state.expandedChapters = new Set(data.chapters.map(c => c.name));

    saveCurrentRoute();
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

  runPageTransition('NVO', 'TRYOUT', () => {
    state.activeView = 'tryout';
    saveCurrentRoute();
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

  runPageTransition('NVO', 'KALENDER', () => {
    state.activeView = 'calendar';
    saveCurrentRoute();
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

  runPageTransition('NVO', 'BERITA', () => {
    state.activeView = 'news';
    saveCurrentRoute();
    updateActiveNavStyles();
    renderAll();
  });
}

function switchSubTab(tabName) {
  state.activeTab = tabName;
  saveCurrentRoute();
  syncSubTabUi(true);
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
function openMobileDrawer() {
  el.sidebar?.classList.remove('-translate-x-full');
  el.backdrop?.classList.remove('hidden');
}
function closeMobileDrawer() {
  el.sidebar?.classList.add('-translate-x-full');
  el.backdrop?.classList.add('hidden');
}

// ============================================================================
// MODALS & OPERASI CRUD (BAB, CAKUPAN, SUB-TOPIK, TRYOUT)
// ============================================================================
function openConfirmModal(title, message, actionLabel, onConfirm) {
  document.getElementById('confirmModalTitle').textContent = title;
  document.getElementById('confirmModalMessage').textContent = message;
  document.getElementById('confirmModalActionBtn').textContent = actionLabel;
  pendingConfirmAction = onConfirm;
  el.confirmModal.classList.remove('hidden');
  el.confirmModal.classList.add('flex');
}
function closeConfirmModal() {
  el.confirmModal.classList.add('hidden');
  el.confirmModal.classList.remove('flex');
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
function openChapterModal(editName = '') {
  const data = getActiveSubtestData();
  const ch = editName ? data.chapters.find(c => c.name === editName) : null;
  document.getElementById('chapterModalTitle').textContent = editName ? 'Edit Bab Inti' : `Tambah Bab (${state.activeSubtest})`;
  document.getElementById('chapterEditOldName').value = editName;
  document.getElementById('chapterNameInput').value = ch ? ch.name : '';
  document.getElementById('chapterShortInput').value = ch ? ch.shortName : '';
  el.chapterModal.classList.remove('hidden');
  el.chapterModal.classList.add('flex');
  document.getElementById('chapterNameInput').focus();
}
function closeChapterModal() {
  el.chapterModal.classList.add('hidden');
  el.chapterModal.classList.remove('flex');
}

// Modal Cakupan
function openGroupModal({ chapter = '', group = '', isEdit = false } = {}) {
  const data = getActiveSubtestData();
  if (data.chapters.length === 0) {
    showToast('Buat minimal 1 Bab Inti terlebih dahulu.', 'error');
    return;
  }
  populateChapterSelects();
  el.groupChapterSelect.value = chapter && data.chapters.some(c => c.name === chapter) ? chapter : data.chapters[0].name;
  document.getElementById('groupModalTitle').textContent = isEdit ? 'Edit Cakupan' : 'Tambah Cakupan Baru';
  document.getElementById('groupOldChapter').value = isEdit ? chapter : '';
  document.getElementById('groupOldName').value = isEdit ? group : '';
  document.getElementById('groupNameInput').value = isEdit ? group : '';
  document.getElementById('groupFirstTopicInput').value = '';
  document.getElementById('groupFirstTopicWrapper').classList.toggle('hidden', isEdit);
  el.groupModal.classList.remove('hidden');
  el.groupModal.classList.add('flex');
  document.getElementById('groupNameInput').focus();
}
function closeGroupModal() {
  el.groupModal.classList.add('hidden');
  el.groupModal.classList.remove('flex');
}

// Modal Sub-Topik
function updateTopicGroupDatalist(chName) {
  const dl = document.getElementById('topicGroupDatalist');
  const groups = getGroupsForChapter(chName);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < groups.length; i++) {
    const opt = document.createElement('option');
    opt.value = groups[i];
    frag.appendChild(opt);
  }
  dl.replaceChildren(frag);
}

function openTopicModal({ topic = null, chapter = '', group = '' } = {}) {
  const data = getActiveSubtestData();
  if (data.chapters.length === 0) {
    showToast('Buat minimal 1 Bab Inti terlebih dahulu.', 'error');
    return;
  }
  populateChapterSelects();
  const chSel = el.topicChapterSelect;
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
  el.topicModal.classList.remove('hidden');
  el.topicModal.classList.add('flex');
  document.getElementById('topicTitleInput').focus();
}
function closeTopicModal() {
  el.topicModal.classList.add('hidden');
  el.topicModal.classList.remove('flex');
}

// Modal Tryout
function openTryoutModal(item = null) {
  document.getElementById('tryoutModalTitle').textContent = item ? 'Edit Catatan Tryout' : 'Tambah Nilai Tryout';
  document.getElementById('tryoutEditId').value = item ? item.id : '';
  document.getElementById('tryoutDateInput').value = item ? item.date : getTodayIso();
  document.getElementById('tryoutNameInput').value = item ? item.name : `TO #${state.tryouts.length + 1}`;
  document.getElementById('tryoutScoreInput').value = item ? item.score : '';
  document.getElementById('tryoutNoteInput').value = item ? (item.note || '') : '';

  for (let i = 0; i < ALL_SUBTESTS.length; i++) {
    const s = ALL_SUBTESTS[i];
    const inp = document.getElementById(`tryoutSub-${s.id}`);
    if (inp) inp.value = item?.subScores?.[s.id] ?? '';
  }

  el.tryoutModal.classList.remove('hidden');
  el.tryoutModal.classList.add('flex');
  document.getElementById('tryoutScoreInput').focus();
}
function closeTryoutModal() {
  el.tryoutModal.classList.add('hidden');
  el.tryoutModal.classList.remove('flex');
}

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
  el.unitPercentBtn.className = isPct ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  el.unitCountBtn.className = !isPct ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  el.dedupOffBtn.className = !state.deduplicated ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  el.dedupOnBtn.className = state.deduplicated ? 'text-[#38bdf8] font-semibold cursor-pointer' : 'sb-bot hover:text-white cursor-pointer';
  el.dedupToggle.checked = state.deduplicated;
}

function bindEvents() {
  // Mobile drawer
  document.getElementById('mobileMenuBtn')?.addEventListener('click', openMobileDrawer);
  document.getElementById('closeMobileMenuBtn')?.addEventListener('click', closeMobileDrawer);
  el.backdrop?.addEventListener('click', closeMobileDrawer);

  // Navigasi Home (Menu Sidebar + Brand Logo)
  el.navHomeBtn?.addEventListener('click', openHomePage);
  document.getElementById('navBrandHomeBtn')?.addEventListener('click', openHomePage);

  // Dropdown sidebar bertingkat
  bindDropdown('navSubtestToggle', 'navSubtestBody', 'navSubtestChevron');
  bindDropdown('navTpsToggle', 'navTpsBody', 'navTpsChevron');
  bindDropdown('navTlToggle', 'navTlBody', 'navTlChevron');

  el.subtestBtns.forEach(btn => {
    btn.addEventListener('click', () => selectSubtest(btn.dataset.subtest));
  });
  el.navTryoutBtn?.addEventListener('click', openTryoutPage);
  el.navNewsBtn?.addEventListener('click', openNewsPage);

  if (el.navCalendarSidebarBtn) {
    el.navCalendarSidebarBtn.addEventListener('click', openCalendarPage);
    el.navCalendarSidebarBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCalendarPage(); }
    });
  }
  document.getElementById('navCalendarMobileBtn')?.addEventListener('click', openCalendarPage);

  // Sub-tabs di halaman subtest
  el.subtabBtns.forEach(btn => {
    btn.addEventListener('click', () => switchSubTab(btn.dataset.tab));
  });

  // Footer mode switcher
  el.unitPercentBtn.addEventListener('click', () => { state.unit = 'percent'; syncModeButtons(); renderAll(); });
  el.unitCountBtn.addEventListener('click', () => { state.unit = 'count'; syncModeButtons(); renderAll(); });
  el.dedupOffBtn.addEventListener('click', () => { state.deduplicated = false; syncModeButtons(); renderAll(); });
  el.dedupOnBtn.addEventListener('click', () => { state.deduplicated = true; syncModeButtons(); renderAll(); });
  el.dedupToggle.addEventListener('change', (e) => { state.deduplicated = e.target.checked; syncModeButtons(); renderAll(); });

  // Simulator Tab 1
  el.modelBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      state.model = btn.dataset.model;
      for (let i = 0; i < el.modelBtns.length; i++) {
        const b = el.modelBtns[i];
        const active = b.dataset.model === state.model;
        b.className = active
          ? 'model-btn px-2.5 py-1 text-[11px] font-mono font-semibold bg-[#181a1e] text-white cursor-pointer'
          : 'model-btn px-2.5 py-1 text-[11px] font-mono font-semibold txt-muted hover:text-[#14171c] cursor-pointer';
      }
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

  el.baselineModeToggle?.addEventListener('change', (e) => {
    state.baselineMode = e.target.checked;
    el.baselineModeBar?.classList.toggle('bg-amber-50/70', state.baselineMode);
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
    if (el.checklistChapterFilter) el.checklistChapterFilter.value = state.selectedChapterName;
    state.expandedChapters.add(state.selectedChapterName);
    switchSubTab('checklist');
  });

  // Filter Checklist & Penguasaan (hanya re-render panel daftar, bebas redraw grafik/KPI)
  const debouncedChecklist = debounce(() => renderChecklist(checklistHandlers), 100);
  el.checklistSearch.addEventListener('input', (e) => {
    state.checklistSearch = e.target.value;
    debouncedChecklist();
  });
  el.checklistChapterFilter.addEventListener('change', (e) => {
    state.checklistChapter = e.target.value;
    renderChecklist(checklistHandlers);
  });
  el.checklistStatusFilter.addEventListener('change', (e) => {
    state.checklistStatus = e.target.value;
    renderChecklist(checklistHandlers);
  });
  document.getElementById('expandAllBtn').addEventListener('click', () => {
    getActiveSubtestData().chapters.forEach(c => state.expandedChapters.add(c.name));
    renderChecklist(checklistHandlers);
  });
  document.getElementById('collapseAllBtn').addEventListener('click', () => {
    state.expandedChapters.clear();
    renderChecklist(checklistHandlers);
  });

  const debouncedMasteryBoard = debounce(() => renderMasteryBoard(renderAll), 100);
  el.boardSearch.addEventListener('input', (e) => {
    state.boardSearch = e.target.value;
    debouncedMasteryBoard();
  });
  el.boardChapterFilter.addEventListener('change', (e) => {
    state.boardChapter = e.target.value;
    renderMasteryBoard(renderAll);
  });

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
    const targetCh = el.groupChapterSelect.value;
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

  el.topicChapterSelect.addEventListener('change', (e) => updateTopicGroupDatalist(e.target.value));
  document.getElementById('openAddTopicBtn').addEventListener('click', () => openTopicModal({ chapter: state.checklistChapter !== 'all' ? state.checklistChapter : getActiveSubtestData().chapters[0]?.name }));
  document.getElementById('closeTopicModalBtn').addEventListener('click', closeTopicModal);
  document.getElementById('cancelTopicModalBtn').addEventListener('click', closeTopicModal);
  document.getElementById('confirmTopicBtn').addEventListener('click', () => {
    const data = getActiveSubtestData();
    const editId = document.getElementById('topicEditId').value;
    const ch = el.topicChapterSelect.value;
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

  const debouncedTryoutSearch = debounce(() => renderTryoutView(tryoutHandlers), 120);
  document.getElementById('toSearchInput').addEventListener('input', (e) => {
    state.tryoutSearch = e.target.value;
    debouncedTryoutSearch();
  });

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
  const closeAuthModal = () => {
    authModal.classList.add('hidden');
    authModal.classList.remove('flex');
  };

  el.authActionBtn.addEventListener('click', async () => {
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
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Cadangan JSON diunduh.', 'success');
  });

  const importFileInput = document.getElementById('importFileInput');
  document.getElementById('importJsonBtn').addEventListener('click', () => importFileInput.click());
  importFileInput.addEventListener('change', (e) => {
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
    if (state.activeView === 'home') {
      showToast('Halaman Home tidak memiliki data untuk dikosongkan.', 'info');
      return;
    }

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
restoreLastRoute();
bindEvents();
syncModeButtons();
syncSubTabUi(false);
updateActiveNavStyles();
initHomeModule({
  onOpenNews: openNewsPage,
  onSelectSubtest: selectSubtest,
  onOpenTryout: openTryoutPage
});
initNewsModule({ onToast: showToast });
initTransitionImages();
renderAll();
initFirebase({
  onDataChange: renderAll,
  onStatusChange: setSaveStatus,
  onToast: showToast
});
initCalendarModule({
  onNavigateCalendar: () => {
    state.activeView = 'calendar';
    saveCurrentRoute();
    updateActiveNavStyles();
    renderAll();
  },
  onToast: showToast,
  onConfirm: openConfirmModal
});