import {
  ALL_SUBTESTS, SUBTEST_MAP, DAY_JAN1, DAY_FEB28, DAY_APR1,
  isoToDayOffset, formatDateFromOffset, formatIsoShort, formatNum, getTodayIso, escapeHtml
} from "./config.js";
import {
  state, getActiveSubtestData, getShortChapterName, getGroupsForChapter,
  computeSubtestStats, computeTryoutStats, setTopicChecked, triggerAutoSave
} from "./store.js";

export function renderSidebarCounts() {
  ALL_SUBTESTS.forEach(s => {
    const el = document.getElementById(`sbRatio-${s.id}`);
    if (!el) return;
    const st = computeSubtestStats(s.id);
    el.textContent = `${st.rawDone}/${st.rawTotal}`;
  });
  const toBadge = document.getElementById('sbTryoutCount');
  if (toBadge) toBadge.textContent = String(state.tryouts.length).padStart(2, '0');
}

export function updateCountdownAndKPIs() {
  const todayIso = getTodayIso();
  const todayOffset = isoToDayOffset(todayIso);
  const formattedToday = formatDateFromOffset(todayOffset);

  document.getElementById('todayDateLabel').textContent = formattedToday;
  document.getElementById('todayDateShort').textContent = formattedToday.replace(' 2026', '').replace(' 2027', '');

  const daysBeforeApr1 = Math.max(0, (DAY_APR1 - todayOffset) - 1);
  const daysToFeb28 = Math.max(0, DAY_FEB28 - todayOffset);
  const daysBeforeJan1 = (DAY_JAN1 - todayOffset) - 1;

  document.getElementById('cdAprilDays').textContent = daysBeforeApr1;
  document.getElementById('sbAprilDays').textContent = daysBeforeApr1;
  document.getElementById('mobileAprilBadge').textContent = `H-${daysBeforeApr1}`;

  const febText = daysToFeb28 > 0 ? `${daysToFeb28} hari` : 'Tercapai';
  document.getElementById('cdFebDays').textContent = febText;
  document.getElementById('sbFebDays').textContent = febText;

  const natText = daysBeforeJan1 < 0 ? 'Selesai' : `${daysBeforeJan1} hari`;
  document.getElementById('sbNatDays').textContent = natText;

  // KPI Subtest aktif
  const stats = computeSubtestStats();
  document.getElementById('kpiMasteredCount').textContent = stats.activeDone;
  document.getElementById('kpiTotalCount').textContent = `/ ${stats.activeTotal}`;
  document.getElementById('kpiMasteredPct').textContent = `${formatNum(stats.activePct, 1)}%`;
  document.getElementById('kpiMasteredBar').style.width = `${Math.min(100, stats.activePct)}%`;

  document.getElementById('kpiUnmasteredCount').textContent = stats.activeLeft;
  document.getElementById('kpiEffectiveLeft').textContent = stats.effLeft;
  document.getElementById('tabChecklistRatio').textContent = `${stats.rawDone}/${stats.rawTotal}`;
  document.getElementById('tabMasteryPct').textContent = `${formatNum(stats.activePct, 1)}%`;

  const rateBeforeMar = daysToFeb28 > 0 ? stats.activeLeft / daysToFeb28 : stats.activeLeft;
  const rateBeforeApr = daysBeforeApr1 > 0 ? stats.activeLeft / daysBeforeApr1 : stats.activeLeft;
  document.getElementById('kpiRateMar').textContent = `${formatNum(rateBeforeMar, 2)}/hari`;
  document.getElementById('kpiRateApr').textContent = `${formatNum(rateBeforeApr, 2)}/hari`;

  document.getElementById('activeModeChip').textContent = state.deduplicated ? 'MODE: EFEKTIF' : 'MODE: MENTAH';
  document.getElementById('activeUnitChip').textContent = state.unit === 'percent' ? 'SKALA: %' : 'SKALA: QTY';

  const dedupCount = stats.rawTotal - stats.effTotal;
  document.getElementById('dedupDesc').textContent = `Abaikan ${dedupCount} item duplikat antar bab`;

  // Header Breadcrumb & Mobile Badge
  if (state.activeView === 'tryout') {
    document.getElementById('headerBreadcrumb').textContent = 'SNBT 2027 // TRYOUT TRACKER';
    document.getElementById('pageTitle').textContent = 'Tryout Tracker & Statistik Skor';
    document.getElementById('mobileSubtestBadge').textContent = 'TO';
  } else {
    const sub = SUBTEST_MAP[state.activeSubtest];
    document.getElementById('headerBreadcrumb').textContent = `${sub.category} // ${sub.code} — ${sub.name.toUpperCase()}`;
    const tabTitle = state.activeTab === 'analytics'
      ? `${sub.code}: Analitik & Kurva`
      : state.activeTab === 'checklist'
      ? `${sub.code}: Checklist & Statistik Bab`
      : `${sub.code}: Papan Penguasaan`;
    document.getElementById('pageTitle').textContent = tabTitle;
    document.getElementById('mobileSubtestBadge').textContent = sub.code;
  }

  renderSidebarCounts();
}

