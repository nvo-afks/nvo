import {
  ALL_SUBTESTS, DAY_START, DAY_OKT19, DAY_NOV22, DAY_DES22, DAY_JAN1, DAY_FEB28, DAY_APR1,
  isoToDayOffset, formatDateFromOffset, formatIsoShort, formatNum, getTodayIso, getThemeColor
} from "./config.js";
import { state, getActiveSubtestData, computeSubtestStats, computeTryoutStats } from "./store.js";

let lineChart = null;
let barChart = null;
let donutChart = null;
let stackedChart = null;
let tryoutLineChart = null;
let tryoutSubtestChart = null;

function computeProjections(startDay, startDone, targetTotal, rate) {
  const remaining = Math.max(0, targetTotal - startDone);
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
    linVal = Math.min(targetTotal, linVal + rate);
    const p = remaining > 0 ? Math.min(1, (sigVal - startDone) / remaining) : 1;
    const effRate = rate * (1 - 0.50 * Math.pow(p, 1.2));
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
      ctx.textAlign = m.day === DAY_APR1 ? 'right' : 'left';
      ctx.fillText(m.label, m.day === DAY_APR1 ? xPos - 5 : xPos + 5, top + 11);
    });
    ctx.restore();
  }
};

export function renderLineChart() {
  const canvas = document.getElementById('progressLineChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const data = getActiveSubtestData();
  const stats = computeSubtestStats();
  const isPct = state.unit === 'percent';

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
  const minX = Math.min(DAY_START, actualSeries[0].x);
  const proj = computeProjections(lastPoint.x, lastPoint.done, stats.activeTotal, state.rate);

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
            label: (item) => `${item.dataset.label}: ${formatNum(item.parsed.y, 1)}${isPct ? '%' : ' topik'}`,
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
          min: minX,
          max: DAY_APR1,
          grid: { color: cGrid },
          border: { color: cBorder },
          ticks: {
            color: cMuted,
            font: { family: 'JetBrains Mono, monospace', size: 10 },
            stepSize: 30,
            callback: (v) => formatDateFromOffset(v).replace(' 2026', '').replace(' 2027', '')
          }
        },
        y: {
          min: 0,
          max: isPct ? 100 : Math.ceil((Math.max(10, stats.activeTotal) + 8) / 10) * 10,
          grid: { color: cGrid },
          border: { color: cBorder },
          ticks: {
            color: cMuted,
            font: { family: 'JetBrains Mono, monospace', size: 10 },
            callback: (v) => isPct ? `${v}%` : v
          }
        }
      }
    }
  });

  // Update output simulator
  document.getElementById('rateValueDisplay').textContent = `${formatNum(state.rate, 2)} /hari`;
  const statusBox = document.getElementById('outStatusBox');
  const statusText = document.getElementById('outStatusText');

  if (stats.activeTotal === 0) {
    document.getElementById('outDateLinear').textContent = '-';
    document.getElementById('outDateSigmoid').textContent = '-';
    statusBox.className = 'p-3 border border-def bg-subtle txt-muted text-[11px] font-mono leading-relaxed';
    statusText.textContent = 'BELUM ADA DATA // Login Sync atau tambahkan bab & materi pada tab Checklist.';
    return;
  }

  document.getElementById('outDateLinear').textContent = proj.linearFinishDay !== null ? formatDateFromOffset(proj.linearFinishDay) : '> Jul 2027';
  document.getElementById('outDateSigmoid').textContent = proj.sigmoidFinishDay !== null ? formatDateFromOffset(proj.sigmoidFinishDay) : '> Jul 2027';

  if (proj.linearFinishDay !== null && proj.linearFinishDay <= DAY_FEB28 && proj.sigmoidFinishDay !== null && proj.sigmoidFinishDay <= DAY_FEB28) {
    statusBox.className = 'p-3 border border-emerald-200 border-l-[3px] border-l-emerald-600 bg-emerald-50/70 text-emerald-900 text-[11px] font-mono leading-relaxed';
    statusText.textContent = 'OPTIMAL // Tuntas 100% sebelum 1 Mar 2027 pada kedua model.';
  } else if (proj.linearFinishDay !== null && proj.linearFinishDay <= DAY_FEB28) {
    statusBox.className = 'p-3 border border-amber-200 border-l-[3px] border-l-amber-500 bg-amber-50/70 text-amber-900 text-[11px] font-mono leading-relaxed';
    statusText.textContent = 'CUKUP // Tuntas 1 Mar (Linier), melambat tipis pada Sigmoid.';
  } else {
    statusBox.className = 'p-3 border border-rose-200 border-l-[3px] border-l-rose-600 bg-rose-50/70 text-rose-900 text-[11px] font-mono leading-relaxed';
    statusText.textContent = 'AKSELERASI // Estimasi melewati batas teori 28 Feb 2027.';
  }
}

export function renderChapterBarChart(onSelectChapter) {
  const canvas = document.getElementById('chapterBarChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const stats = computeSubtestStats();
  const isPct = state.unit === 'percent';

  const cActual = getThemeColor('--chart-actual', '#0099e6');
  const cDark   = getThemeColor('--chart-dark', '#181a1e');
  const cEmpty  = getThemeColor('--chart-empty', '#cbd5e1');
  const cGrid   = getThemeColor('--chart-grid', '#f1f5f9');
  const cBorder = getThemeColor('--border-strong', '#cbd5e1');

  if (barChart) barChart.destroy();
  barChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: stats.byChapter.map(c => c.shortName),
      datasets: isPct
        ? [{
            label: 'Penguasaan (%)',
            data: stats.byChapter.map(c => Number(c.pct.toFixed(1))),
            backgroundColor: stats.byChapter.map(c => c.name === state.selectedChapterName ? cDark : cActual),
            borderRadius: 0,
            barThickness: 18
          }]
        : [
            { label: 'Dikuasai', data: stats.byChapter.map(c => c.done), backgroundColor: cActual, borderRadius: 0, barThickness: 18 },
            { label: 'Belum', data: stats.byChapter.map(c => c.left), backgroundColor: cEmpty, borderRadius: 0, barThickness: 18 }
          ]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 200 },
      onClick: (_, elements) => {
        if (elements.length > 0 && onSelectChapter) {
          onSelectChapter(stats.byChapter[elements[0].index].name);
        }
      },
      plugins: {
        legend: { display: !isPct, position: 'bottom', labels: { boxWidth: 10, font: { family: 'JetBrains Mono, monospace', size: 10 } } },
        tooltip: {
          backgroundColor: cDark,
          cornerRadius: 0,
          callbacks: {
            afterBody: (items) => {
              const ch = stats.byChapter[items[0].dataIndex];
              return ch ? `Detail: ${ch.done}/${ch.total} (${formatNum(ch.pct, 1)}%)` : '';
            }
          }
        }
      },
      scales: {
        x: {
          stacked: !isPct,
          max: isPct ? 100 : undefined,
          grid: { color: cGrid },
          border: { color: cBorder },
          ticks: { font: { family: 'JetBrains Mono, monospace', size: 10 }, callback: (v) => isPct ? `${v}%` : v }
        },
        y: {
          stacked: !isPct,
          grid: { display: false },
          border: { color: cBorder },
          ticks: { font: { family: 'Plus Jakarta Sans, sans-serif', size: 11, weight: '600' }, color: cDark }
        }
      }
    }
  });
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