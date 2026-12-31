import { state, triggerAutoSave } from "./store.js";

const NEWS_FEED_URL = './data/news.json';

const newsUi = {
  loaded: false,
  loading: false,
  error: '',
  updatedAt: '',
  categories: [
    { id: 'utbk-snbt', label: 'UTBK / SNBT' },
    { id: 'snpmb', label: 'SNPMB' }
  ],
  items: [],
  activeTab: 'all', // 'all' | 'utbk-snbt' | 'snpmb' | 'saved'
  search: '',
  sort: 'newest',   // 'newest' | 'oldest'
  editingNoteId: ''
};

let toastFn = () => {};
let boundContainer = null;

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeUrl(url = '') {
  return /^https?:\/\//i.test(url) ? url : '#';
}

function safeImageUrl(url = '') {
  return /^https?:\/\//i.test(url) ? url : '';
}

function formatDateTimeWib(iso) {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(ts));
}

function formatRelativeTime(iso) {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} hari lalu`;
  return formatDateTimeWib(iso);
}

function normalizeTitleKey(title = '') {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function getCategoryLabel(catId) {
  const found = newsUi.categories.find(c => c.id === catId);
  return found ? found.label : String(catId || 'BERITA').toUpperCase();
}

function getSavedList() {
  if (!Array.isArray(state.savedNews)) state.savedNews = [];
  return state.savedNews;
}

function toggleSaveNews(id) {
  const saved = getSavedList();
  const idx = saved.findIndex(item => item.id === id);

  if (idx !== -1) {
    saved.splice(idx, 1);
    if (newsUi.editingNoteId === id) newsUi.editingNoteId = '';
    triggerAutoSave({ recordLog: false });
    toastFn('Berita dihapus dari tersimpan.', 'info');
    renderNewsView();
    return;
  }

  const target = newsUi.items.find(item => item.id === id);
  if (!target) return;

  saved.unshift({
    id: target.id,
    category: target.category,
    title: target.title,
    source: target.source,
    link: target.link,
    image: target.image || '',
    publishedAt: target.publishedAt,
    savedAt: new Date().toISOString(),
    note: ''
  });

  triggerAutoSave({ recordLog: false });
  toastFn('Berita disimpan & disinkronkan.', 'success');
  renderNewsView();
}

function saveNewsNote(id, noteText) {
  const found = getSavedList().find(item => item.id === id);
  if (!found) return;
  found.note = noteText.trim();
  newsUi.editingNoteId = '';
  triggerAutoSave({ recordLog: false });
  toastFn('Catatan berita disimpan.', 'success');
  renderNewsView();
}

async function fetchNewsFeed(force = false) {
  if (newsUi.loading) return;
  if (newsUi.loaded && !force) return;

  newsUi.loading = true;
  newsUi.error = '';
  renderNewsView();

  try {
    const url = force ? `${NEWS_FEED_URL}?t=${Date.now()}` : NEWS_FEED_URL;
    const res = await fetch(url, { cache: force ? 'no-store' : 'default' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    if (Array.isArray(data.categories) && data.categories.length > 0) {
      newsUi.categories = data.categories;
    }
    newsUi.items = Array.isArray(data.items) ? data.items : [];
    newsUi.updatedAt = data.updatedAt || '';
    newsUi.loaded = true;
  } catch (err) {
    newsUi.error = `Belum bisa memuat ${NEWS_FEED_URL} (${err.message}). Pastikan workflow Update News Feed sudah dijalankan minimal sekali.`;
  } finally {
    newsUi.loading = false;
    renderNewsView();
  }
}

function ensureNewsContainer() {
  let el = document.getElementById('view-news');
  if (el) return el;

  const anchor = document.getElementById('view-tryout') || document.getElementById('view-subtest');
  if (!anchor || !anchor.parentElement) return null;

  el = document.createElement('section');
  el.id = 'view-news';
  el.className = 'hidden space-y-6';
  anchor.parentElement.appendChild(el);
  return el;
}

function bindNewsEvents(container) {
  if (!container || boundContainer === container) return;
  boundContainer = container;

  container.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-news-tab]');
    if (tabBtn) {
      newsUi.activeTab = tabBtn.dataset.newsTab;
      renderNewsView();
      return;
    }

    if (e.target.closest('#newsRefreshBtn')) {
      fetchNewsFeed(true);
      return;
    }

    const saveBtn = e.target.closest('[data-news-save]');
    if (saveBtn) {
      const id = decodeURIComponent(saveBtn.dataset.newsSave);
      toggleSaveNews(id);
      return;
    }

    const noteToggleBtn = e.target.closest('[data-news-note-edit]');
    if (noteToggleBtn) {
      const id = decodeURIComponent(noteToggleBtn.dataset.newsNoteEdit);
      newsUi.editingNoteId = newsUi.editingNoteId === id ? '' : id;
      renderNewsView();
      const input = container.querySelector('#newsNoteInput');
      if (input) input.focus();
      return;
    }

    const noteSaveBtn = e.target.closest('[data-news-note-save]');
    if (noteSaveBtn) {
      const id = decodeURIComponent(noteSaveBtn.dataset.newsNoteSave);
      const input = container.querySelector('#newsNoteInput');
      saveNewsNote(id, input ? input.value : '');
      return;
    }

    if (e.target.closest('[data-news-note-cancel]')) {
      newsUi.editingNoteId = '';
      renderNewsView();
    }
  });

  container.addEventListener('input', (e) => {
    if (e.target.id === 'newsSearchInput') {
      newsUi.search = e.target.value;
      renderNewsListOnly(container);
    }
  });

  container.addEventListener('change', (e) => {
    if (e.target.id === 'newsSortSelect') {
      newsUi.sort = e.target.value;
      renderNewsListOnly(container);
    }
  });
}

function getFilteredNews() {
  let list = [];

  if (newsUi.activeTab === 'saved') {
    list = [...getSavedList()];
  } else if (newsUi.activeTab === 'all') {
    const seen = new Set();
    for (const item of newsUi.items) {
      const key = normalizeTitleKey(item.title);
      if (!seen.has(key)) {
        seen.add(key);
        list.push(item);
      }
    }
  } else {
    list = newsUi.items.filter(item => item.category === newsUi.activeTab);
  }

  const q = newsUi.search.trim().toLowerCase();
  if (q) {
    list = list.filter(item =>
      (item.title || '').toLowerCase().includes(q) ||
      (item.source || '').toLowerCase().includes(q) ||
      (item.note || '').toLowerCase().includes(q)
    );
  }

  list.sort((a, b) => {
    const ta = Date.parse(a.publishedAt) || 0;
    const tb = Date.parse(b.publishedAt) || 0;
    return newsUi.sort === 'oldest' ? ta - tb : tb - ta;
  });

  return list;
}

function buildNewsCardsHtml(list) {
  if (newsUi.loading && newsUi.activeTab !== 'saved') {
    return `<div class="p-6 border border-def bg-surface text-xs font-mono txt-muted">Memuat daftar berita terbaru...</div>`;
  }

  if (newsUi.error && newsUi.activeTab !== 'saved') {
    return `
      <div class="p-5 border border-amber-300 bg-amber-50/70 text-amber-900 text-xs font-mono leading-relaxed">
        ${escapeHtml(newsUi.error)}
      </div>
    `;
  }

  if (list.length === 0) {
    const msg = newsUi.activeTab === 'saved'
      ? 'Belum ada berita tersimpan. Klik tombol "Simpan" pada berita yang ingin diarsipkan.'
      : 'Tidak ada berita yang cocok dengan filter atau kata kunci saat ini.';
    return `<div class="p-6 border border-def bg-surface text-xs font-mono txt-muted">${msg}</div>`;
  }

  const savedMap = new Map(getSavedList().map(s => [s.id, s]));

  return list.map(item => {
    const savedObj = savedMap.get(item.id);
    const saved = Boolean(savedObj);
    const encId = encodeURIComponent(item.id);
    const href = safeUrl(item.link);
    const imgSrc = safeImageUrl(item.image);
    const isDirectUrl = href !== '#' && !href.includes('news.google.com');
    const waybackHref = `https://web.archive.org/web/*/${encodeURIComponent(href)}`;
    const isEditing = saved && newsUi.editingNoteId === item.id;

    return `
      <article class="p-4 border border-def bg-surface hover:border-slate-400 transition-colors">
        <div class="flex flex-col sm:flex-row gap-3.5">
          ${imgSrc ? `
            <a data-news-thumb="1" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="block w-full h-40 sm:w-36 sm:h-24 shrink-0 overflow-hidden border border-def bg-subtle">
              <img src="${escapeHtml(imgSrc)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('[data-news-thumb]')?.remove()" class="w-full h-full object-cover" />
            </a>
          ` : ''}

          <div class="flex-1 min-w-0 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
              <div class="flex items-center gap-2">
                <span class="px-1.5 py-0.5 bg-subtle border border-def font-semibold txt-accent">${escapeHtml(getCategoryLabel(item.category))}</span>
                <span class="font-semibold txt-secondary">${escapeHtml(item.source || 'Media')}</span>
              </div>
              <span class="txt-muted" title="${escapeHtml(formatDateTimeWib(item.publishedAt))}">${escapeHtml(formatRelativeTime(item.publishedAt))}</span>
            </div>

            <h3 class="text-sm font-semibold txt-primary leading-snug">
              <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="hover:text-[#0099e6] transition-colors">
                ${escapeHtml(item.title)}
              </a>
            </h3>

            ${savedObj?.note && !isEditing ? `
              <div class="px-2.5 py-1.5 bg-subtle border-l-2 border-l-[#0099e6] text-[11px] font-mono txt-secondary">
                Catatan: ${escapeHtml(savedObj.note)}
              </div>
            ` : ''}

            ${isEditing ? `
              <div class="flex flex-wrap items-center gap-2 pt-1">
                <input id="newsNoteInput" type="text" value="${escapeHtml(savedObj?.note || '')}" placeholder="Tulis catatan singkat (mis. jadwal daftar)..." class="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs font-mono border border-def bg-subtle txt-primary focus:outline-none focus:border-[#0099e6]" />
                <button type="button" data-news-note-save="${encId}" class="px-2.5 py-1.5 text-[10px] font-mono font-semibold bg-[#181a1e] text-white cursor-pointer">SIMPAN</button>
                <button type="button" data-news-note-cancel="1" class="px-2.5 py-1.5 text-[10px] font-mono border border-def bg-subtle txt-muted cursor-pointer">BATAL</button>
              </div>
            ` : ''}

            <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-def/60 text-[10px] font-mono">
              <div class="flex items-center gap-3">
                <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" class="txt-accent font-semibold hover:underline">Buka Artikel ↗</a>
                ${isDirectUrl ? `<a href="${escapeHtml(waybackHref)}" target="_blank" rel="noopener noreferrer" class="txt-muted hover:text-[#14171c]">Arsip Wayback</a>` : ''}
              </div>
              <div class="flex items-center gap-2">
                ${saved ? `
                  <button type="button" data-news-note-edit="${encId}" class="px-2 py-1 border border-def bg-subtle txt-secondary hover:border-slate-400 cursor-pointer">
                    ${savedObj.note ? 'Edit Catatan' : '+ Catatan'}
                  </button>
                ` : ''}
                <button type="button" data-news-save="${encId}" class="px-2.5 py-1 border cursor-pointer ${
                  saved
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-semibold'
                    : 'border-def bg-subtle txt-secondary hover:bg-[#181a1e] hover:text-white'
                }">
                  ${saved ? '★ Tersimpan' : '☆ Simpan'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

function renderNewsListOnly(container) {
  const listEl = container.querySelector('#newsCardsContainer');
  const countEl = container.querySelector('#newsResultCount');
  if (!listEl) return;
  const filtered = getFilteredNews();
  if (countEl) countEl.textContent = `${filtered.length} berita`;
  listEl.innerHTML = buildNewsCardsHtml(filtered);
}

export function initNewsModule({ onToast } = {}) {
  if (typeof onToast === 'function') toastFn = onToast;
  const container = ensureNewsContainer();
  bindNewsEvents(container);
}

export function renderNewsView() {
  const container = ensureNewsContainer();
  if (!container) return;
  bindNewsEvents(container);

  if (!newsUi.loaded && !newsUi.loading && !newsUi.error) {
    fetchNewsFeed(false);
  }

  const savedCount = getSavedList().length;
  const filtered = getFilteredNews();

  const tabs = [
    { id: 'all', label: 'SEMUA' },
    ...newsUi.categories.map(c => ({ id: c.id, label: c.label.toUpperCase() })),
    { id: 'saved', label: `TERSIMPAN (${savedCount})` }
  ];

  container.innerHTML = `
    <div class="border border-def bg-surface p-5 space-y-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-[10px] font-mono font-semibold tracking-[0.18em] txt-accent uppercase">FEED // RSS AGGREGATOR</p>
          <h2 class="font-display text-xl font-bold txt-primary mt-0.5">Pantauan Berita UTBK & SNPMB</h2>
          <p class="text-[11px] font-mono txt-muted mt-1">
            Pembaruan feed terakhir: ${newsUi.updatedAt ? escapeHtml(formatDateTimeWib(newsUi.updatedAt)) + ' WIB' : 'Belum dimuat'}
          </p>
        </div>
        <button id="newsRefreshBtn" type="button" class="px-3 py-1.5 border border-def bg-subtle hover:bg-[#181a1e] hover:text-white text-[11px] font-mono font-semibold txt-secondary transition-colors cursor-pointer">
          ${newsUi.loading ? 'MEMUAT...' : '↻ MUAT ULANG'}
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-def">
        <div class="flex flex-wrap items-center gap-1 border border-def p-0.5 bg-subtle">
          ${tabs.map(t => `
            <button type="button" data-news-tab="${escapeHtml(t.id)}" class="px-2.5 py-1 text-[11px] font-mono font-semibold cursor-pointer ${
              newsUi.activeTab === t.id
                ? 'bg-[#181a1e] text-white'
                : 'txt-muted hover:text-[#14171c]'
            }">${escapeHtml(t.label)}</button>
          `).join('')}
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input id="newsSearchInput" type="search" value="${escapeHtml(newsUi.search)}" placeholder="Cari judul" class="px-2.5 py-1.5 text-xs font-mono border border-def bg-subtle txt-primary w-48 sm:w-56 focus:outline-none focus:border-[#0099e6]" />
          <select id="newsSortSelect" class="px-2.5 py-1.5 text-xs font-mono border border-def bg-subtle txt-primary cursor-pointer">
            <option value="newest" ${newsUi.sort === 'newest' ? 'selected' : ''}>Terbaru</option>
            <option value="oldest" ${newsUi.sort === 'oldest' ? 'selected' : ''}>Terlama</option>
          </select>
          <span id="newsResultCount" class="text-[11px] font-mono txt-muted min-w-[68px] text-right">${filtered.length} berita</span>
        </div>
      </div>
    </div>

    <div id="newsCardsContainer" class="space-y-3">
      ${buildNewsCardsHtml(filtered)}
    </div>
  `;
}