export function renderChapterDetailPanel() {
  const stats = computeSubtestStats();
  const ch = stats.byChapter.find(c => c.name === state.selectedChapterName) || stats.byChapter[0];
  const ul = document.getElementById('detailChapterRemainingList');

  if (!ch) {
    document.getElementById('detailChapterTitle').textContent = 'Belum ada bab';
    document.getElementById('detailChapterPct').textContent = '0,0%';
    document.getElementById('detailChapterDone').textContent = '0';
    document.getElementById('detailChapterLeft').textContent = '0';
    document.getElementById('detailChapterTotal').textContent = '0';
    ul.innerHTML = '<li class="txt-muted font-mono text-xs py-2">Tambahkan bab pada tab Checklist atau Login Sync.</li>';
    return;
  }

  document.getElementById('detailChapterTitle').textContent = ch.name;
  document.getElementById('detailChapterPct').textContent = `${formatNum(ch.pct, 1)}%`;
  document.getElementById('detailChapterDone').textContent = ch.done;
  document.getElementById('detailChapterLeft').textContent = ch.left;
  document.getElementById('detailChapterTotal').textContent = ch.total;

  ul.innerHTML = '';
  if (ch.remainingItems.length === 0) {
    ul.innerHTML = '<li class="txt-success font-mono text-xs py-2">Seluruh materi pada bab ini tuntas.</li>';
  } else {
    ch.remainingItems.forEach(item => {
      const li = document.createElement('li');
      li.className = 'flex items-start gap-2 py-1.5 border-b border-def last:border-0';
      li.innerHTML = `<span class="txt-accent font-mono text-[10px] mt-0.5">▸</span><span>${escapeHtml(item.title)}</span>`;
      ul.appendChild(li);
    });
  }
}

