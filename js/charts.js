import {
  ALL_SUBTESTS, DAY_START, DAY_OKT19, DAY_NOV22, DAY_DES22, DAY_JAN1, DAY_FEB28, DAY_APR1,
  isoToDayOffset, formatDateFromOffset, formatIsoShort, formatNum, getTodayIso, getThemeColor
} from "./config.js";
import {
  state, getActiveSubtestData, computeSubtestStats,
  computeVelocityStats, computeTryoutStats
} from "./store.js";

let lineChart = null;
let barChart = null;
let donutChart = null;
let stackedChart = null;
let tryoutLineChart = null;
let tryoutSubtestChart = null;

function computeProjections(startDay, startDone, targetTotal, rate) {
  const remaining = Math.max(0, targetTotal - startDone);
  const safeRate = Math.max(0, Number(rate) || 0);
  const linearPoints = [];
  const sigmoidPoints = [];
  let linearFinishDay = remaining === 0 ? startDay : null;
  let sigmoidFinishDay = remaining === 0 ? startDay : null;

  let linVal = startDone;
  let sigVal = startDone;

  for (let d = 0; d <= 200; d++) {
    const curDay = startDay + d;
    if (curDay <= DAY_APR1) {
      linearPoints.push({ x: curDay, done: Math.min(targetTotal, linVal), pct: targetTotal > 0 ? Math.min(100, (linVal / targetTotal) * 100) : 0 });
      sigmoidPoints.push({ x: curDay, done: Math.min(targetTotal, sigVal), pct: targetTotal > 0 ? Math.min(100, (sigVal / targetTotal) * 100) : 0 });
    }
    if (targetTotal > 0) {
      if (linearFinishDay === null && linVal >= targetTotal - 0.001) linearFinishDay = curDay;
      if (sigmoidFinishDay === null && sigVal >= targetTotal - 0.001) sigmoidFinishDay = curDay;
    }
    if (safeRate <= 0) continue;

    linVal = Math.min(targetTotal, linVal + safeRate);
    const p = remaining > 0 ? Math.min(1, (sigVal - startDone) / remaining) : 1;
    const effRate = safeRate * (1 - 0.50 * Math.pow(p, 1.2));
    sigVal = Math.min(targetTotal, sigVal + effRate);
  }
  return { linearPoints, sigmoidPoints, linearFinishDay, sigmoidFinishDay };
}

const milestonePlugin = {
  id: 'milestoneLines',
  afterDatasetsDraw(chart) {
    const { ctx, chartArea: { top, bottom }, scales: { x } } = chart;
    const milestones = [
      { day: DAY_JAN1, label: '01 JAN', color: getThemeColor('--text-muted', '#64748b') },
      { day: DAY_FEB28, label: '28 FEB', color: getThemeColor('--accent', '#0099e6') },
      { day: DAY_APR1, label: '01 APR', color: getThemeColor('--danger', '#e11d48') }
    ];
    ctx.save();
    milestones.forEach(m => {
      const xPos = x.getPixelForValue(m.day);
      if (xPos < x.left || xPos > x.right) return;
      ctx.beginPath();
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = m.color;
      ctx.moveTo(xPos, top);
      ctx.lineTo(xPos, bottom);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = m.color;
      const nearRight = (x.right - xPos) < 48;
      ctx.textAlign = nearRight ? 'right' : 'left';
      ctx.fillText(m.label, nearRight ? xPos - 5 : xPos + 5, top + 11);
    });
    ctx.restore();
  }
};

const CHART_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function toLocalIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getChartMonthBounds() {
  const base = new Date(`${getTodayIso()}T00:00:00`);
  const curIdx = base.getFullYear() * 12 + base.getMonth();
  return {
    minOff: (2026 * 12 + 7) - curIdx,  // Agu 2026
    maxOff: (2027 * 12 + 3) - curIdx   // Apr 2027
  };
}

