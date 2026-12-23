import { state, triggerAutoSave } from "./store.js";

const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const MONTH_SHORT = [
  'JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN',
  'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'
];
const DAY_FULL = [
  'Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'
];

export const CALENDAR_COLORS = [
  { id: 'blue',    label: 'Biru',    hex: '#0099e6', soft: '#e0f2fe', text: '#0369a1' },
  { id: 'emerald', label: 'Hijau',   hex: '#059669', soft: '#d1fae5', text: '#047857' },
  { id: 'amber',   label: 'Kuning',  hex: '#d97706', soft: '#fef3c7', text: '#b45309' },
  { id: 'rose',    label: 'Merah',   hex: '#e11d48', soft: '#ffe4e6', text: '#be123c' },
  { id: 'violet',  label: 'Ungu',    hex: '#7c3aed', soft: '#ede9fe', text: '#6d28d9' },
  { id: 'slate',   label: 'Abu-abu', hex: '#475569', soft: '#e2e8f0', text: '#334155' }
];

const DISMISSED_STORAGE_KEY = 'nvo_cal_dismissed_alerts_v1';
const CLOCK_ITEM_HEIGHT = 34;

let viewYear = new Date().getFullYear();
let viewMonth = new Date().getMonth();
let selectedDateIso = getLocalTodayIso();
let clockHour = 19;
let clockMinute = 0;
let selectedColorId = 'blue';
let activeAlertEvent = null;
let alertWatcherId = null;
let noteSaveTimer = null;
let onNavigateCalendarCb = null;
let onToastCb = null;
let onConfirmCb = null;

function ensureCalendarState() {
  if (!Array.isArray(state.calendarEvents)) state.calendarEvents = [];
  if (!state.calendarNotes || typeof state.calendarNotes !== 'object') state.calendarNotes = {};
}

export function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalTzShort() {
  try {
    const parts = new Intl.DateTimeFormat('id-ID', { timeZoneName: 'short' }).formatToParts(new Date());
    return parts.find(p => p.type === 'timeZoneName')?.value || '';
  } catch {
    return '';
  }
}