export function renderChecklist(actions) {
  const container = document.getElementById('checklistContainer');
  container.innerHTML = '';

  const data = getActiveSubtestData();
  const stats = computeSubtestStats();
  const q = state.checklistSearch.trim().toLowerCase();
  const chFilter = state.checklistChapter;
  const stFilter = state.checklistStatus;

  if (data.chapters.length === 0) {
    const sub = SUBTEST_MAP[state.activeSubtest];
    container.innerHTML = `
      <div class="sharp-card p-10 text-center space-y-3">
        <div class="font-mono text-[10px] tracking-[0.2em] txt-accent uppercase">${escapeHtml(sub.category)} // ${escapeHtml(sub.code)}</div>
        <div class="font-display text-base font-bold txt-primary">Belum Ada Bab pada Subtest ${escapeHtml(sub.name)}</div>
        <p class="text-xs txt-muted max-w-md mx-auto">Mulai dengan menambahkan Bab Inti pertama, atau klik Login Sync di sidebar untuk memuat data cloud Anda.</p>
      </div>
    `;
    return;
  }

  stats.byChapter.forEach((chStat, chIndex) => {
    const chName = chStat.name;
    if (chFilter !== 'all' && chFilter !== chName) return;

    const allChItems = data.topics.filter(t => t.chapter === chName);
    const allGroups = getGroupsForChapter(chName);

    const filteredItems = allChItems.filter(t => {
      const matchText = !q || t.title.toLowerCase().includes(q) || t.group.toLowerCase().includes(q) || chName.toLowerCase().includes(q);
      const matchStatus = stFilter === 'all' || (stFilter === 'checked' ? t.checked : !t.checked);
      return matchText && matchStatus;
    });

    const showEmptyChapter = allChItems.length === 0 && !q && stFilter === 'all';
    if (filteredItems.length === 0 && !showEmptyChapter) return;

    const isExpanded = state.expandedChapters.has(chName);
    const card = document.createElement('div');
    card.className = 'sharp-card overflow-hidden';

    // Header Bab Inti
    const header = document.createElement('div');
    header.className = 'bg-surface border-b border-def';

    const topRow = document.createElement('div');
    topRow.className = 'px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 cursor-pointer select-none hover:bg-slate-50/70 transition-colors';

    const titleArea = document.createElement('div');
    titleArea.className = 'flex items-start gap-3.5 min-w-0';
    titleArea.innerHTML = `
      <span class="mt-1 inline-flex items-center justify-center w-5 h-5 border text-[10px] font-mono transition-transform duration-200 ${isExpanded ? 'rotate-90 bg-[#181a1e] text-white border-[#181a1e]' : 'bg-surface txt-primary border-str'}">▸</span>
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <span class="font-mono text-[10px] tracking-[0.16em] txt-accent font-semibold">BAB ${String(chIndex + 1).padStart(2, '0')}</span>
          <span class="txt-muted text-[10px]">/</span>
          <span class="font-mono text-[10px] txt-muted">${chStat.groupsCount} CAKUPAN</span>
        </div>
        <h3 class="font-display text-base sm:text-lg font-bold txt-primary truncate mt-0.5">${escapeHtml(chName)}</h3>
      </div>
    `;

    const actionsArea = document.createElement('div');
    actionsArea.className = 'flex flex-wrap items-center gap-1.5 shrink-0';
    actionsArea.addEventListener('click', (e) => e.stopPropagation());

    const mkBtn = (label, cls, title, onClick, disabled = false) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = title;
      b.disabled = disabled;
      b.className = cls;
      b.innerHTML = label;
      b.addEventListener('click', onClick);
      return b;
    };

    const btnBase = 'px-2.5 py-1 border border-def bg-surface hover:border-[#181a1e] text-[11px] font-mono txt-secondary cursor-pointer transition-colors disabled:opacity-30';
    actionsArea.append(
      mkBtn('↑', 'px-2 py-1 border border-def bg-surface hover:border-[#181a1e] text-[11px] font-mono txt-secondary cursor-pointer disabled:opacity-30', 'Geser bab ke atas', () => actions.moveChapter(chIndex, -1), chIndex === 0),
      mkBtn('↓', 'px-2 py-1 border border-def bg-surface hover:border-[#181a1e] text-[11px] font-mono txt-secondary cursor-pointer disabled:opacity-30', 'Geser bab ke bawah', () => actions.moveChapter(chIndex, 1), chIndex === data.chapters.length - 1),
      mkBtn('+ Cakupan', 'px-2.5 py-1 border border-def bg-surface hover:border-[#0099e6] hover:text-[#0099e6] text-[11px] font-mono txt-secondary cursor-pointer transition-colors', 'Tambah cakupan', () => actions.openGroupModal({ chapter: chName })),
      mkBtn('Edit', btnBase, 'Edit bab', () => actions.openChapterModal(chName)),
      mkBtn('Hapus', 'px-2.5 py-1 border border-rose-200 bg-rose-50/70 hover:bg-rose-600 hover:text-white text-[11px] font-mono text-rose-700 cursor-pointer transition-colors', 'Hapus bab', () => actions.confirmDeleteChapter(chName, allChItems.length))
    );

    topRow.append(titleArea, actionsArea);
    topRow.addEventListener('click', () => {
      if (state.expandedChapters.has(chName)) state.expandedChapters.delete(chName);
      else state.expandedChapters.add(chName);
      renderChecklist(actions);
    });

    // Strip Statistik Inti Per Bab
    const statStrip = document.createElement('div');
    statStrip.className = 'px-5 py-3 bg-subtle border-t border-def grid grid-cols-2 sm:grid-cols-5 gap-3 items-center';
    const pctDisplay = state.deduplicated
      ? (chStat.effTotal > 0 ? (chStat.effDone / chStat.effTotal) * 100 : 0)
      : (chStat.rawTotal > 0 ? (chStat.rawDone / chStat.rawTotal) * 100 : 0);

    statStrip.innerHTML = `
      <div>
        <div class="text-[9px] font-mono tracking-[0.16em] txt-muted uppercase">DIKUASAI</div>
        <div class="font-mono text-sm font-bold txt-success">${chStat.rawDone} <span class="text-[11px] font-normal txt-muted">/ ${chStat.rawTotal}</span></div>
      </div>
      <div>
        <div class="text-[9px] font-mono tracking-[0.16em] txt-muted uppercase">TERSISA</div>
        <div class="font-mono text-sm font-bold txt-warning">${chStat.rawLeft} <span class="text-[11px] font-normal txt-muted">topik</span></div>
      </div>
      <div>
        <div class="text-[9px] font-mono tracking-[0.16em] txt-muted uppercase">EFEKTIF NON-DUP</div>
        <div class="font-mono text-sm font-semibold txt-primary">${chStat.effDone}/${chStat.effTotal}${chStat.dupCount > 0 ? ` <span class="text-[10px] txt-muted">(-${chStat.dupCount})</span>` : ''}</div>
      </div>
      <div>
        <div class="text-[9px] font-mono tracking-[0.16em] txt-muted uppercase">CAPAIAN</div>
        <div class="font-mono text-sm font-bold txt-accent">${formatNum(pctDisplay, 1)}%</div>
      </div>
      <div class="col-span-2 sm:col-span-1">
        <div class="w-full h-1.5 bg-slate-200 overflow-hidden">
          <div class="h-full bg-accent transition-all duration-500 ease-out" style="width: ${Math.min(100, pctDisplay)}%"></div>
        </div>
      </div>
    `;

    header.append(topRow, statStrip);
    card.appendChild(header);

    // Body Accordion
    const accWrap = document.createElement('div');
    accWrap.className = `collapse-grid ${isExpanded ? 'is-open' : ''}`;
    const accInner = document.createElement('div');
    accInner.className = 'collapse-inner';

    if (isExpanded) {
      const body = document.createElement('div');
      body.className = 'p-4 sm:p-5 space-y-4 bg-surface';

      const groupsToRender = new Map();
      if (!q && stFilter === 'all') allGroups.forEach(g => groupsToRender.set(g, []));
      filteredItems.forEach(item => {
        if (!groupsToRender.has(item.group)) groupsToRender.set(item.group, []);
        groupsToRender.get(item.group).push(item);
      });

      if (groupsToRender.size === 0) {
        const emptyBox = document.createElement('div');
        emptyBox.className = 'p-6 border border-dashed border-str text-center space-y-2';
        emptyBox.innerHTML = `<div class="text-xs font-mono txt-muted">Bab ini belum memiliki cakupan atau sub-topik.</div>`;
        emptyBox.appendChild(mkBtn('+ Tambah Cakupan Pertama', 'btn-sweep px-3 py-1.5 text-[11px] font-mono uppercase cursor-pointer', 'Tambah cakupan', () => actions.openGroupModal({ chapter: chName })));
        body.appendChild(emptyBox);
      }

      groupsToRender.forEach((items, groupName) => {
        const allGroupItems = data.topics.filter(t => t.chapter === chName && t.group === groupName);
        const gDone = allGroupItems.filter(t => t.checked).length;
        const gTotal = allGroupItems.length;
        const gPct = gTotal > 0 ? Math.round((gDone / gTotal) * 100) : 0;
        const allChecked = gDone === gTotal && gTotal > 0;

        const groupBox = document.createElement('div');
        groupBox.className = 'border border-def';

        const gHeader = document.createElement('div');
        gHeader.className = 'px-4 py-2.5 bg-subtle border-b border-def flex flex-wrap items-center justify-between gap-2';

        const gLeft = document.createElement('label');
        gLeft.className = 'flex items-center gap-2.5 cursor-pointer min-w-0';
        const gCb = document.createElement('input');
        gCb.type = 'checkbox';
        gCb.checked = allChecked;
        gCb.indeterminate = gDone > 0 && gDone < gTotal;
        gCb.disabled = gTotal === 0;
        gCb.className = 'sharp-cb';
        gCb.addEventListener('change', (e) => {
          allGroupItems.forEach(it => { setTopicChecked(it, e.target.checked); });
          triggerAutoSave();
          actions.renderAll();
        });
        const gTitle = document.createElement('span');
        gTitle.className = 'text-xs sm:text-sm font-bold txt-primary truncate';
        gTitle.textContent = groupName;
        gLeft.append(gCb, gTitle);

        const gRight = document.createElement('div');
        gRight.className = 'flex items-center gap-1.5';
        const gStat = document.createElement('span');
        gStat.className = 'font-mono text-[11px] font-semibold txt-muted mr-1';
        gStat.textContent = `${gDone}/${gTotal} (${gPct}%)`;

        gRight.append(
          gStat,
          mkBtn('+ Topik', 'px-2 py-0.5 border border-def bg-surface hover:border-[#0099e6] hover:text-[#0099e6] text-[10px] font-mono txt-secondary cursor-pointer', 'Tambah topik', () => actions.openTopicModal({ chapter: chName, group: groupName })),
          mkBtn('Edit', 'px-2 py-0.5 border border-def bg-surface hover:border-[#181a1e] text-[10px] font-mono txt-secondary cursor-pointer', 'Edit cakupan', () => actions.openGroupModal({ chapter: chName, group: groupName, isEdit: true })),
          mkBtn('Hapus', 'px-2 py-0.5 border border-rose-200 bg-surface hover:bg-rose-600 hover:text-white text-[10px] font-mono text-rose-600 cursor-pointer', 'Hapus cakupan', () => actions.confirmDeleteGroup(chName, groupName, gTotal))
        );

        gHeader.append(gLeft, gRight);
        groupBox.appendChild(gHeader);

        const ul = document.createElement('div');
        ul.className = 'divide-y divide-slate-100';

        if (items.length === 0) {
          ul.innerHTML = '<div class="px-4 py-3 text-xs font-mono txt-muted">Belum ada sub-topik di cakupan ini. Klik "+ Topik".</div>';
        } else {
          items.forEach(item => {
            const row = document.createElement('div');
            row.className = `group flex items-center justify-between gap-3 px-4 py-2.5 transition-colors ${item.checked ? 'bg-accent-soft/70 hover:bg-accent-soft' : 'bg-surface hover:bg-slate-50'}`;

            const leftLabel = document.createElement('label');
            leftLabel.className = 'flex items-center gap-3 flex-1 min-w-0 cursor-pointer';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = item.checked;
            cb.className = 'sharp-cb';
            cb.addEventListener('change', (e) => {
              setTopicChecked(item, e.target.checked);
              triggerAutoSave();
              actions.renderAll();
            });

            const span = document.createElement('span');
            span.className = `text-xs sm:text-sm leading-snug ${item.checked ? 'txt-primary font-medium' : 'txt-secondary'}`;
            span.textContent = item.title;
            leftLabel.append(cb, span);

            const rightControls = document.createElement('div');
            rightControls.className = 'flex items-center gap-1.5 shrink-0';
            if (item.checked && item.isBaseline) {
              const baseTag = document.createElement('span');
              baseTag.className = 'text-[9px] font-mono uppercase px-1.5 py-0.5 bg-subtle txt-muted border border-def';
              baseTag.title = 'Penguasaan awal (tidak masuk hitungan laju harian)';
              baseTag.textContent = 'BASE';
              rightControls.appendChild(baseTag);
            } else if (item.checked && item.completedAt) {
              const dateTag = document.createElement('span');
              dateTag.className = 'text-[9px] font-mono px-1.5 py-0.5 bg-sky-50 text-sky-700 border border-sky-200';
              dateTag.title = `Selesai pada ${item.completedAt} (dihitung ke laju otomatis)`;
              dateTag.textContent = formatIsoShort(item.completedAt).replace(' 2026', '').replace(' 2027', '');
              rightControls.appendChild(dateTag);
            }
            if (item.isDuplicate) {
              const dup = document.createElement('span');
              dup.className = 'text-[9px] font-mono uppercase px-1.5 py-0.5 bg-subtle txt-muted border border-def';
              dup.textContent = 'DUP';
              rightControls.appendChild(dup);
            }
            rightControls.append(
              mkBtn('Edit', 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 px-2 py-0.5 border border-def bg-surface hover:border-[#181a1e] text-[10px] font-mono txt-secondary cursor-pointer transition-opacity', 'Edit sub-topik', () => actions.openTopicModal({ topic: item })),
              mkBtn('×', 'opacity-100 lg:opacity-0 lg:group-hover:opacity-100 px-2 py-0.5 border border-rose-200 bg-surface hover:bg-rose-600 hover:text-white text-[10px] font-mono text-rose-600 cursor-pointer transition-opacity', 'Hapus sub-topik', () => actions.confirmDeleteTopic(item))
            );

            row.append(leftLabel, rightControls);
            ul.appendChild(row);
          });
        }

        groupBox.appendChild(ul);
        body.appendChild(groupBox);
      });

      accInner.appendChild(body);
    }

    accWrap.appendChild(accInner);
    card.appendChild(accWrap);
    container.appendChild(card);
  });

  if (container.children.length === 0) {
    container.innerHTML = '<div class="sharp-card p-10 text-center text-xs font-mono txt-muted">Tidak ada materi yang cocok dengan filter pencarian.</div>';
  }
}

export function renderMasteryBoard(onMutate) {
  const data = getActiveSubtestData();
  const q = state.boardSearch.trim().toLowerCase();
  const chFilter = state.boardChapter;

  const filtered = data.topics.filter(t => {
    const matchCh = chFilter === 'all' || t.chapter === chFilter;
    const matchQ = !q || t.title.toLowerCase().includes(q) || t.group.toLowerCase().includes(q) || t.chapter.toLowerCase().includes(q);
    return matchCh && matchQ;
  });

  const mastered = filtered.filter(t => t.checked);
  const unmastered = filtered.filter(t => !t.checked);

  document.getElementById('boardMasteredBadge').textContent = mastered.length;
  document.getElementById('boardUnmasteredBadge').textContent = unmastered.length;

  const mList = document.getElementById('boardMasteredList');
  const uList = document.getElementById('boardUnmasteredList');
  mList.innerHTML = '';
  uList.innerHTML = '';

  if (mastered.length === 0) {
    mList.innerHTML = '<div class="text-xs font-mono txt-muted text-center py-8">Belum ada materi dikuasai.</div>';
  } else {
    mastered.forEach(item => {
      const el = document.createElement('div');
      el.className = 'p-3 border border-def border-l-[3px] border-l-emerald-600 bg-surface hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors';
      el.innerHTML = `
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-medium txt-primary">${escapeHtml(item.title)}</div>
          <div class="text-[10px] font-mono txt-muted mt-0.5">${escapeHtml(getShortChapterName(item.chapter))} // ${escapeHtml(item.group)}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shrink-0 px-2.5 py-1 border border-str bg-surface hover:border-[#181a1e] text-[10px] font-mono uppercase txt-secondary cursor-pointer';
      btn.textContent = 'Revisi';
      btn.addEventListener('click', () => {
        setTopicChecked(item, false);
        triggerAutoSave();
        onMutate();
      });
      el.appendChild(btn);
      mList.appendChild(el);
    });
  }

  if (unmastered.length === 0) {
    uList.innerHTML = '<div class="text-xs font-mono txt-muted text-center py-8">Tidak ada materi tersisa pada filter ini.</div>';
  } else {
    unmastered.forEach(item => {
      const el = document.createElement('div');
      el.className = 'p-3 border border-def border-l-[3px] border-l-amber-500 bg-surface hover:bg-slate-50 flex items-center justify-between gap-3 transition-colors';
      el.innerHTML = `
        <div class="min-w-0">
          <div class="text-xs sm:text-sm font-medium txt-primary">${escapeHtml(item.title)}</div>
          <div class="text-[10px] font-mono txt-muted mt-0.5">${escapeHtml(getShortChapterName(item.chapter))} // ${escapeHtml(item.group)}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shrink-0 px-2.5 py-1 bg-[#181a1e] hover:bg-[#0099e6] text-white text-[10px] font-mono uppercase cursor-pointer transition-colors';
      btn.textContent = 'Kuasai';
      btn.addEventListener('click', () => {
        setTopicChecked(item, true);
        triggerAutoSave();
        onMutate();
      });
      el.appendChild(btn);
      uList.appendChild(el);
    });
  }
}

// ============================================================================
// RENDER HALAMAN TRYOUT TRACKER
// ============================================================================
export function renderTryoutView({ onEditTryout, onDeleteTryout }) {
  const stats = computeTryoutStats();
  const target = Number(state.tryoutTarget || 700);
  document.getElementById('toTargetInput').value = target;

  document.getElementById('toKpiCount').textContent = stats.count;
  document.getElementById('toKpiLatest').textContent = stats.latest ? formatNum(stats.latest.score, 0) : '--';

  const deltaEl = document.getElementById('toKpiDelta');
  if (stats.delta === null) {
    deltaEl.textContent = stats.latest ? formatIsoShort(stats.latest.date) : 'Belum ada data';
    deltaEl.className = 'text-[11px] font-mono txt-muted mt-1.5';
  } else if (stats.delta >= 0) {
    deltaEl.textContent = `+${formatNum(stats.delta, 1)} vs TO sebelumnya`;
    deltaEl.className = 'text-[11px] font-mono txt-success font-semibold mt-1.5';
  } else {
    deltaEl.textContent = `${formatNum(stats.delta, 1)} vs TO sebelumnya`;
    deltaEl.className = 'text-[11px] font-mono txt-danger font-semibold mt-1.5';
  }

  document.getElementById('toKpiAvg').textContent = stats.count > 0 ? formatNum(stats.avg, 1) : '--';
  const diffTarget = stats.count > 0 ? stats.avg - target : null;
  const diffEl = document.getElementById('toKpiTargetDiff');
  if (diffTarget === null) {
    diffEl.textContent = `Target: ${target}`;
    diffEl.className = 'text-[11px] font-mono txt-muted mt-1.5';
  } else {
    diffEl.textContent = `${diffTarget >= 0 ? '+' : ''}${formatNum(diffTarget, 1)} dari target ${target}`;
    diffEl.className = `text-[11px] font-mono font-semibold mt-1.5 ${diffTarget >= 0 ? 'txt-success' : 'txt-warning'}`;
  }

  document.getElementById('toKpiBest').textContent = stats.best ? formatNum(stats.best.score, 0) : '--';
  document.getElementById('toKpiWorst').textContent = stats.worst ? `Terendah: ${formatNum(stats.worst.score, 0)}` : 'Terendah: --';

  // Render tabel riwayat TO
  const q = state.tryoutSearch.trim().toLowerCase();
  const list = stats.sortedDesc.filter(t =>
    !q || (t.name || '').toLowerCase().includes(q) || (t.note || '').toLowerCase().includes(q) || (t.date || '').includes(q)
  );

  const tbody = document.getElementById('tryoutListBody');
  const emptyBox = document.getElementById('tryoutEmptyState');
  tbody.innerHTML = '';

  if (list.length === 0) {
    emptyBox.classList.remove('hidden');
    return;
  }
  emptyBox.classList.add('hidden');

  // Hitung delta masing-masing entri terhadap entri kronologis sebelumnya
  const ascIndexMap = new Map(stats.sortedAsc.map((t, i) => [t.id, i]));

  list.forEach(item => {
    const ascIdx = ascIndexMap.get(item.id);
    const prev = ascIdx > 0 ? stats.sortedAsc[ascIdx - 1] : null;
    const d = prev ? Number(item.score) - Number(prev.score) : null;

    const subChips = ALL_SUBTESTS
      .filter(s => item.subScores && item.subScores[s.id] !== undefined && item.subScores[s.id] !== '')
      .map(s => `<span class="inline-block px-1.5 py-0.5 border border-def bg-subtle font-mono text-[10px] txt-secondary">${s.code}: <strong class="txt-primary">${escapeHtml(item.subScores[s.id])}</strong></span>`)
      .join(' ');

    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-50/80 transition-colors';
    tr.innerHTML = `
      <td class="px-4 py-3 font-mono text-xs txt-secondary whitespace-nowrap">${escapeHtml(formatIsoShort(item.date))}</td>
      <td class="px-4 py-3">
        <div class="text-xs sm:text-sm font-semibold txt-primary">${escapeHtml(item.name)}</div>
        ${item.note ? `<div class="text-[11px] txt-muted mt-0.5">${escapeHtml(item.note)}</div>` : ''}
      </td>
      <td class="px-4 py-3 font-mono text-sm font-bold txt-primary whitespace-nowrap">${formatNum(item.score, 1)}</td>
      <td class="px-4 py-3 font-mono text-xs whitespace-nowrap ${d === null ? 'txt-muted' : d >= 0 ? 'txt-success font-semibold' : 'txt-danger font-semibold'}">
        ${d === null ? '—' : `${d >= 0 ? '+' : ''}${formatNum(d, 1)}`}
      </td>
      <td class="px-4 py-3">
        <div class="flex flex-wrap gap-1">${subChips || '<span class="font-mono text-[10px] txt-muted">-</span>'}</div>
      </td>
      <td class="px-4 py-3 text-right whitespace-nowrap space-x-1.5"></td>
    `;

    const actCell = tr.lastElementChild;
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'px-2 py-1 border border-def bg-surface hover:border-[#181a1e] text-[10px] font-mono txt-secondary cursor-pointer';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => onEditTryout(item));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'px-2 py-1 border border-rose-200 bg-rose-50/70 hover:bg-rose-600 hover:text-white text-[10px] font-mono text-rose-700 cursor-pointer';
    delBtn.textContent = 'Hapus';
    delBtn.addEventListener('click', () => onDeleteTryout(item));

    actCell.append(editBtn, delBtn);
    tbody.appendChild(tr);
  });
}