export function renderLineChart() {
  const canvas = document.getElementById('progressLineChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const data = getActiveSubtestData();
  const stats = computeSubtestStats();
  const vel = computeVelocityStats();
  const isPct = state.unit === 'percent';

  const useAuto = state.velocityMode === 'auto' && vel.hasStarted;
  const activeRate = useAuto ? vel.velocity : Math.max(0, Number(state.rate) || 0);

  const cActual  = getThemeColor('--chart-actual', '#0099e6');
  const cLinear  = getThemeColor('--chart-linear', '#059669');
  const cSigmoid = getThemeColor('--chart-sigmoid', '#d97706');
  const cDark    = getThemeColor('--chart-dark', '#181a1e');
  const cGrid    = getThemeColor('--chart-grid', '#f1f5f9');
  const cBorder  = getThemeColor('--border-strong', '#cbd5e1');
  const cMuted   = getThemeColor('--text-muted', '#64748b');

  const pointsMap = new Map();
  const todayOff = isoToDayOffset(getTodayIso());

  // Tampilkan histori awal PK hanya jika PK sudah berisi data (setelah login/sync)
  if (state.activeSubtest === 'PK' && stats.rawTotal > 0) {
    pointsMap.set(DAY_START, { x: DAY_START, done: 0, total: 30, pct: 0.0, note: 'Awal belajar mandiri' });
    pointsMap.set(DAY_OKT19, { x: DAY_OKT19, done: 4, total: 30, pct: 13.3, note: 'Fase fondasi (4/30)' });
    pointsMap.set(DAY_NOV22, { x: DAY_NOV22, done: 24, total: 105, pct: 22.9, note: 'Laju 0,59/hari (24/105)' });
    pointsMap.set(DAY_DES22, { x: DAY_DES22, done: 59, total: 137, pct: 43.1, note: 'Baseline 22 Des 2026 (59/137)' });
  }

  Object.entries(data.dailyLogs || {}).forEach(([iso, log]) => {
    const dayOff = isoToDayOffset(iso);
    const d = state.deduplicated ? (log.doneDedup ?? log.done) : log.done;
    const t = state.deduplicated ? (log.totalDedup ?? log.total) : log.total;
    pointsMap.set(dayOff, {
      x: dayOff,
      done: d,
      total: t,
      pct: t > 0 ? (d / t) * 100 : 0,
      note: `Log harian (${d}/${t})`
    });
  });

  const curOff = state.activeSubtest === 'PK' && stats.rawTotal > 0 ? Math.max(DAY_DES22, todayOff) : todayOff;
  pointsMap.set(curOff, {
    x: curOff,
    done: stats.activeDone,
    total: stats.activeTotal,
    pct: stats.activePct,
    note: `Terkini Live (${stats.activeDone}/${stats.activeTotal})`
  });

  const actualSeries = Array.from(pointsMap.values()).sort((a, b) => a.x - b.x);
  const lastPoint = actualSeries[actualSeries.length - 1];

  // Hitung rentang sumbu X (PENUH vs PER BULAN)
  const isMonthMode = state.chartRange === 'month';
  const { minOff, maxOff } = getChartMonthBounds();
  const rawOffset = Number.isInteger(state.chartMonthOffset) ? state.chartMonthOffset : 0;
  const clampedOffset = Math.min(maxOff, Math.max(minOff, rawOffset));
  state.chartMonthOffset = clampedOffset;

  let xMin = Math.min(DAY_START, actualSeries[0].x);
  let xMax = DAY_APR1;
  let stepSize = 30;
  let monthLabel = '';

  if (isMonthMode) {
    const baseDate = new Date(`${getTodayIso()}T00:00:00`);
    const monthStart = new Date(baseDate.getFullYear(), baseDate.getMonth() + clampedOffset, 1);
    const monthEnd = new Date(baseDate.getFullYear(), baseDate.getMonth() + clampedOffset + 1, 0);
    xMin = isoToDayOffset(toLocalIso(monthStart));
    xMax = isoToDayOffset(toLocalIso(monthEnd));
    stepSize = 5;
    monthLabel = `${CHART_MONTH_NAMES[monthStart.getMonth()]} ${monthStart.getFullYear()}`;
  }

  // Sinkronisasi tampilan tombol rentang & navigasi bulan
  document.querySelectorAll('.range-btn').forEach(b => {
    const active = b.dataset.range === (isMonthMode ? 'month' : 'all');
    b.className = active
      ? 'range-btn px-2.5 py-1 text-[11px] font-mono font-semibold bg-[#181a1e] text-white cursor-pointer'
      : 'range-btn px-2.5 py-1 text-[11px] font-mono font-semibold txt-muted hover:text-[#14171c] cursor-pointer';
  });
  const monthNavEl = document.getElementById('chartMonthNav');
  if (monthNavEl) {
    monthNavEl.classList.toggle('hidden', !isMonthMode);
    monthNavEl.classList.toggle('flex', isMonthMode);
  }
  const monthLabelEl = document.getElementById('chartMonthLabel');
  if (monthLabelEl && monthLabel) monthLabelEl.textContent = monthLabel;
  const prevMonthBtn = document.getElementById('chartPrevMonthBtn');
  if (prevMonthBtn) prevMonthBtn.disabled = clampedOffset <= minOff;
  const nextMonthBtn = document.getElementById('chartNextMonthBtn');
  if (nextMonthBtn) nextMonthBtn.disabled = clampedOffset >= maxOff;

  const yMax = isPct ? 100 : Math.ceil((Math.max(10, stats.activeTotal) + 8) / 10) * 10;
  const proj = computeProjections(lastPoint.x, lastPoint.done, stats.activeTotal, activeRate);

  const datasets = [
    {
      label: 'Progres Aktual',
      data: actualSeries.map(p => ({ x: p.x, y: isPct ? Number(p.pct.toFixed(1)) : p.done, meta: p })),
      borderColor: cActual,
      backgroundColor: cDark,
      borderWidth: 2.2,
      pointRadius: 4.5,
      pointBorderColor: cActual,
      pointBorderWidth: 2,
      pointHoverRadius: 6.5,
      tension: 0.1
    }
  ];

  if (stats.activeTotal > 0) {
    // Garis patokan lurus menuju tenggat batas teori agar selisih jadwal langsung terlihat
    if (stats.activeLeft > 0 && lastPoint.x < vel.targetDeadlineDay) {
      datasets.push({
        label: `Target ${vel.targetDeadlineLabel}`,
        data: [
          { x: lastPoint.x, y: isPct ? Number(lastPoint.pct.toFixed(1)) : lastPoint.done },
          { x: vel.targetDeadlineDay, y: isPct ? 100 : stats.activeTotal }
        ],
        borderColor: cMuted,
        backgroundColor: cMuted,
        borderWidth: 1.2,
        borderDash: [2, 4],
        pointRadius: 0,
        pointHoverRadius: 3,
        tension: 0
      });
    }

    if (state.model === 'linear' || state.model === 'both') {
      datasets.push({
        label: 'Proyeksi Linier',
        data: proj.linearPoints.map(p => ({ x: p.x, y: isPct ? Number(p.pct.toFixed(1)) : Number(p.done.toFixed(1)) })),
        borderColor: cLinear,
        backgroundColor: cLinear,
        borderWidth: 1.8,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0
      });
    }
    if (state.model === 'sigmoid' || state.model === 'both') {
      datasets.push({
        label: 'Proyeksi Sigmoid',
        data: proj.sigmoidPoints.map(p => ({ x: p.x, y: isPct ? Number(p.pct.toFixed(1)) : Number(p.done.toFixed(1)) })),
        borderColor: cSigmoid,
        backgroundColor: cSigmoid,
        borderWidth: 1.8,
        borderDash: [2, 3],
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0.2
      });
    }
  }

  // Perbarui data & batas sumbu X langsung di tempat tanpa destroy() untuk mencegah lonjakan CPU
  if (lineChart && lineChart.canvas === canvas) {
    lineChart.data.datasets = datasets;
    lineChart.options.scales.x.min = xMin;
    lineChart.options.scales.x.max = xMax;
    lineChart.options.scales.x.ticks.stepSize = stepSize;
    lineChart.options.scales.y.max = yMax;
    lineChart.update('none');
  } else {
    if (lineChart) lineChart.destroy();
    lineChart = new Chart(ctx, {
      type: 'line',
      data: { datasets },
      plugins: [milestonePlugin],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 240 },
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: cDark,
            cornerRadius: 0,
            borderColor: cActual,
            borderWidth: 1,
            titleFont: { family: 'JetBrains Mono, monospace', size: 11 },
            bodyFont: { family: 'Plus Jakarta Sans, sans-serif', size: 12 },
            padding: 10,
            callbacks: {
              title: (items) => items.length ? formatDateFromOffset(items[0].parsed.x) : '',
              label: (item) => {
                const pctMode = state.unit === 'percent';
                return `${item.dataset.label}: ${formatNum(item.parsed.y, 1)}${pctMode ? '%' : ' topik'}`;
              },
              afterBody: (items) => {
                const act = items.find(i => i.datasetIndex === 0 && i.raw?.meta);
                return act ? `Catatan: ${act.raw.meta.note}` : '';
              }
            }
          }
        },
        scales: {
          x: {
            type: 'linear',
            min: xMin,
            max: xMax,
            grid: { color: cGrid },
            border: { color: cBorder },
            ticks: {
              color: cMuted,
              font: { family: 'JetBrains Mono, monospace', size: 10 },
              stepSize,
              autoSkipPadding: 18,
              callback: (v, index, ticks) => {
                const lastVal = ticks[ticks.length - 1]?.value;
                const minGap = state.chartRange === 'month' ? 3 : 15;
                if (index < ticks.length - 1 && lastVal !== undefined && (lastVal - v) < minGap) {
                  return '';
                }
                return formatDateFromOffset(v).replace(' 2026', '').replace(' 2027', '');
              }
            }
          },
          y: {
            min: 0,
            max: yMax,
            grid: { color: cGrid },
            border: { color: cBorder },
            ticks: {
              color: cMuted,
              font: { family: 'JetBrains Mono, monospace', size: 10 },
              callback: (v) => (state.unit === 'percent' ? `${v}%` : v)
            }
          }
        }
      }
    });
  }

  // Update angka laju & kontrol mode otomatis/simulasi
  const rateDisplay = document.getElementById('rateValueDisplay');
  if (rateDisplay) rateDisplay.textContent = `${formatNum(activeRate, 2)} /hari`;

  const rateSlider = document.getElementById('rateSlider');
  if (rateSlider && useAuto) {
    const min = parseFloat(rateSlider.min || '0.2');
    const max = parseFloat(rateSlider.max || '3.0');
    rateSlider.value = Math.min(max, Math.max(min, activeRate)).toFixed(2);
  }

  const autoBtn = document.getElementById('velocityAutoBtn');
  const manualBtn = document.getElementById('velocityManualBtn');
  if (autoBtn && manualBtn) {
    autoBtn.className = state.velocityMode === 'auto'
      ? 'flex-1 py-1.5 text-[10px] font-mono font-semibold bg-[#181a1e] text-white cursor-pointer'
      : 'flex-1 py-1.5 text-[10px] font-mono font-semibold txt-muted hover:text-[#14171c] cursor-pointer';
    manualBtn.className = state.velocityMode === 'manual'
      ? 'flex-1 py-1.5 text-[10px] font-mono font-semibold bg-[#181a1e] text-white cursor-pointer'
      : 'flex-1 py-1.5 text-[10px] font-mono font-semibold txt-muted hover:text-[#14171c] cursor-pointer';
  }

  const manualControls = document.getElementById('manualRateControls');
  if (manualControls) {
    manualControls.classList.toggle('hidden', state.velocityMode !== 'manual');
  }

  const badgeEl = document.getElementById('rateModeBadge');
  if (badgeEl) {
    if (stats.activeTotal === 0 || !vel.hasStarted) {
      badgeEl.textContent = state.velocityMode === 'auto' ? 'MENUNGGU LOG' : 'SIMULASI MANUAL';
      badgeEl.className = 'px-1.5 py-0.5 text-[9px] font-mono font-semibold bg-subtle border border-def txt-muted';
    } else if (state.velocityMode === 'manual') {
      badgeEl.textContent = 'SIMULASI MANUAL';
      badgeEl.className = 'px-1.5 py-0.5 text-[9px] font-mono font-semibold bg-slate-100 border border-slate-300 text-slate-700';
    } else if (vel.isCalibrating) {
      badgeEl.textContent = `KALIBRASI ${vel.calibrationDay}/${vel.calibrationWindow}`;
      badgeEl.className = 'px-1.5 py-0.5 text-[9px] font-mono font-semibold bg-amber-50 border border-amber-300 text-amber-800';
    } else {
      badgeEl.textContent = 'ROLLING 7 HARI';
      badgeEl.className = 'px-1.5 py-0.5 text-[9px] font-mono font-semibold bg-sky-50 border border-sky-300 text-sky-800';
    }
  }

  const metaEl = document.getElementById('velocityMetaText');
  if (metaEl) {
    if (!vel.hasStarted) {
      metaEl.textContent = 'Centang 1 materi baru (di luar Mode Baseline) untuk mulai merekam laju otomatis.';
    } else if (state.velocityMode === 'manual') {
      metaEl.textContent = `Simulasi aktif. Laju aktual Anda: ${formatNum(vel.velocity, 2)}/hari (${vel.completedInWindow} materi dalam ${vel.isCalibrating ? `${vel.calibrationDay}h kalibrasi` : '7h terakhir'}).`;
    } else if (vel.isCalibrating) {
      metaEl.textContent = `Hari ${vel.calibrationDay}/${vel.calibrationWindow}: ${vel.completedInWindow} materi baru + acuan ${formatNum(vel.priorRate, 1)}/hari (bobot ${vel.priorWeight}/7).`;
    } else {
      metaEl.textContent = `Murni 7 hari kalender terakhir: ${vel.completedInWindow} materi selesai (${formatNum(vel.velocityPerWeek, 1)}/minggu).`;
    }
  }

  const reqRateEl = document.getElementById('outRequiredRate');
  if (reqRateEl) reqRateEl.textContent = stats.activeTotal > 0 ? `${formatNum(vel.requiredRate, 2)} /hari` : '-';
  const reqWeekEl = document.getElementById('outRequiredWeek');
  if (reqWeekEl) reqWeekEl.textContent = stats.activeTotal > 0 ? `~${formatNum(vel.requiredPerWeek, 1)} /mgg` : '-';
  const reqLabelEl = document.getElementById('outRequiredLabel');
  if (reqLabelEl) reqLabelEl.textContent = `LAJU WAJIB (${vel.targetDeadlineLabel.toUpperCase()})`;

  const breakdownEl = document.getElementById('velocityBreakdownRow');
  if (breakdownEl) {
    const breakdownSig = `${vel.hasStarted ? vel.startIso : 'none'}|${vel.dailyBuckets.map(b => `${b.iso}:${b.count}`).join(',')}`;
    if (breakdownEl.dataset.sig !== breakdownSig) {
      breakdownEl.dataset.sig = breakdownSig;
      const maxCount = Math.max(1, ...vel.dailyBuckets.map(b => b.count));
      breakdownEl.innerHTML = vel.dailyBuckets.map((b, idx) => {
        const hPct = b.count > 0 ? Math.max(22, Math.round((b.count / maxCount) * 100)) : 8;
        const isToday = idx === vel.dailyBuckets.length - 1;
        const isBeforeStart = vel.hasStarted && b.iso < vel.startIso;
        const barColor = isBeforeStart
          ? 'bg-slate-200/70'
          : b.count > 0 ? (isToday ? 'bg-[#0099e6]' : 'bg-[#181a1e]') : 'bg-slate-200';
        const title = isBeforeStart
          ? `${formatIsoShort(b.iso)}: sebelum mulai kalibrasi`
          : `${formatIsoShort(b.iso)}: ${b.count} materi`;
        return `
          <div class="flex flex-col items-center gap-1 flex-1" title="${title}">
            <div class="w-full h-7 flex items-end bg-subtle/50">
              <div class="w-full ${barColor}" style="height:${hPct}%"></div>
            </div>
            <span class="text-[9px] font-mono ${isToday ? 'txt-accent font-bold' : 'txt-muted'}">${isBeforeStart ? '·' : b.count}</span>
          </div>
        `;
      }).join('');
    }
  }

  const outLinear = document.getElementById('outDateLinear');
  const outSigmoid = document.getElementById('outDateSigmoid');
  const statusBox = document.getElementById('outStatusBox');
  const statusText = document.getElementById('outStatusText');
  if (!statusBox || !statusText || !outLinear || !outSigmoid) return;

  if (stats.activeTotal === 0) {
    outLinear.textContent = '-';
    outSigmoid.textContent = '-';
    statusBox.className = 'p-3 border border-def bg-subtle txt-muted text-[11px] font-mono leading-relaxed';
    statusText.textContent = 'BELUM ADA DATA // Login Sync atau tambahkan bab & materi pada tab Checklist.';
    return;
  }

  if (stats.activeLeft === 0) {
    outLinear.textContent = 'TUNTAS';
    outSigmoid.textContent = 'TUNTAS';
    statusBox.className = 'p-3 border border-emerald-200 border-l-[3px] border-l-emerald-600 bg-emerald-50/70 text-emerald-900 text-[11px] font-mono leading-relaxed';
    statusText.textContent = 'TUNTAS // Seluruh materi pada subtest ini telah dikuasai.';
    return;
  }

  outLinear.textContent = activeRate <= 0
    ? 'Tertahan'
    : (proj.linearFinishDay !== null ? formatDateFromOffset(proj.linearFinishDay) : '> Jul 2027');
  outSigmoid.textContent = activeRate <= 0
    ? 'Tertahan'
    : (proj.sigmoidFinishDay !== null ? formatDateFromOffset(proj.sigmoidFinishDay) : '> Jul 2027');

  const shortGap = Math.max(0, vel.requiredRate - activeRate);
  const shortGapWeek = shortGap * 7;

  if (proj.linearFinishDay !== null && proj.linearFinishDay <= vel.targetDeadlineDay && proj.sigmoidFinishDay !== null && proj.sigmoidFinishDay <= vel.targetDeadlineDay) {
    statusBox.className = 'p-3 border border-emerald-200 border-l-[3px] border-l-emerald-600 bg-emerald-50/70 text-emerald-900 text-[11px] font-mono leading-relaxed';
    statusText.textContent = `SURPLUS // Tuntas sebelum ${vel.targetDeadlineLabel} pada kedua model (${formatNum(activeRate, 2)} vs wajib ${formatNum(vel.requiredRate, 2)}/hari).`;
  } else if (proj.linearFinishDay !== null && proj.linearFinishDay <= vel.targetDeadlineDay) {
    statusBox.className = 'p-3 border border-amber-200 border-l-[3px] border-l-amber-500 bg-amber-50/70 text-amber-900 text-[11px] font-mono leading-relaxed';
    statusText.textContent = `CUKUP // Laju ${formatNum(activeRate, 2)}/hari tuntas tepat waktu (Linier), melambat tipis pada Sigmoid.`;
  } else {
    statusBox.className = 'p-3 border border-rose-200 border-l-[3px] border-l-rose-600 bg-rose-50/70 text-rose-900 text-[11px] font-mono leading-relaxed';
    statusText.textContent = `DEFISIT // Kurang ${formatNum(shortGap, 2)}/hari (~${formatNum(shortGapWeek, 1)} materi/mgg) dari target ${vel.targetDeadlineLabel} (wajib ${formatNum(vel.requiredRate, 2)}/hari).`;
  }
}