function parseIsoDate(iso) {
  const [y, m, d] = String(iso || getLocalTodayIso()).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatFullDateId(iso) {
  const dt = parseIsoDate(iso);
  return `${DAY_FULL[dt.getDay()]}, ${dt.getDate()} ${MONTH_NAMES[dt.getMonth()]} ${dt.getFullYear()}`;
}

function formatShortDateUpper(iso) {
  const dt = parseIsoDate(iso);
  return `${String(dt.getDate()).padStart(2, '0')} ${MONTH_SHORT[dt.getMonth()]} ${dt.getFullYear()}`;
}

function escapeHtml(str) {
  const map = {
    '&': '&' + 'amp;',
    '<': '&' + 'lt;',
    '>': '&' + 'gt;',
    '"': '&' + 'quot;',
    "'": '&' + '#39;'
  };
  return String(str || '').replace(/[&<>"']/g, (ch) => map[ch]);
}

function getColorMeta(colorId) {
  return CALENDAR_COLORS.find(c => c.id === colorId) || CALENDAR_COLORS[0];
}

function getDismissedSet() {
  try {
    const raw = JSON.parse(localStorage.getItem(DISMISSED_STORAGE_KEY) || '[]');
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function saveDismissedKey(key) {
  const set = getDismissedSet();
  set.add(key);
  const trimmed = Array.from(set).slice(-120);
  try {
    localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {}
}

function makeAlertKey(ev) {
  return `${ev.id}__${ev.date}__${ev.time}`;
}

// ============================================================================
// SCROLL CLOCK (TANPA KETIK KEYBOARD)
// ============================================================================
function buildScrollClock() {
  const hourCol = document.getElementById('calClockHourCol');
  const minCol = document.getElementById('calClockMinCol');
  if (!hourCol || !minCol) return;

  hourCol.innerHTML = '';
  for (let h = 0; h < 24; h++) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'cal-clock-item';
    item.dataset.val = String(h);
    item.textContent = String(h).padStart(2, '0');
    item.addEventListener('click', () => {
      clockHour = h;
      hourCol.scrollTo({ top: h * CLOCK_ITEM_HEIGHT, behavior: 'smooth' });
      syncClockVisuals();
    });
    hourCol.appendChild(item);
  }

  minCol.innerHTML = '';
  for (let m = 0; m < 60; m++) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'cal-clock-item';
    item.dataset.val = String(m);
    item.textContent = String(m).padStart(2, '0');
    item.addEventListener('click', () => {
      clockMinute = m;
      minCol.scrollTo({ top: m * CLOCK_ITEM_HEIGHT, behavior: 'smooth' });
      syncClockVisuals();
    });
    minCol.appendChild(item);
  }

  // Kunci 1 klik scroll mouse = tepat 1 langkah (tetap mulus di touchpad & sentuh HP)
  const attachWheelStep = (colEl, maxVal, getVal, setVal) => {
    let trackpadAcc = 0;
    let accTimer = null;

    colEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (e.deltaY === 0) return;

      let dir = 0;
      if (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 40) {
        dir = e.deltaY > 0 ? 1 : -1;
        trackpadAcc = 0;
      } else {
        trackpadAcc += e.deltaY;
        clearTimeout(accTimer);
        accTimer = setTimeout(() => { trackpadAcc = 0; }, 120);
        if (Math.abs(trackpadAcc) >= CLOCK_ITEM_HEIGHT) {
          dir = trackpadAcc > 0 ? 1 : -1;
          trackpadAcc = 0;
        }
      }

      if (dir === 0) return;
      const next = Math.max(0, Math.min(maxVal, getVal() + dir));
      if (next !== getVal()) {
        setVal(next);
        colEl.scrollTop = next * CLOCK_ITEM_HEIGHT;
        syncClockVisuals();
      }
    }, { passive: false });
  };

  attachWheelStep(hourCol, 23, () => clockHour, (v) => { clockHour = v; });
  attachWheelStep(minCol, 59, () => clockMinute, (v) => { clockMinute = v; });

  let hTimer = null;
  hourCol.addEventListener('scroll', () => {
    const idx = Math.max(0, Math.min(23, Math.round(hourCol.scrollTop / CLOCK_ITEM_HEIGHT)));
    if (idx !== clockHour) {
      clockHour = idx;
      syncClockVisuals();
    }
    clearTimeout(hTimer);
    hTimer = setTimeout(() => {
      hourCol.scrollTo({ top: clockHour * CLOCK_ITEM_HEIGHT, behavior: 'smooth' });
    }, 90);
  }, { passive: true });

  let mTimer = null;
  minCol.addEventListener('scroll', () => {
    const idx = Math.max(0, Math.min(59, Math.round(minCol.scrollTop / CLOCK_ITEM_HEIGHT)));
    if (idx !== clockMinute) {
      clockMinute = idx;
      syncClockVisuals();
    }
    clearTimeout(mTimer);
    mTimer = setTimeout(() => {
      minCol.scrollTo({ top: clockMinute * CLOCK_ITEM_HEIGHT, behavior: 'smooth' });
    }, 90);
  }, { passive: true });
}

function setClockPosition(h, m, smooth = false) {
  clockHour = Math.max(0, Math.min(23, Number(h) || 0));
  clockMinute = Math.max(0, Math.min(59, Number(m) || 0));
  const hourCol = document.getElementById('calClockHourCol');
  const minCol = document.getElementById('calClockMinCol');
  const behavior = smooth ? 'smooth' : 'instant';
  if (hourCol) hourCol.scrollTo({ top: clockHour * CLOCK_ITEM_HEIGHT, behavior });
  if (minCol) minCol.scrollTo({ top: clockMinute * CLOCK_ITEM_HEIGHT, behavior });
  syncClockVisuals();
}

function syncClockVisuals() {
  const preview = document.getElementById('calClockPreview');
  const tz = getLocalTzShort();
  const formatted = `${String(clockHour).padStart(2, '0')}:${String(clockMinute).padStart(2, '0')}`;
  if (preview) preview.textContent = tz ? `${formatted} ${tz}` : formatted;

  document.querySelectorAll('#calClockHourCol .cal-clock-item').forEach(el => {
    el.classList.toggle('is-selected', Number(el.dataset.val) === clockHour);
  });
  document.querySelectorAll('#calClockMinCol .cal-clock-item').forEach(el => {
    el.classList.toggle('is-selected', Number(el.dataset.val) === clockMinute);
  });
}

function renderColorPicker() {
  const container = document.getElementById('calColorPicker');
  if (!container) return;
  container.innerHTML = CALENDAR_COLORS.map(c => {
    const active = c.id === selectedColorId;
    return `
      <button type="button" data-color="${c.id}"
        class="cal-color-chip flex items-center gap-2 px-2.5 py-2 border text-xs font-mono cursor-pointer transition-colors ${active ? 'border-[#14171c] bg-subtle font-semibold txt-primary' : 'border-def bg-surface txt-secondary hover:border-str'}">
        <span class="w-3 h-3 shrink-0" style="background-color:${c.hex}"></span>
        <span>${c.label}</span>
      </button>
    `;
  }).join('');

  container.querySelectorAll('.cal-color-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedColorId = btn.dataset.color;
      renderColorPicker();
    });
  });
}