let savedOnSelectChapter = null;
let latestBarChapters = [];

export function renderChapterBarChart(onSelectChapter) {
  const canvas = document.getElementById('chapterBarChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const stats = computeSubtestStats();
  const isPct = state.unit === 'percent';

  if (typeof onSelectChapter === 'function') {
    savedOnSelectChapter = onSelectChapter;
  }
  latestBarChapters = stats.byChapter;

  const cActual = getThemeColor('--chart-actual', '#0099e6');
  const cDark   = getThemeColor('--chart-dark', '#181a1e');
  const cEmpty  = getThemeColor('--chart-empty', '#cbd5e1');
  const cGrid   = getThemeColor('--chart-grid', '#f1f5f9');
  const cBorder = getThemeColor('--border-strong', '#cbd5e1');

  const labels = stats.byChapter.map(c => c.shortName);

  // Warna batang "Sudah Dikuasai": hitam untuk bab terpilih, biru untuk bab lainnya
  // (Jika ingin semua hitam & bab terpilih biru, tukar posisi cDark dan cActual di baris bawah)
  const masteredColors = stats.byChapter.map(c =>
    c.name === state.selectedChapterName ? cDark : cActual
  );

  const doneData = stats.byChapter.map(c =>
    isPct ? Number(c.pct.toFixed(1)) : c.done
  );
  const leftData = stats.byChapter.map((c, idx) =>
    isPct ? (c.total > 0 ? Number((100 - doneData[idx]).toFixed(1)) : 0) : c.left
  );

  const datasets = [
    {
      label: 'Sudah Dikuasai',
      data: doneData,
      backgroundColor: masteredColors,
      borderRadius: 0,
      barThickness: 18
    },
    {
      label: 'Belum Dikuasai',
      data: leftData,
      backgroundColor: cEmpty,
      borderRadius: 0,
      barThickness: 18
    }
  ];

  // Perbarui data & warna langsung tanpa destroy() jika mode (% / QTY) tidak berubah
  if (barChart && barChart.canvas === canvas && barChart.$isPct === isPct) {
    barChart.data.labels = labels;
    barChart.data.datasets = datasets;
    barChart.update('none');
    return;
  }

  if (barChart) barChart.destroy();
  barChart = new Chart(ctx, {
    type: 'bar',
    data: { labels, datasets },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 200 },
      onHover: (e, elements) => {
        if (e?.native?.target) {
          e.native.target.style.cursor = elements.length > 0 ? 'pointer' : 'default';
        }
      },
      onClick: (_, elements) => {
        if (elements.length > 0 && savedOnSelectChapter) {
          const ch = latestBarChapters[elements[0].index];
          if (ch) savedOnSelectChapter(ch.name);
        }
      },
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: {
            boxWidth: 10,
            boxHeight: 10,
            font: { family: 'JetBrains Mono, monospace', size: 11 },
            generateLabels: (chart) => {
              const items = Chart.defaults.plugins.legend.labels.generateLabels(chart);
              items.forEach((item) => {
                item.fillStyle = item.datasetIndex === 0 ? cActual : cEmpty;
                item.strokeStyle = item.fillStyle;
              });
              return items;
            }
          }
        },
        tooltip: {
          backgroundColor: cDark,
          cornerRadius: 0,
          callbacks: {
            label: (context) => {
              const val = context.parsed.x;
              return isPct
                ? ` ${context.dataset.label}: ${formatNum(val, 1)}%`
                : ` ${context.dataset.label}: ${val} materi`;
            },
            afterBody: (items) => {
              const ch = latestBarChapters[items[0].dataIndex];
              return ch ? `Detail: ${ch.done}/${ch.total} (${formatNum(ch.pct, 1)}%)` : '';
            }
          }
        }
      },
      scales: {
        x: {
          stacked: true,
          max: isPct ? 100 : undefined,
          grid: { color: cGrid },
          border: { color: cBorder },
          ticks: {
            font: { family: 'JetBrains Mono, monospace', size: 10 },
            callback: (v) => isPct ? `${v}%` : v
          }
        },
        y: {
          stacked: true,
          grid: { display: false },
          border: { color: cBorder },
          ticks: {
            font: { family: 'Plus Jakarta Sans, sans-serif', size: 11, weight: '600' },
            color: cDark
          }
        }
      }
    }
  });
  barChart.$isPct = isPct;
}