// ============================================================================
// MODAL TAMBAH / EDIT EVENT
// ============================================================================
export function openCalendarEventModal(editEvent = null) {
  const modal = document.getElementById('calendarEventModal');
  if (!modal) return;

  const now = new Date();
  document.getElementById('calModalTitle').textContent = editEvent ? 'Edit Event Kalender' : 'Tambah Event Baru';
  document.getElementById('calEventEditId').value = editEvent ? editEvent.id : '';
  document.getElementById('calEventDateInput').value = editEvent ? editEvent.date : selectedDateIso;
  document.getElementById('calEventTitleInput').value = editEvent ? editEvent.title : '';
  document.getElementById('calEventNoteInput').value = editEvent ? (editEvent.note || '') : '';

  selectedColorId = editEvent?.color || 'blue';
  renderColorPicker();

  let targetH = now.getHours();
  let targetM = (now.getMinutes() + 5) % 60;
  if (now.getMinutes() + 5 >= 60) targetH = (targetH + 1) % 24;

  if (editEvent?.time && /^\d{2}:\d{2}$/.test(editEvent.time)) {
    const [eh, em] = editEvent.time.split(':').map(Number);
    targetH = eh;
    targetM = em;
  }

  modal.classList.remove('hidden');
  modal.classList.add('flex');

  requestAnimationFrame(() => {
    setClockPosition(targetH, targetM, false);
  });
  document.getElementById('calEventTitleInput').focus();
}

function closeCalendarEventModal() {
  const modal = document.getElementById('calendarEventModal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

// ============================================================================
// RENDER HALAMAN KALENDER
// ============================================================================
export function renderCalendarView() {
  ensureCalendarState();

  const monthLabel = document.getElementById('calMonthLabel');
  const grid = document.getElementById('calGridDays');
  if (!monthLabel || !grid) return;

  monthLabel.textContent = `${MONTH_NAMES[viewMonth]} ${viewYear}`;

  const firstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0 = Min
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
  const todayIso = getLocalTodayIso();

  // Indeks event per tanggal
  const eventsByDate = {};
  state.calendarEvents.forEach(ev => {
    if (!eventsByDate[ev.date]) eventsByDate[ev.date] = [];
    eventsByDate[ev.date].push(ev);
  });

  const cells = [];

  // Sisa bulan sebelumnya
  for (let i = firstDay - 1; i >= 0; i--) {
    const dayNum = prevMonthDays - i;
    const prevDate = new Date(viewYear, viewMonth - 1, dayNum);
    const iso = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    cells.push({ dayNum, iso, outside: true });
  }

  // Bulan aktif
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ dayNum: d, iso, outside: false });
  }

  // Lengkapi ke kelipatan 7
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const need = 7 - remainder;
    for (let d = 1; d <= need; d++) {
      const nextDate = new Date(viewYear, viewMonth + 1, d);
      const iso = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dayNum: d, iso, outside: true });
    }
  }

  grid.innerHTML = cells.map(cell => {
    const evs = (eventsByDate[cell.iso] || []).slice().sort((a, b) => a.time.localeCompare(b.time));
    const hasNote = Boolean((state.calendarNotes[cell.iso] || '').trim());
    const isToday = cell.iso === todayIso;
    const isSelected = cell.iso === selectedDateIso;

    const markers = evs.slice(0, 3).map(ev => {
      const col = getColorMeta(ev.color);
      return `<div class="cal-cell-pill" style="background:${col.soft}; border-left:2px solid ${col.hex}; color:${col.text};">${escapeHtml(ev.title)}</div>`;
    }).join('');
    const moreBadge = evs.length > 3 ? `<span class="text-[10px] font-mono txt-muted">+${evs.length - 3}</span>` : '';
    const dotsMobile = evs.slice(0, 4).map(ev => `<span class="w-1.5 h-1.5" style="background:${getColorMeta(ev.color).hex}"></span>`).join('');

    return `
      <button type="button" data-iso="${cell.iso}"
        class="cal-day-cell ${cell.outside ? 'is-outside' : ''} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}">
        <div class="flex items-center justify-between w-full">
          <span class="cal-day-num ${isToday ? 'bg-[#0099e6] text-white px-1.5' : ''}">${cell.dayNum}</span>
          ${hasNote ? '<span class="w-1.5 h-1.5 bg-[#14171c]" title="Ada catatan harian"></span>' : ''}
        </div>
        <div class="hidden sm:flex flex-col gap-1 w-full mt-1.5 overflow-hidden">
          ${markers}
          ${moreBadge}
        </div>
        <div class="flex sm:hidden items-center gap-1 mt-1.5">
          ${dotsMobile}
        </div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('.cal-day-cell').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedDateIso = btn.dataset.iso;
      const dt = parseIsoDate(selectedDateIso);
      if (dt.getMonth() !== viewMonth || dt.getFullYear() !== viewYear) {
        viewYear = dt.getFullYear();
        viewMonth = dt.getMonth();
      }
      renderCalendarView();
    });
  });

  renderSelectedDayPanel();
  renderUpcomingEvents();
}

function renderSelectedDayPanel() {
  const titleEl = document.getElementById('calSelectedDateTitle');
  const subEl = document.getElementById('calSelectedDateSub');
  const listEl = document.getElementById('calEventList');
  const countBadge = document.getElementById('calEventCountBadge');
  const noteInput = document.getElementById('calDailyNoteInput');
  const noteStatus = document.getElementById('calDailyNoteStatus');

  if (titleEl) titleEl.textContent = formatFullDateId(selectedDateIso);
  if (subEl) subEl.textContent = selectedDateIso === getLocalTodayIso() ? 'HARI INI' : selectedDateIso;

  const dayEvents = state.calendarEvents
    .filter(ev => ev.date === selectedDateIso)
    .sort((a, b) => a.time.localeCompare(b.time));

  if (countBadge) countBadge.textContent = `${dayEvents.length} EVENT`;

  const tz = getLocalTzShort();
  if (listEl) {
    if (dayEvents.length === 0) {
      listEl.innerHTML = `
        <div class="border border-dashed border-def p-4 text-center text-xs txt-muted font-mono">
          Belum ada event pada tanggal ini.
        </div>
      `;
    } else {
      listEl.innerHTML = dayEvents.map(ev => {
        const col = getColorMeta(ev.color);
        const noteHtml = ev.note && ev.note.trim()
          ? `<p class="text-xs txt-secondary mt-1.5 whitespace-pre-line">${escapeHtml(ev.note)}</p>`
          : '';
        return `
          <div class="border border-def bg-surface p-3" style="border-left: 3px solid ${col.hex};">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-2 text-[11px] font-mono txt-muted">
                  <span class="font-semibold txt-primary">${escapeHtml(ev.time)}${tz ? ' ' + tz : ''}</span>
                  <span>•</span>
                  <span style="color:${col.text}">${col.label}</span>
                </div>
                <div class="text-sm font-semibold txt-primary mt-0.5 break-words">${escapeHtml(ev.title)}</div>
                ${noteHtml}
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <button type="button" data-edit-id="${ev.id}" class="cal-ev-edit px-2 py-1 text-[10px] font-mono border border-def hover:border-str txt-secondary hover:txt-primary cursor-pointer">EDIT</button>
                <button type="button" data-del-id="${ev.id}" class="cal-ev-del px-2 py-1 text-[10px] font-mono border border-def hover:border-rose-500 txt-danger cursor-pointer">HAPUS</button>
              </div>
            </div>
          </div>
        `;
      }).join('');

      listEl.querySelectorAll('.cal-ev-edit').forEach(btn => {
        btn.addEventListener('click', () => {
          const ev = state.calendarEvents.find(e => e.id === btn.dataset.editId);
          if (ev) openCalendarEventModal(ev);
        });
      });

      listEl.querySelectorAll('.cal-ev-del').forEach(btn => {
        btn.addEventListener('click', () => {
          const ev = state.calendarEvents.find(e => e.id === btn.dataset.delId);
          if (!ev) return;
          const doDelete = () => {
            state.calendarEvents = state.calendarEvents.filter(e => e.id !== ev.id);
            triggerAutoSave({ recordLog: false });
            renderCalendarView();
            if (onToastCb) onToastCb('Event dihapus.', 'success');
          };
          if (onConfirmCb) {
            onConfirmCb(`Hapus Event "${ev.title}"?`, `Agenda tanggal ${ev.date} pukul ${ev.time} akan dihapus.`, 'Hapus Event', doDelete);
          } else {
            doDelete();
          }
        });
      });
    }
  }

  if (noteInput) {
    noteInput.value = state.calendarNotes[selectedDateIso] || '';
  }
  if (noteStatus) {
    noteStatus.textContent = (state.calendarNotes[selectedDateIso] || '').trim() ? 'Tersimpan' : 'Kosong';
  }
}

function renderUpcomingEvents() {
  const container = document.getElementById('calUpcomingList');
  if (!container) return;

  const todayIso = getLocalTodayIso();
  const upcoming = state.calendarEvents
    .filter(ev => ev.date >= todayIso)
    .sort((a, b) => (a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)))
    .slice(0, 6);

  if (upcoming.length === 0) {
    container.innerHTML = `<div class="text-xs font-mono txt-muted py-2">Tidak ada agenda mendatang.</div>`;
    return;
  }

  const tz = getLocalTzShort();
  container.innerHTML = upcoming.map(ev => {
    const col = getColorMeta(ev.color);
    return `
      <button type="button" data-jump-date="${ev.date}"
        class="cal-up-item w-full text-left flex items-center justify-between gap-3 px-3 py-2 border border-def hover:border-str bg-surface transition-colors cursor-pointer">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-2 h-2 shrink-0" style="background:${col.hex}"></span>
          <span class="text-xs font-semibold txt-primary truncate">${escapeHtml(ev.title)}</span>
        </div>
        <span class="text-[11px] font-mono txt-muted shrink-0">${formatShortDateUpper(ev.date)} • ${escapeHtml(ev.time)}${tz ? ' ' + tz : ''}</span>
      </button>
    `;
  }).join('');

  container.querySelectorAll('.cal-up-item').forEach(btn => {
    btn.addEventListener('click', () => {
      jumpToCalendarDate(btn.dataset.jumpDate);
    });
  });
}

export function jumpToCalendarDate(iso) {
  selectedDateIso = iso || getLocalTodayIso();
  const dt = parseIsoDate(selectedDateIso);
  viewYear = dt.getFullYear();
  viewMonth = dt.getMonth();
  renderCalendarView();
}

// ============================================================================
// NOTIFIKASI SEGITIGA BIRU 1 LAYAR (AKTIF DI SEMUA HALAMAN)
// ============================================================================
export function showFullscreenCalendarAlert(ev) {
  const overlay = document.getElementById('calendarAlertOverlay');
  if (!overlay || !ev) return;

  activeAlertEvent = ev;
  const tz = getLocalTzShort();

  const dtEl = document.getElementById('calAlertDateTime');
  const titleEl = document.getElementById('calAlertTitle');
  const noteBox = document.getElementById('calAlertNoteBox');
  const noteText = document.getElementById('calAlertNoteText');

  if (dtEl) dtEl.textContent = `${formatShortDateUpper(ev.date)} • ${ev.time}${tz ? ' ' + tz : ''}`;
  if (titleEl) titleEl.textContent = ev.title;

  const userNote = String(ev.note || '').trim();
  if (noteBox && noteText) {
    if (userNote) {
      noteText.textContent = userNote;
      noteBox.classList.remove('hidden');
    } else {
      noteText.textContent = '';
      noteBox.classList.add('hidden');
    }
  }

  overlay.classList.remove('hidden');
  overlay.classList.add('is-open');
}

export function dismissFullscreenCalendarAlert() {
  const overlay = document.getElementById('calendarAlertOverlay');
  if (!overlay) return;
  if (activeAlertEvent) {
    saveDismissedKey(makeAlertKey(activeAlertEvent));
    activeAlertEvent = null;
  }
  overlay.classList.remove('is-open');
  overlay.classList.add('hidden');
}

function checkDueCalendarAlerts() {
  ensureCalendarState();
  const overlay = document.getElementById('calendarAlertOverlay');
  if (!overlay || overlay.classList.contains('is-open')) return;

  const now = new Date();
  const todayIso = getLocalTodayIso();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const dismissed = getDismissedSet();

  const dueEvents = state.calendarEvents
    .filter(ev => {
      if (ev.date !== todayIso || !ev.time) return false;
      const [h, m] = ev.time.split(':').map(Number);
      if (Number.isNaN(h) || Number.isNaN(m)) return false;
      const evMinutes = h * 60 + m;
      return nowMinutes >= evMinutes && !dismissed.has(makeAlertKey(ev));
    })
    .sort((a, b) => a.time.localeCompare(b.time));

  if (dueEvents.length > 0) {
    showFullscreenCalendarAlert(dueEvents[0]);
  }
}

// ============================================================================
// INISIALISASI & EVENT LISTENERS KALENDER
// ============================================================================
export function initCalendarModule({ onNavigateCalendar, onToast, onConfirm } = {}) {
  ensureCalendarState();
  onNavigateCalendarCb = onNavigateCalendar || null;
  onToastCb = onToast || null;
  onConfirmCb = onConfirm || null;

  buildScrollClock();

  document.getElementById('calPrevMonthBtn')?.addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
    renderCalendarView();
  });

  document.getElementById('calNextMonthBtn')?.addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
    renderCalendarView();
  });

  document.getElementById('calTodayBtn')?.addEventListener('click', () => {
    jumpToCalendarDate(getLocalTodayIso());
  });

  document.getElementById('calOpenAddBtn')?.addEventListener('click', () => openCalendarEventModal());
  document.getElementById('closeCalModalBtn')?.addEventListener('click', closeCalendarEventModal);
  document.getElementById('cancelCalModalBtn')?.addEventListener('click', closeCalendarEventModal);

  document.getElementById('calEventForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    ensureCalendarState();

    const editId = document.getElementById('calEventEditId').value;
    const date = document.getElementById('calEventDateInput').value;
    const title = document.getElementById('calEventTitleInput').value.trim();
    const note = document.getElementById('calEventNoteInput').value.trim();
    const time = `${String(clockHour).padStart(2, '0')}:${String(clockMinute).padStart(2, '0')}`;

    if (!date || !title) {
      if (onToastCb) onToastCb('Tanggal dan Judul Event wajib diisi.', 'error');
      return;
    }

    const entry = {
      id: editId || `cal_${Date.now()}`,
      date,
      time,
      title,
      color: selectedColorId,
      note,
      updatedAt: Date.now()
    };

    if (editId) {
      const idx = state.calendarEvents.findIndex(item => item.id === editId);
      if (idx !== -1) state.calendarEvents[idx] = entry;
      if (onToastCb) onToastCb('Event kalender diperbarui.', 'success');
    } else {
      state.calendarEvents.push(entry);
      if (onToastCb) onToastCb(`Event "${title}" disimpan (${time}).`, 'success');
    }

    selectedDateIso = date;
    const dt = parseIsoDate(date);
    viewYear = dt.getFullYear();
    viewMonth = dt.getMonth();

    closeCalendarEventModal();
    triggerAutoSave({ recordLog: false });
    renderCalendarView();
    checkDueCalendarAlerts();
  });

  // Simpan Catatan Harian (otomatis & tombol manual)
  const saveCurrentDailyNote = (showNotif = false) => {
    ensureCalendarState();
    const input = document.getElementById('calDailyNoteInput');
    const status = document.getElementById('calDailyNoteStatus');
    if (!input) return;
    const val = input.value;
    if (val.trim()) {
      state.calendarNotes[selectedDateIso] = val;
    } else {
      delete state.calendarNotes[selectedDateIso];
    }
    triggerAutoSave({ recordLog: false });
    if (status) status.textContent = val.trim() ? 'Tersimpan' : 'Kosong';
    renderCalendarView();
    if (showNotif && onToastCb) onToastCb('Catatan harian disimpan.', 'success');
  };

  document.getElementById('calDailyNoteInput')?.addEventListener('input', () => {
    const status = document.getElementById('calDailyNoteStatus');
    if (status) status.textContent = 'Menyimpan...';
    clearTimeout(noteSaveTimer);
    noteSaveTimer = setTimeout(() => saveCurrentDailyNote(false), 650);
  });

  document.getElementById('calSaveNoteBtn')?.addEventListener('click', () => {
    clearTimeout(noteSaveTimer);
    saveCurrentDailyNote(true);
  });

  // Tombol pada Overlay Notifikasi 1 Layar
  document.getElementById('calAlertDismissBtn')?.addEventListener('click', dismissFullscreenCalendarAlert);
  document.getElementById('calAlertOpenCalBtn')?.addEventListener('click', () => {
    const targetDate = activeAlertEvent?.date || getLocalTodayIso();
    dismissFullscreenCalendarAlert();
    jumpToCalendarDate(targetDate);
    if (onNavigateCalendarCb) onNavigateCalendarCb();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const overlay = document.getElementById('calendarAlertOverlay');
      if (overlay && overlay.classList.contains('is-open')) {
        dismissFullscreenCalendarAlert();
      }
    }
  });

  // Pemantau jam lokal perangkat secara berkala (aktif di semua halaman)
  clearInterval(alertWatcherId);
  checkDueCalendarAlerts();
  alertWatcherId = setInterval(checkDueCalendarAlerts, 3000);
}