export function renderMasteryCharts() {
  const stats = computeSubtestStats();
  const cActual = getThemeColor('--chart-actual', '#0099e6');
  const cDark   = getThemeColor('--chart-dark', '#181a1e');
  const cEmpty  = getThemeColor('--chart-empty', '#cbd5e1');
  const cGrid   = getThemeColor('--chart-grid', '#f1f5f9');
  const cBorder = getThemeColor('--border-strong', '#cbd5e1');

  const dCanvas = document.getElementById('masteryDonutChart');
  if (dCanvas) {
    if (donutChart) donutChart.destroy();
    const hasData = stats.activeTotal > 0;
    donutChart = new Chart(dCanvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: hasData ? ['Sudah Dikuasai', 'Belum Dikuasai'] : ['Kosong'],
        datasets: [{
          data: hasData ? [stats.activeDone, stats.activeLeft] : [1],
          backgroundColor: hasData ? [cActual, cEmpty] : [cGrid],
          borderWidth: 2,
          borderColor: '#ffffff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '72%',
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, font: { family: 'JetBrains Mono, monospace', size: 11 } } },
          tooltip: { enabled: hasData, backgroundColor: cDark, cornerRadius: 0 }
        }
      }
    });
  }

  const sCanvas = document.getElementById('masteryStackedChart');
  if (sCanvas) {
    if (stackedChart) stackedChart.destroy();
    stackedChart = new Chart(sCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: stats.byChapter.map(c => c.shortName),
        datasets: [
          { label: 'Sudah Dikuasai', data: stats.byChapter.map(c => c.done), backgroundColor: cDark, borderRadius: 0, barThickness: 16 },
          { label: 'Belum Dikuasai', data: stats.byChapter.map(c => c.left), backgroundColor: cEmpty, borderRadius: 0, barThickness: 16 }
        ]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 10, font: { family: 'JetBrains Mono, monospace', size: 11 } } },
          tooltip: { backgroundColor: cDark, cornerRadius: 0 }
        },
        scales: {
          x: { stacked: true, grid: { color: cGrid }, border: { color: cBorder } },
          y: { stacked: true, grid: { display: false }, border: { color: cBorder }, ticks: { font: { size: 11, weight: '600' }, color: cDark } }
        }
      }
    });
  }
}

// ============================================================================
// GRAFIK KHUSUS TRYOUT TRACKER
// ============================================================================
export function renderTryoutCharts() {
  const stats = computeTryoutStats();
  const cActual = getThemeColor('--chart-actual', '#0099e6');
  const cTarget = getThemeColor('--chart-linear', '#059669');
  const cDark   = getThemeColor('--chart-dark', '#181a1e');
  const cGrid   = getThemeColor('--chart-grid', '#f1f5f9');
  const cBorder = getThemeColor('--border-strong', '#cbd5e1');
  const cMuted  = getThemeColor('--text-muted', '#64748b');

  // 1. Line Chart Tren Skor TO
  const lCanvas = document.getElementById('tryoutLineChart');
  if (lCanvas) {
    if (tryoutLineChart) tryoutLineChart.destroy();
    const labels = stats.sortedAsc.map(t => formatIsoShort(t.date));
    const values = stats.sortedAsc.map(t => Number(t.score));
    const targetLine = stats.sortedAsc.map(() => Number(state.tryoutTarget || 700));

    tryoutLineChart = new Chart(lCanvas.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Skor Tryout',
            data: values,
            borderColor: cActual,
            backgroundColor: cDark,
            borderWidth: 2.4,
            pointRadius: 5,
            pointBorderColor: cActual,
            pointBorderWidth: 2,
            pointHoverRadius: 7,
            tension: 0.15
          },
          {
            label: `Target (${state.tryoutTarget})`,
            data: targetLine,
            borderColor: cTarget,
            borderWidth: 1.5,
            borderDash: [5, 4],
            pointRadius: 0,
            tension: 0
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 240 },
        plugins: {
          legend: { display: true, position: 'bottom', labels: { boxWidth: 10, font: { family: 'JetBrains Mono, monospace', size: 10 } } },
          tooltip: {
            backgroundColor: cDark,
            cornerRadius: 0,
            borderColor: cActual,
            borderWidth: 1,
            callbacks: {
              title: (items) => {
                const entry = stats.sortedAsc[items[0].dataIndex];
                return entry ? `${entry.name} (${formatIsoShort(entry.date)})` : '';
              },
              afterBody: (items) => {
                const entry = stats.sortedAsc[items[0].dataIndex];
                return entry?.note ? `Catatan: ${entry.note}` : '';
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: cGrid },
            border: { color: cBorder },
            ticks: { color: cMuted, font: { family: 'JetBrains Mono, monospace', size: 10 } }
          },
          y: {
            suggestedMin: 300,
            suggestedMax: Math.max(800, Number(state.tryoutTarget || 700) + 50),
            grid: { color: cGrid },
            border: { color: cBorder },
            ticks: { color: cMuted, font: { family: 'JetBrains Mono, monospace', size: 10 } }
          }
        }
      }
    });
  }

  // 2. Bar Chart Rata-rata per Subtest
  const sCanvas = document.getElementById('tryoutSubtestChart');
  if (sCanvas) {
    if (tryoutSubtestChart) tryoutSubtestChart.destroy();
    const subLabels = ALL_SUBTESTS.map(s => s.code);
    const subValues = ALL_SUBTESTS.map(s => stats.subtestAverages[s.id] !== null ? Number(stats.subtestAverages[s.id].toFixed(1)) : 0);

    tryoutSubtestChart = new Chart(sCanvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: subLabels,
        datasets: [{
          label: 'Rata-rata Nilai Subtest',
          data: subValues,
          backgroundColor: subValues.map(v => v >= Number(state.tryoutTarget || 700) ? cTarget : cActual),
          borderRadius: 0,
          barThickness: 22
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 220 },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: cDark,
            cornerRadius: 0,
            callbacks: {
              label: (item) => item.parsed.y > 0 ? `Rata-rata: ${formatNum(item.parsed.y, 1)}` : 'Belum ada input rincian subtest'
            }
          }
        },
        scales: {
          x: { grid: { display: false }, border: { color: cBorder }, ticks: { color: cDark, font: { family: 'JetBrains Mono, monospace', size: 11, weight: '600' } } },
          y: { min: 0, suggestedMax: 1000, grid: { color: cGrid }, border: { color: cBorder }, ticks: { color: cMuted, font: { family: 'JetBrains Mono, monospace', size: 10 } } }
        }
      }
    });
  }
}