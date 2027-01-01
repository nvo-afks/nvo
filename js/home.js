const NEWS_FEED_URL = './data/news.json';
const DEFAULT_HERO_IMG = './assets/loading/Load.jpg';
const MAX_HOME_NEWS = 5;
const HERO_TRI_SIZE = 180; // Perkecil angka (mis. 140) jika ingin segitiga background lebih kecil lagi

// - PTN_BG_IMAGE_2: tampil dengan transisi crossfade halus saat scroll masuk ke bagian TOP 10 PTN
const PTN_BG_IMAGE_1 = '';
const PTN_BG_IMAGE_2 = './assets/bg/Load2.jpg';
const PTN_BG_IMAGE_2_MOBILE = './assets/bg/Load2-mobile.jpg';

const TOP_10_PTN = [
  { rank: '01', code: 'UI',    name: 'Universitas Indonesia',               city: 'Depok',      landmark: 'Rektorat UI',        side: 'left',  shape: 'up', stagger: false, photo: './assets/ptn/ui.jpg',    scale: 1.12, x: '0%',  y: '-5%',  url: 'https://www.ui.ac.id' },
  { rank: '02', code: 'UGM',   name: 'Universitas Gadjah Mada',             city: 'Yogyakarta', landmark: 'Balairung UGM',      side: 'right', shape: 'up', stagger: true,  photo: './assets/ptn/ugm.jpg',   scale: 1.08, x: '0%',  y: '-3%',  url: 'https://ugm.ac.id' },
  { rank: '03', code: 'ITB',   name: 'Institut Teknologi Bandung',          city: 'Bandung',    landmark: 'Gerbang ITB',        side: 'left',  shape: 'up', stagger: true,  photo: './assets/ptn/itb.jpg',   scale: 1.12, x: '0%',  y: '-4%',  url: 'https://www.itb.ac.id' },
  { rank: '04', code: 'UNAIR', name: 'Universitas Airlangga',               city: 'Surabaya',   landmark: 'Kampus C UNAIR',     side: 'right', shape: 'up', stagger: false, photo: './assets/ptn/unair.jpg', scale: 1.48, x: '0%',  y: '-18%', url: 'https://unair.ac.id' },
  { rank: '05', code: 'IPB',   name: 'IPB University',                      city: 'Bogor',      landmark: 'Rektorat IPB',       side: 'left',  shape: 'up', stagger: false, photo: './assets/ptn/ipb.jpg',   scale: 1.08, x: '0%',  y: '-3%',  url: 'https://www.ipb.ac.id' },
  { rank: '06', code: 'ITS',   name: 'Institut Teknologi Sepuluh Nopember', city: 'Surabaya',   landmark: 'Perpustakaan ITS',   side: 'right', shape: 'up', stagger: true,  photo: './assets/ptn/its.jpg',   scale: 1.10, x: '0%',  y: '-4%',  url: 'https://www.its.ac.id' },
  { rank: '07', code: 'UNPAD', name: 'Universitas Padjadjaran',             city: 'Bandung',    landmark: 'Rektorat UNPAD',     side: 'left',  shape: 'up', stagger: true,  photo: './assets/ptn/unpad.jpg', scale: 1.32, x: '0%',  y: '-12%', url: 'https://www.unpad.ac.id' },
  { rank: '08', code: 'UNDIP', name: 'Universitas Diponegoro',              city: 'Semarang',   landmark: 'Widya Puraya UNDIP', side: 'right', shape: 'up', stagger: false, photo: './assets/ptn/undip.jpg', scale: 1.12, x: '0%',  y: '-4%',  url: 'https://www.undip.ac.id' },
  { rank: '09', code: 'UB',    name: 'Universitas Brawijaya',               city: 'Malang',     landmark: 'Rektorat UB',        side: 'left',  shape: 'up', stagger: false, photo: './assets/ptn/ub.jpg',    scale: 1.08, x: '0%',  y: '-3%',  url: 'https://ub.ac.id' },
  { rank: '10', code: 'UNHAS', name: 'Universitas Hasanuddin',              city: 'Makassar',   landmark: 'Rektorat UNHAS',     side: 'right', shape: 'up', stagger: true,  photo: './assets/ptn/unhas.jpg', scale: 1.10, x: '-2%', y: '-2%',  url: 'https://www.unhas.ac.id' }
];

const HOME_SUBTESTS = [
  { id: 'PU',  group: 'TPS', name: 'Penalaran Umum' },
  { id: 'PPU', group: 'TPS', name: 'Pengetahuan & Pemahaman Umum' },
  { id: 'PBM', group: 'TPS', name: 'Pemahaman Bacaan & Menulis' },
  { id: 'PK',  group: 'TPS', name: 'Pengetahuan Kuantitatif' },
  { id: 'LBI', group: 'TL',  name: 'Literasi Bahasa Indonesia' },
  { id: 'LBE', group: 'TL',  name: 'Literasi Bahasa Inggris' },
  { id: 'PM',  group: 'TL',  name: 'Penalaran Matematika' }
];

const HTML_ESC_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

const DATE_FMT_ID = new Intl.DateTimeFormat('id-ID', {
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});

const mosaicPolysCache = new Map();

const homeUi = {
  loaded: false,
  loading: false,
  error: '',
  heroImage: DEFAULT_HERO_IMG,
  pool: [],
  displayed: [],
  nextPoolIndex: 0
};

// State untuk smooth LERP portal & transisi Gambar 1 -> Gambar 2 (otomatis idle saat berhenti)
const ptnMotion = {
  targetPortalScroll: 0,
  smoothPortalScroll: 0,
  targetBgSwap: 0,
  smoothBgSwap: 0,
  rafId: 0,
  resizeRafId: 0,
  lastTs: 0,
  scrollDirty: false
};

// Cache dimensi viewport & elemen latar fixed (diperbarui saat render & resize)
const vp = {
  w: 0,
  h: 0,
  stickyTop: 0,
  stickyW: 0,
  stickyH: 0,
  viewH: 1,
  portalEndDist: 1
};

// Cache elemen DOM statis Home agar tidak querySelector berulang di rAF/scroll
const dom = {
  mobileHeader: null,
  root: null,
  hero: null,
  newsSection: null,
  newsContent: null,
  scrollCue: null,
  scrollLabel: null,
  sharedImg: null,
  ptnTrack: null,
  ptnSticky: null,
  ptnHeader: null,
  ptnEnd: null,
  portal: null,
  bgImg1: null,
  bgImg2: null,
  anchorTri: null,
  scrollItems: []
};

// Cache elemen DOM carousel berita (diperbarui saat renderHomeNewsArea)
const newsDom = {
  track: null,
  prevBtn: null,
  nextBtn: null,
  controls: null,
  dots: [],
  cards: []
};

// Cache nilai style terakhir untuk menghindari penulisan DOM berulang
const paintCache = {
  headerDark: null,
  hasBg2: false,
  ptnIdleTop: false,
  stickyVisible: null,
  anchorOpacity: '',
  portalOpacity: '',
  portalClip: '',
  bg1Opacity: '',
  bg1Transform: '',
  bg2Opacity: '',
  bg2Transform: '',
  cueHidden: null,
  cueDark: null,
  cueLabel: ''
};

let itemMidYs = new Float32Array(0);
let onOpenNewsFn = () => {};
let onSelectSubtestFn = () => {};
let onOpenTryoutFn = () => {};
let revealObserver = null;
let heroObserver = null;
let boundContainer = null;

function clamp(val, min, max) {
  return val < min ? min : (val > max ? max : val);
}

function smoothstep(t) {
  const c = t < 0 ? 0 : (t > 1 ? 1 : t);
  return c * c * (3 - 2 * c);
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (ch) => HTML_ESC_MAP[ch]);
}

function safeUrl(url = '') {
  return /^https?:\/\//i.test(url) ? url : '#';
}

function safeImageUrl(url = '') {
  return /^https?:\/\//i.test(url) ? url : '';
}

function normalizeTitleKey(title = '') {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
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
  return DATE_FMT_ID.format(new Date(ts));
}

function getCategoryLabel(catId = '') {
  const id = String(catId).toLowerCase();
  if (id === 'utbk-snbt' || id === 'utbk') return 'UTBK / SNBT';
  if (id === 'snpmb' || id === 'ptn') return 'SNPMB';
  return String(catId || 'BERITA').toUpperCase();
}

function buildHeroBgMosaic(side = HERO_TRI_SIZE, cls = 'hm-mesh') {
  const vw = 1260;
  const vh = 780;
  let polysStr = mosaicPolysCache.get(side);

  if (polysStr === undefined) {
    const h = (side * Math.sqrt(3)) / 2;
    const half = side / 2;
    const rows = Math.ceil(vh / h) + 1;
    const cols = Math.ceil(vw / half) + 3;

    const pattern = new Map([
      ['0,0', 2], ['0,2', 1], ['0,3', 1], ['0,5', 1], ['0,8', 2], ['0,9', 1], ['0,12', 2], ['0,13', 1],
      ['1,1', 1], ['1,2', 2], ['1,6', 1], ['1,10', 1], ['1,11', 2],
      ['2,0', 1], ['2,3', 1], ['2,9', 1], ['2,12', 2], ['2,13', 1],
      ['3,0', 2], ['3,4', 1], ['3,7', 2], ['3,10', 1], ['3,13', 1],
      ['4,1', 1], ['4,2', 2], ['4,6', 2], ['4,9', 1], ['4,11', 1], ['4,12', 3]
    ]);

    const polys = [];
    for (let r = 0; r < rows; r++) {
      const y0 = r * h;
      const y1 = (r + 1) * h;
      const xOffset = r % 2 === 0 ? 0 : -half;

      for (let c = -1; c < cols; c++) {
        const key = `${r % 5},${((c % 14) + 14) % 14}`;
        const tone = pattern.get(key);
        if (!tone) continue;

        const x = xOffset + c * half;
        const isDown = ((c % 2) + 2) % 2 === 0;
        const pts = isDown
          ? `${x.toFixed(1)},${y0.toFixed(1)} ${(x + side).toFixed(1)},${y0.toFixed(1)} ${(x + half).toFixed(1)},${y1.toFixed(1)}`
          : `${x.toFixed(1)},${y1.toFixed(1)} ${(x + half).toFixed(1)},${y0.toFixed(1)} ${(x + side).toFixed(1)},${y1.toFixed(1)}`;

        polys.push(`<polygon class="hm-tri hm-tri-${tone}" points="${pts}" />`);
      }
    }

    polysStr = polys.join('');
    mosaicPolysCache.set(side, polysStr);
  }

  return `
    <svg class="${cls}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      ${polysStr}
    </svg>
  `;
}

function ensureHomeContainer() {
  let el = document.getElementById('view-home');
  if (el) return el;

  const main = document.querySelector('main');
  if (!main) return null;

  el = document.createElement('section');
  el.id = 'view-home';
  el.className = 'hm-root hidden';
  main.insertBefore(el, main.firstChild);
  return el;
}

function buildHomeCardHtml(item) {
  const href = safeUrl(item.link);
  const imgSrc = safeImageUrl(item.image);
  return `
    <a class="hm-card" data-hm-id="${escapeHtml(item.id)}" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">
      <div class="hm-thumb">
        <img src="${escapeHtml(imgSrc)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
        <span class="hm-cat-tag">${escapeHtml(getCategoryLabel(item.category))}</span>
      </div>
      <div class="hm-card-body">
        <div class="space-y-2">
          <div class="hm-meta">
            <span class="hm-source">${escapeHtml(item.source || 'Media')}</span>
            <span class="shrink-0">${escapeHtml(formatRelativeTime(item.publishedAt))}</span>
          </div>
          <h3 class="hm-card-title">${escapeHtml(item.title)}</h3>
        </div>
        <div class="hm-card-foot">
          <span>BACA ARTIKEL</span>
          <span>↗</span>
        </div>
      </div>
    </a>
  `;
}

function buildPtnTriHtml(ptn) {
  const imgStyle = `--img-scale:${ptn.scale ?? 1};--img-x:${ptn.x || '0%'};--img-y:${ptn.y || '0%'}`;

  return `
    <div class="hm-ptn-tri-cluster">
      <div class="hm-ptn-accent hm-ptn-accent-a" aria-hidden="true"></div>

      <a
        class="hm-ptn-tri-link is-${ptn.shape}"
        href="${escapeHtml(safeUrl(ptn.url))}"
        target="_blank"
        rel="noopener noreferrer"
        title="${escapeHtml(ptn.name)} — ${escapeHtml(ptn.landmark)}"
      >
        <div class="hm-ptn-tri-media">
          <img
            class="hm-ptn-photo"
            src="${escapeHtml(ptn.photo)}"
            alt="${escapeHtml(ptn.landmark)}"
            loading="lazy"
            decoding="async"
            style="${escapeHtml(imgStyle)}"
          />
          <div class="hm-ptn-photo-fallback" aria-hidden="true">${escapeHtml(ptn.code)}</div>
        </div>
        <svg class="hm-ptn-tri-edge" viewBox="0 0 160 139" fill="none" aria-hidden="true">
          <polygon points="80,1 159,138 1,138" />
        </svg>
      </a>

      <svg class="hm-ptn-accent hm-ptn-accent-b" viewBox="0 0 100 87" fill="none" aria-hidden="true">
        <polygon points="2,2 98,2 50,85" stroke="rgba(255,255,255,0.3)" stroke-width="1.4" />
      </svg>
    </div>
  `;
}

function buildPtnGhostHtml(isDown) {
  const pts = isDown ? '2,2 118,2 60,102' : '60,2 118,102 2,102';
  const inner = isDown ? '24,16 96,16 60,78' : '60,24 96,86 24,86';
  return `
    <svg class="hm-ptn-ghost" viewBox="0 0 120 104" fill="none" aria-hidden="true">
      <polygon points="${pts}" stroke="rgba(255,255,255,0.38)" stroke-width="1.1" />
      <polygon points="${inner}" fill="rgba(56,189,248,0.12)" />
    </svg>
  `;
}

function buildPtnBandHtml(ptn) {
  const isLeft = ptn.side === 'left';
  const triHtml = buildPtnTriHtml(ptn);
  const ghostHtml = buildPtnGhostHtml(Number(ptn.rank) % 2 === 1);
  const staggerCls = ptn.stagger ? 'is-stagger-out' : '';

  return `
    <div class="hm-ptn-band is-${ptn.side} ${staggerCls}" data-hm-scroll-item="band" data-side="${ptn.side}">
      <div class="hm-ptn-col-left">
        ${isLeft ? triHtml : ghostHtml}
      </div>

      <div class="hm-ptn-col-center">
        <a class="hm-ptn-info" href="${escapeHtml(safeUrl(ptn.url))}" target="_blank" rel="noopener noreferrer">
          <div class="hm-ptn-rank-row">
            ${isLeft ? '<span class="hm-ptn-pointer" aria-hidden="true"></span>' : ''}
            <span class="hm-ptn-rank">#${escapeHtml(ptn.rank)}</span>
            <span>${escapeHtml(ptn.code)}</span>
            ${!isLeft ? '<span class="hm-ptn-pointer" aria-hidden="true"></span>' : ''}
          </div>
          <div class="hm-ptn-name">${escapeHtml(ptn.name)}</div>
          <div class="hm-ptn-city">${escapeHtml(ptn.city)} · ${escapeHtml(ptn.landmark)}</div>
        </a>
      </div>

      <div class="hm-ptn-col-right">
        ${!isLeft ? triHtml : ghostHtml}
      </div>
    </div>
  `;
}

function buildQuickNavHubHtml() {
  const tpsList = HOME_SUBTESTS.filter((s) => s.group === 'TPS');
  const tlList = HOME_SUBTESTS.filter((s) => s.group === 'TL');

  const renderBtn = (s, idx) => `
    <div class="hm-nav-slot" data-hm-scroll-item="tile" data-hm-order="${idx}">
      <button type="button" class="hm-nav-tile" data-hm-subtest="${escapeHtml(s.id)}">
        <div class="hm-nav-tile-top">
          <span class="hm-nav-tile-code">${escapeHtml(s.id)}</span>
          <span class="hm-nav-tile-arrow" aria-hidden="true">→</span>
        </div>
        <div class="hm-nav-tile-name">${escapeHtml(s.name)}</div>
      </button>
    </div>
  `;

  return `
    <div class="hm-nav-hub">
      <div class="hm-nav-hub-head" data-hm-scroll-item="hub-item">
        <div class="hm-nav-hub-kicker">WORKSPACE</div>
        <h3 class="hm-nav-hub-title">SUBTEST &amp; TRYOUT</h3>
      </div>

      <div class="hm-nav-group">
        <div class="hm-nav-group-label" data-hm-scroll-item="hub-item">TPS // TES POTENSI SKOLASTIK</div>
        <div class="hm-nav-grid hm-nav-grid-tps">
          ${tpsList.map(renderBtn).join('')}
        </div>
      </div>

      <div class="hm-nav-group">
        <div class="hm-nav-group-label" data-hm-scroll-item="hub-item">TL // TES LITERASI</div>
        <div class="hm-nav-grid hm-nav-grid-tl">
          ${tlList.map(renderBtn).join('')}
        </div>
      </div>

      <div class="hm-nav-tryout-wrap" data-hm-scroll-item="tile" data-hm-order="0">
        <button id="homeOpenTryoutBtn" type="button" class="hm-nav-tryout-btn">
          <div class="hm-nav-tryout-left">
            <span class="hm-nav-tryout-kicker">STATISTIK &amp; RIWAYAT NILAI</span>
            <span class="hm-nav-tryout-title">TRYOUT TRACKER</span>
          </div>
          <span class="hm-nav-tryout-arrow" aria-hidden="true">──▸</span>
        </button>
      </div>
    </div>
  `;
}

function buildHomeMarkup() {
  const ptnBg1 = PTN_BG_IMAGE_1 || homeUi.heroImage;
  const ptnBg2 = PTN_BG_IMAGE_2;
  const ptnBg2Mobile = PTN_BG_IMAGE_2_MOBILE;

  const ptnBg2Source = ptnBg2Mobile
    ? `<source media="(max-width: 767px), (orientation: portrait)" srcset="${escapeHtml(ptnBg2Mobile)}" />`
    : '';

  const ptnBg2Html = ptnBg2
    ? `<picture class="hm-ptn-bg-picture">
        ${ptnBg2Source}
        <img id="hmPtnBgImg2" class="hm-ptn-bg-img hm-ptn-bg-img-2" src="${escapeHtml(ptnBg2)}" alt="" loading="lazy" decoding="async" />
      </picture>`
    : '';

  return `
    <!-- HERO FULLSCREEN (LATAR MOZAIK SEGITIGA KECIL + 4 SEGITIGA 1-FOTO) -->
    <div class="hm-hero">
      ${buildHeroBgMosaic(HERO_TRI_SIZE, 'hm-mesh')}

      <div class="hm-stage">
        <div class="hm-cluster">
          <svg class="hm-cluster-svg" viewBox="0 0 476 336" fill="none">
            <defs>
              <linearGradient id="hmImgFallback" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="var(--sb-top-bg)" />
                <stop offset="55%" stop-color="var(--accent-dark)" />
                <stop offset="100%" stop-color="var(--accent-light)" />
              </linearGradient>

              <g id="hmPhotoSource">
                <rect x="0" y="0" width="476" height="336" fill="url(#hmImgFallback)" />
                <image id="hmSharedImg" x="0" y="0" width="476" height="336" href="${escapeHtml(homeUi.heroImage)}" preserveAspectRatio="xMidYMid slice" />
              </g>

              <clipPath id="hmClip1"><polygon points="12,180 164,180 88,312" /></clipPath>
              <clipPath id="hmClip2"><polygon points="122,94 214,94 168,174" /></clipPath>
              <clipPath id="hmClip3"><polygon points="266,32 104,312 428,312" /></clipPath>
              <clipPath id="hmClip4"><polygon points="282,32 460,32 371,186" /></clipPath>
            </defs>

            <g class="hm-shard hm-shard-1" style="transform-origin: 88px 224px;">
              <use href="#hmPhotoSource" clip-path="url(#hmClip1)" />
            </g>
            <g class="hm-shard hm-shard-2" style="transform-origin: 168px 121px;">
              <use href="#hmPhotoSource" clip-path="url(#hmClip2)" />
            </g>
            <g class="hm-shard hm-shard-3" style="transform-origin: 266px 219px;">
              <use href="#hmPhotoSource" clip-path="url(#hmClip3)" />
            </g>
            <g class="hm-shard hm-shard-4" style="transform-origin: 371px 83px;">
              <use href="#hmPhotoSource" clip-path="url(#hmClip4)" />
            </g>
          </svg>
        </div>

        <div class="hm-brand">
          <span class="hm-word">NVO</span>
          <div class="hm-emblem">
            <svg viewBox="0 0 64 56" fill="none" class="w-10 h-9 sm:w-11 sm:h-10">
              <polygon points="32,2 44,24 20,24" fill="var(--sb-top-bg)" />
              <polygon points="18,28 30,52 4,52" fill="var(--accent)" />
              <polygon points="46,28 60,52 34,52" fill="var(--accent-light)" />
              <circle cx="32" cy="36" r="6" fill="var(--accent)" />
            </svg>
          </div>
          <span class="hm-word">2027</span>
        </div>
      </div>
    </div>

    <!-- SEKSI NEWS (IN / OUT SAAT SCROLL, KHUSUS BERITA BERGAMBAR MAKS 5) -->
    <div id="homeNewsSection" class="hm-news-section">
      <svg class="hm-news-bg" viewBox="0 0 1200 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <polygon points="740,0 920,0 830,156" fill="var(--bg-subtle)" />
        <polygon points="920,0 1100,0 1010,156" fill="var(--border-default)" opacity="0.45" />
        <polygon points="830,156 1010,156 920,312" fill="var(--accent-soft)" opacity="0.7" />
        <polygon points="140,320 260,320 200,424" fill="var(--bg-subtle)" />
        <polygon points="260,320 380,320 320,424" fill="var(--border-default)" opacity="0.35" />
      </svg>

      <div class="hm-news-inner">
        <div class="hm-news-head">
          <svg class="hm-news-watermark" viewBox="0 0 140 120" fill="none" aria-hidden="true">
            <polygon points="70,8 122,98 18,98" stroke="var(--border-default)" stroke-width="1.2" />
            <polygon points="70,28 106,90 34,90" fill="var(--bg-subtle)" />
          </svg>
          <h2 class="hm-news-title">NEWS</h2>
          <p class="hm-news-sub">FEED // RSS AGGREGATOR</p>
        </div>

        <div id="homeNewsContent"></div>

        <div class="hm-cta-wrap">
          <button id="homeOpenAllNewsBtn" type="button" class="hm-cta-btn">
            <span>LIHAT SEMUA BERITA</span>
            <span class="hm-cta-arrow">──▸</span>
          </button>
        </div>
      </div>
    </div>

    <!-- SEKSI TOP 10 PTN: PORTAL MEMBESAR + TRANSISI BG 2 + LANDMARK KAMPUS -->
    <div id="homePtnTrack" class="hm-ptn-track">
      <!-- Latar Fixed (meregang real-time mengikuti viewport Chrome mobile) -->
      <div id="homePtnSticky" class="hm-ptn-sticky">
        ${buildHeroBgMosaic(HERO_TRI_SIZE, 'hm-mesh')}

        <svg id="hmPtnAnchorTri" class="hm-ptn-anchor-tri" viewBox="0 0 160 140" fill="none" aria-hidden="true">
          <polygon points="4,4 156,4 80,136" fill="#eef1f5" />
        </svg>

        <div id="hmPtnPortal" class="hm-ptn-portal">
          <img id="hmPtnBgImg1" class="hm-ptn-bg-img hm-ptn-bg-img-1" src="${escapeHtml(ptnBg1)}" alt="" loading="lazy" decoding="async" />
          ${ptnBg2Html}
        </div>
      </div>

      <!-- Konten Mengalir Terus ke Bawah di Atas Latar Fixed -->
      <div id="homePtnFlow" class="hm-ptn-flow">
        <div class="hm-ptn-intro-spacer" aria-hidden="true"></div>

        <div class="hm-ptn-header" data-hm-scroll-item="header">
          <div class="hm-ptn-title-wrap">
            <svg class="hm-ptn-watermark" viewBox="0 0 140 120" fill="none" aria-hidden="true">
              <polygon points="70,8 124,102 16,102" stroke="rgba(255,255,255,0.45)" stroke-width="1.2" />
              <circle cx="70" cy="68" r="20" stroke="rgba(255,255,255,0.32)" stroke-width="1" />
            </svg>
            <h2 class="hm-ptn-kicker">TOP 10 PTN</h2>
          </div>

          <div class="hm-ptn-lockup">
            <span class="hm-ptn-word">NVO</span>
            <svg viewBox="0 0 64 56" fill="none" class="w-9 h-8 sm:w-11 sm:h-10 shrink-0">
              <polygon points="32,2 44,24 20,24" fill="#ffffff" />
              <polygon points="18,28 30,52 4,52" fill="var(--accent)" />
              <polygon points="46,28 60,52 34,52" fill="var(--accent-light)" />
              <circle cx="32" cy="36" r="6" fill="var(--accent)" />
            </svg>
            <span class="hm-ptn-word">2027</span>
          </div>

          <p class="hm-ptn-sub">PERGURUAN TINGGI NEGERI INDONESIA</p>
        </div>

        <div class="hm-ptn-stream">
          ${TOP_10_PTN.map(buildPtnBandHtml).join('')}
        </div>

        ${buildQuickNavHubHtml()}

        <div class="hm-ptn-end" data-hm-scroll-item="end">
          <button id="homeScrollTopBtn" type="button" class="hm-ptn-top-btn">
            <span>↑</span>
            <span>KEMBALI KE ATAS</span>
          </button>
        </div>
      </div>
    </div>

    <button id="homeScrollDownBtn" type="button" class="hm-scroll-cue" aria-label="Gulir ke bawah">
      <span id="homeScrollLabel" class="hm-scroll-label">SCROLL</span>
      <span class="hm-scroll-chevs" aria-hidden="true">
        <span class="hm-chev hm-chev-1"></span>
        <span class="hm-chev hm-chev-2"></span>
      </span>
    </button>
  `;
}

function cacheHomeDom(container) {
  dom.root = container;
  dom.hero = container.querySelector('.hm-hero');
  dom.newsSection = container.querySelector('#homeNewsSection');
  dom.newsContent = container.querySelector('#homeNewsContent');
  dom.scrollCue = container.querySelector('#homeScrollDownBtn');
  dom.scrollLabel = container.querySelector('#homeScrollLabel');
  dom.sharedImg = container.querySelector('#hmSharedImg');
  dom.ptnTrack = container.querySelector('#homePtnTrack');
  dom.ptnSticky = container.querySelector('#homePtnSticky');
  dom.ptnHeader = container.querySelector('.hm-ptn-header');
  dom.ptnEnd = container.querySelector('.hm-ptn-end');
  dom.portal = container.querySelector('#hmPtnPortal');
  dom.bgImg1 = container.querySelector('#hmPtnBgImg1');
  dom.bgImg2 = container.querySelector('#hmPtnBgImg2');
  dom.anchorTri = container.querySelector('#hmPtnAnchorTri');
  dom.mobileHeader = document.getElementById('mobileHeader');

  const itemEls = container.querySelectorAll('[data-hm-scroll-item]');
  dom.scrollItems = Array.from(itemEls, (el) => {
    const kind = el.dataset.hmScrollItem;
    const isBand = kind === 'band';
    const isTile = kind === 'tile';
    return {
      el,
      kind,
      isBand,
      isTile,
      isEnd: kind === 'end' || isTile || kind === 'hub-item',
      order: Number(el.dataset.hmOrder) || 0,
      dirX: el.dataset.side === 'left' ? -1 : 1,
      centerCol: isBand ? el.querySelector('.hm-ptn-col-center') : null,
      triCluster: isBand ? el.querySelector('.hm-ptn-tri-cluster') : null,
      ghost: isBand ? el.querySelector('.hm-ptn-ghost') : null,
      lastVis: -1
    };
  });

  itemMidYs = new Float32Array(dom.scrollItems.length);

  paintCache.headerDark = null;
  paintCache.hasBg2 = Boolean(dom.bgImg2 && dom.bgImg2.dataset.unavailable !== '1');
  paintCache.ptnIdleTop = false;
  paintCache.stickyVisible = null;
  paintCache.anchorOpacity = '';
  paintCache.portalOpacity = '';
  paintCache.portalClip = '';
  paintCache.bg1Opacity = '';
  paintCache.bg1Transform = '';
  paintCache.bg2Opacity = '';
  paintCache.bg2Transform = '';
  paintCache.cueHidden = null;
  paintCache.cueDark = null;
  paintCache.cueLabel = '';
}

function measureViewport() {
  vp.w = window.innerWidth;
  vp.h = window.innerHeight;
  vp.stickyTop = vp.w >= 1024 ? 0 : 56;
  vp.stickyH = (dom.ptnSticky && dom.ptnSticky.clientHeight) || Math.max(1, vp.h);
  vp.stickyW = (dom.ptnSticky && dom.ptnSticky.clientWidth) || vp.w;
  vp.viewH = Math.max(1, vp.h - vp.stickyTop);
  vp.portalEndDist = Math.max(1, vp.stickyH * 1.72);
}

function attachPtnMediaGuards(container) {
  // Pengaman foto landmark PTN: tampilkan monogram gelap minimalis bila foto belum diunduh
  container.querySelectorAll('.hm-ptn-photo').forEach((img) => {
    if (img.dataset.bound) return;
    img.dataset.bound = '1';

    const markFallback = () => {
      img.closest('.hm-ptn-tri-media')?.classList.add('is-fallback');
    };

    img.addEventListener('error', markFallback, { once: true });
    if (img.complete && img.naturalWidth === 0) {
      markFallback();
    }
  });

  // Pengaman Gambar 2: jika file belum ditaruh, sembunyikan otomatis agar Gambar 1 tetap tampil utuh
  const bg2 = dom.bgImg2;
  if (bg2 && !bg2.dataset.bound) {
    bg2.dataset.bound = '1';
    const markMissing = () => {
      bg2.dataset.unavailable = '1';
      bg2.style.display = 'none';
      paintCache.hasBg2 = false;
    };
    bg2.addEventListener('error', markMissing, { once: true });
    if (bg2.complete && bg2.naturalWidth === 0) {
      markMissing();
    }
  }
}

function updateHomeScene(now, immediate = false) {
  if (!dom.root || dom.root.classList.contains('hidden')) {
    if (dom.scrollCue && paintCache.cueHidden !== true) {
      dom.scrollCue.classList.add('is-hidden');
      paintCache.cueHidden = true;
    }
    if (dom.ptnSticky && paintCache.stickyVisible !== false) {
      dom.ptnSticky.style.visibility = 'hidden';
      paintCache.stickyVisible = false;
    }
    if (dom.mobileHeader && paintCache.headerDark !== false) {
      dom.mobileHeader.classList.remove('is-on-dark');
      paintCache.headerDark = false;
    }
    return true;
  }

  if (!vp.stickyH) measureViewport();

  const liveStickyH = (dom.ptnSticky && dom.ptnSticky.clientHeight) || window.innerHeight || vp.stickyH;
  const liveH = window.innerHeight || vp.h;
  if (liveStickyH !== vp.stickyH || liveH !== vp.h) {
    vp.h = liveH;
    vp.stickyH = liveStickyH;
    vp.viewH = Math.max(1, liveH - vp.stickyTop);
  }

  const { h: vh, stickyTop, stickyW, stickyH, viewH, portalEndDist } = vp;

  // ========================================================================
  // FASE 1: SEMUA PEMBACAAN LAYOUT (READ-ONLY)
  // ========================================================================
  const trackTop = dom.ptnTrack ? dom.ptnTrack.getBoundingClientRect().top : vh;
  const headerTop = dom.ptnHeader ? dom.ptnHeader.getBoundingClientRect().top : vh;
  const newsTop = dom.newsSection ? dom.newsSection.getBoundingClientRect().top : vh;
  const endTop = dom.ptnEnd ? dom.ptnEnd.getBoundingClientRect().top : Infinity;
  const rootBottom = dom.root.getBoundingClientRect().bottom;

  // Fase 1 portal: pembesaran segitiga sampai memenuhi layar
  const scrolledIntoTrack = Math.max(0, vh - trackTop);
  const targetPortal = clamp(scrolledIntoTrack / portalEndDist, 0, 1);

  // Fase 2 portal: transisi Gambar 1 -> Gambar 2 saat header TOP 10 PTN masuk layar
  let targetBgSwap = 0;
  if (dom.ptnHeader) {
    const swapStartY = stickyTop + stickyH * 0.96;
    const swapEndY = stickyTop + stickyH * 0.34;
    targetBgSwap = clamp((swapStartY - headerTop) / Math.max(1, swapStartY - swapEndY), 0, 1);
  }

  ptnMotion.targetPortalScroll = targetPortal;
  ptnMotion.targetBgSwap = targetBgSwap;

  let settled = true;
  if (immediate) {
    ptnMotion.smoothPortalScroll = targetPortal;
    ptnMotion.smoothBgSwap = targetBgSwap;
  } else {
    const dt = Math.min(0.05, Math.max(0.001, (now - ptnMotion.lastTs) / 1000));
    ptnMotion.lastTs = now;
    const alpha = 1 - Math.exp(-9.5 * dt);

    const diffPortal = targetPortal - ptnMotion.smoothPortalScroll;
    const diffSwap = targetBgSwap - ptnMotion.smoothBgSwap;

    if (Math.abs(diffPortal) < 0.00035 && Math.abs(diffSwap) < 0.00035) {
      ptnMotion.smoothPortalScroll = targetPortal;
      ptnMotion.smoothBgSwap = targetBgSwap;
    } else {
      ptnMotion.smoothPortalScroll += diffPortal * alpha;
      ptnMotion.smoothBgSwap += diffSwap * alpha;
      settled = false;
    }
  }

  const portalP = ptnMotion.smoothPortalScroll;
  const bgSwapP = ptnMotion.smoothBgSwap;
  const isPtnAtRestTop = trackTop >= vh && portalP === 0 && bgSwapP === 0;
  const skipPtnPaint = isPtnAtRestTop && paintCache.ptnIdleTop && !immediate;

  const items = dom.scrollItems;
  const itemCount = items.length;
  if (!skipPtnPaint && dom.portal) {
    for (let i = 0; i < itemCount; i++) {
      const rect = items[i].el.getBoundingClientRect();
      itemMidYs[i] = rect.top + rect.height * 0.5;
    }
  }

  // ========================================================================
  // FASE 2: SEMUA PENULISAN DOM (WRITE-ONLY, SKIP BILA NILAI SAMA)
  // ========================================================================

  // A. Indikator Scroll Fixed
  if (dom.scrollCue) {
    const shouldHide = endTop <= vh - 40 || rootBottom <= vh + 100;
    if (paintCache.cueHidden !== shouldHide) {
      dom.scrollCue.classList.toggle('is-hidden', shouldHide);
      paintCache.cueHidden = shouldHide;
    }

    const inDarkZone = dom.ptnTrack ? trackTop < vh * 0.45 : false;
    if (paintCache.cueDark !== inDarkZone) {
      dom.scrollCue.classList.toggle('is-on-dark', inDarkZone);
      paintCache.cueDark = inDarkZone;
    }

    if (dom.scrollLabel) {
      let nextLabel = 'SCROLL';
      if (dom.newsSection && newsTop > vh * 0.35) {
        nextLabel = 'NEWS';
      } else if (dom.ptnHeader && headerTop > vh * 0.35) {
        nextLabel = 'TOP 10 PTN';
      }
      if (paintCache.cueLabel !== nextLabel) {
        dom.scrollLabel.textContent = nextLabel;
        paintCache.cueLabel = nextLabel;
      }
    }
  }

  // Navbar Mobile: ubah ke putih tepat saat latar gelap portal mencapai bagian atas layar
  if (dom.mobileHeader) {
    const isHeaderDark = dom.ptnTrack ? (trackTop < 56 && portalP > 0.58) : false;
    if (paintCache.headerDark !== isHeaderDark) {
      dom.mobileHeader.classList.toggle('is-on-dark', isHeaderDark);
      paintCache.headerDark = isHeaderDark;
    }
  }

  // Tampilkan latar fixed PTN hanya ketika seksi PTN masuk viewport
  if (dom.ptnSticky) {
    const shouldShowSticky = !isPtnAtRestTop;
    if (paintCache.stickyVisible !== shouldShowSticky) {
      dom.ptnSticky.style.visibility = shouldShowSticky ? 'visible' : 'hidden';
      paintCache.stickyVisible = shouldShowSticky;
    }
  }

  // B. Portal & Aliran Vertikal TOP 10 PTN
  if (!skipPtnPaint && dom.portal) {
    const entryEndP = clamp(stickyH / portalEndDist, 0.35, 0.75);
    const entryP = clamp(portalP / entryEndP, 0, 1);

    const cy = stickyH * (0.22 + 0.28 * smoothstep(entryP));
    const cx = stickyW * 0.5;

    // 1. Segitiga abu-abu terbalik di titik awal portal
    if (dom.anchorTri) {
      const anchorIn = smoothstep((entryP - 0.08) / 0.32);
      const anchorOut = 1 - smoothstep((portalP - entryEndP * 0.75) / 0.22);
      const anchorOpVal = anchorIn * anchorOut;
      const anchorOpStr = anchorOpVal.toFixed(3);

      if (anchorOpVal > 0 || paintCache.anchorOpacity !== '0.000') {
        if (paintCache.anchorOpacity !== anchorOpStr) {
          dom.anchorTri.style.opacity = anchorOpStr;
          paintCache.anchorOpacity = anchorOpStr;
        }
        if (anchorOpVal > 0) {
          const anchorScale = 0.72 + 0.28 * anchorIn;
          dom.anchorTri.style.top = `${cy.toFixed(1)}px`;
          dom.anchorTri.style.transform = `translate(-50%, -44%) scale(${anchorScale.toFixed(3)})`;
        }
      }
    }

    // 2. Portal segitiga membesar mulus sejak melewati perbatasan hingga layar penuh
    const portalFadeStr = smoothstep((entryP - 0.12) / 0.28).toFixed(3);
    if (paintCache.portalOpacity !== portalFadeStr) {
      dom.portal.style.opacity = portalFadeStr;
      paintCache.portalOpacity = portalFadeStr;
    }

    const tPortal = clamp((portalP - 0.08) / 0.88, 0, 1);
    const easedPortal = Math.pow(tPortal, 2.05);

    let clipStr = 'none';
    if (tPortal < 0.998) {
      const rMin = Math.min(stickyW, stickyH) * 0.028;
      const rMax = (stickyH * 0.5) + (stickyW * 0.8660254) + 64;
      const r = rMin + (rMax - rMin) * easedPortal;

      const topY = cy - r;
      const dx = r * 0.8660254;
      const botY = cy + r * 0.5;
      clipStr = `polygon(${cx.toFixed(1)}px ${topY.toFixed(1)}px, ${(cx + dx).toFixed(1)}px ${botY.toFixed(1)}px, ${(cx - dx).toFixed(1)}px ${botY.toFixed(1)}px)`;
    }
    if (paintCache.portalClip !== clipStr) {
      dom.portal.style.clipPath = clipStr;
      paintCache.portalClip = clipStr;
    }

    // 3. Transisi rapi Gambar 1 -> Gambar 2 + peredupan langsung di atas dasar #111215 (tanpa layer scrim)
    const hasBg2 = paintCache.hasBg2;
    const easedSwap = smoothstep(bgSwapP);
    const scrimBase = smoothstep((portalP - 0.62) / 0.36);
    const darkMix = clamp(0.08 + 0.72 * scrimBase + 0.12 * easedSwap, 0.08, 0.92) * 0.86;
    const imgLight = 1 - darkMix;

    const bg2Alpha = hasBg2 ? imgLight * easedSwap : 0;
    const bg1Alpha = hasBg2
      ? (imgLight * (1 - easedSwap)) / Math.max(0.001, 1 - bg2Alpha)
      : imgLight;

    if (dom.bgImg1) {
      const portalScale = 1.14 - (0.14 * easedPortal);
      const handoffScale = hasBg2 ? (1 + 0.045 * easedSwap) : 1;
      const bg1Tf = `scale(${(portalScale * handoffScale).toFixed(4)})`;
      const bg1Op = bg1Alpha.toFixed(3);
      if (paintCache.bg1Transform !== bg1Tf) {
        dom.bgImg1.style.transform = bg1Tf;
        paintCache.bg1Transform = bg1Tf;
      }
      if (paintCache.bg1Opacity !== bg1Op) {
        dom.bgImg1.style.opacity = bg1Op;
        paintCache.bg1Opacity = bg1Op;
      }
    }

    if (hasBg2 && dom.bgImg2) {
      const bg2Op = bg2Alpha.toFixed(3);
      const bg2Tf = `scale(${(1.07 - 0.07 * easedSwap).toFixed(4)})`;
      if (paintCache.bg2Opacity !== bg2Op) {
        dom.bgImg2.style.opacity = bg2Op;
        paintCache.bg2Opacity = bg2Op;
      }
      if (paintCache.bg2Transform !== bg2Tf) {
        dom.bgImg2.style.transform = bg2Tf;
        paintCache.bg2Transform = bg2Tf;
      }
    }

    // 4. Animasi IN / OUT & Parallax setiap item (BAGIAN INI YANG BERUBAH)
    const isNarrow = vp.w < 640;
    for (let i = 0; i < itemCount; i++) {
      const item = items[i];
      const v = (itemMidYs[i] - stickyTop) / viewH;

      let enter;
      if (item.isTile) {
        // Stagger per kolom: di HP (2 kolom) kiri muncul dulu lalu kanan; di desktop berurutan 1-4
        const colIdx = isNarrow ? (item.order % 2) : item.order;
        const startV = 1.03 - colIdx * 0.075;
        enter = smoothstep((startV - v) / 0.16);
      } else if (item.kind === 'end') {
        enter = smoothstep((1.05 - v) / 0.15);
      } else {
        enter = smoothstep((1.06 - v) / 0.28);
      }

      const exit = item.isEnd ? 1 : smoothstep((v + 0.08) / 0.26);
      const vis = enter * exit;

      if (vis === 0 && item.lastVis === 0) continue;
      item.lastVis = vis;

      item.el.style.opacity = vis.toFixed(3);

      if (item.isBand) {
        if (item.centerCol) {
          const textY = (1 - enter) * 22 - (1 - exit) * 18;
          item.centerCol.style.transform = `translate3d(0, ${textY.toFixed(1)}px, 0)`;
        }

        if (item.triCluster) {
          const slideX = item.dirX * (1 - vis) * 26;
          const parallaxY = clamp((v - 0.5) * 42, -36, 36);
          const scale = 0.84 + 0.16 * vis;
          item.triCluster.style.transform = `translate3d(${slideX.toFixed(1)}px, ${parallaxY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        }

        if (item.ghost) {
          const ghostY = clamp((0.5 - v) * 28, -24, 24);
          item.ghost.style.transform = `translate3d(0, ${ghostY.toFixed(1)}px, 0)`;
        }
      } else if (item.isTile) {
        const shiftY = (1 - enter) * 22;
        const scale = 0.94 + 0.06 * enter;
        item.el.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      } else {
        const shiftY = (1 - enter) * 24 - (1 - exit) * 16;
        item.el.style.transform = `translate3d(0, ${shiftY.toFixed(1)}px, 0)`;
      }
    }

    paintCache.ptnIdleTop = isPtnAtRestTop;
  }

  return settled;
}

function scheduleHomeFrame() {
  if (ptnMotion.rafId) return;
  ptnMotion.lastTs = performance.now();

  const step = (now) => {
    ptnMotion.rafId = 0;
    ptnMotion.scrollDirty = false;
    const settled = updateHomeScene(now, false);
    if (!settled || ptnMotion.scrollDirty) {
      ptnMotion.rafId = requestAnimationFrame(step);
    }
  };

  ptnMotion.rafId = requestAnimationFrame(step);
}

function syncHomeImmediate() {
  if (!dom.root || dom.root.classList.contains('hidden')) return;
  measureViewport();
  updateHomeScene(performance.now(), true);
}

function updateTrackControls() {
  const { track, prevBtn, nextBtn, controls, dots, cards } = newsDom;
  if (!track) return;

  const scrollLeft = track.scrollLeft;
  const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
  const canScroll = maxScroll > 6;

  if (prevBtn) {
    prevBtn.style.display = canScroll ? 'inline-flex' : 'none';
    prevBtn.disabled = scrollLeft <= 4;
  }
  if (nextBtn) {
    nextBtn.style.display = canScroll ? 'inline-flex' : 'none';
    nextBtn.disabled = scrollLeft >= maxScroll - 4;
  }
  if (controls) {
    controls.style.display = canScroll ? 'flex' : 'none';
  }

  if (dots.length > 0 && canScroll) {
    let activeIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < cards.length; i++) {
      const dist = Math.abs(cards[i].offsetLeft - scrollLeft);
      if (dist < bestDist) {
        bestDist = dist;
        activeIdx = i;
      }
    }
    for (let i = 0; i < dots.length; i++) {
      dots[i].classList.toggle('is-active', i === activeIdx);
    }
  }
}

function attachImageErrorGuards(container) {
  const track = newsDom.track;
  if (!track) return;

  track.querySelectorAll('.hm-card img').forEach((img) => {
    if (img.dataset.hmGuarded) return;
    img.dataset.hmGuarded = '1';
    img.addEventListener('error', () => {
      const card = img.closest('.hm-card');
      if (!card) return;
      const failedId = card.dataset.hmId;
      homeUi.displayed = homeUi.displayed.filter((item) => item.id !== failedId);

      if (homeUi.nextPoolIndex < homeUi.pool.length) {
        homeUi.displayed.push(homeUi.pool[homeUi.nextPoolIndex]);
        homeUi.nextPoolIndex += 1;
      }

      renderHomeNewsArea(container);
    }, { once: true });
  });
}

function renderHomeNewsArea(container) {
  const area = dom.newsContent || container?.querySelector('#homeNewsContent');
  if (!area) return;

  if (homeUi.loading) {
    area.innerHTML = `
      <div class="p-8 border border-def bg-surface text-center text-xs font-mono txt-muted">
        Memuat berita bergambar terbaru...
      </div>
    `;
    return;
  }

  if (homeUi.error) {
    area.innerHTML = `
      <div class="p-6 border border-def bg-surface text-center text-xs font-mono txt-muted">
        ${escapeHtml(homeUi.error)}
      </div>
    `;
    return;
  }

  if (homeUi.displayed.length === 0) {
    area.innerHTML = `
      <div class="p-8 border border-def bg-surface text-center text-xs font-mono txt-muted">
        Belum ada berita bergambar pada feed saat ini.
      </div>
    `;
    return;
  }

  area.innerHTML = `
    <div class="hm-carousel-wrap">
      <div id="homeNewsTrack" class="hm-track">
        ${homeUi.displayed.map(buildHomeCardHtml).join('')}
      </div>
      <div class="hm-controls">
        <div class="hm-dots" aria-label="Posisi slide berita">
          ${homeUi.displayed.map((_, i) => `
            <button type="button" class="hm-dot ${i === 0 ? 'is-active' : ''}" data-hm-dot="${i}" aria-label="Slide ${i + 1}"></button>
          `).join('')}
        </div>
        <div class="hm-nav-btns">
          <button id="homeNewsPrevBtn" type="button" class="hm-nav-btn" aria-label="Geser kiri">‹</button>
          <button id="homeNewsNextBtn" type="button" class="hm-nav-btn" aria-label="Geser kanan">›</button>
        </div>
      </div>
    </div>
  `;

  newsDom.track = area.querySelector('#homeNewsTrack');
  newsDom.prevBtn = area.querySelector('#homeNewsPrevBtn');
  newsDom.nextBtn = area.querySelector('#homeNewsNextBtn');
  newsDom.controls = area.querySelector('.hm-controls');
  newsDom.dots = Array.from(area.querySelectorAll('.hm-dot'));
  newsDom.cards = newsDom.track ? Array.from(newsDom.track.querySelectorAll('.hm-card')) : [];

  attachImageErrorGuards(container);

  if (newsDom.track) {
    let trackRafId = 0;
    newsDom.track.addEventListener('scroll', () => {
      if (trackRafId) return;
      trackRafId = requestAnimationFrame(() => {
        trackRafId = 0;
        updateTrackControls();
      });
    }, { passive: true });

    requestAnimationFrame(updateTrackControls);
  }
}

async function loadHomeNews(container, force = false) {
  if (homeUi.loading) return;
  if (homeUi.loaded && !force) {
    renderHomeNewsArea(container);
    return;
  }

  homeUi.loading = true;
  homeUi.error = '';
  renderHomeNewsArea(container);

  try {
    const res = await fetch(NEWS_FEED_URL, { cache: 'default' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const rawItems = Array.isArray(data.items) ? data.items : [];

    const seen = new Set();
    const imaged = [];

    const sorted = [...rawItems].sort(
      (a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0)
    );
    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i];
      if (!safeImageUrl(item.image)) continue;
      const key = normalizeTitleKey(item.title);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      imaged.push(item);
      if (imaged.length >= 15) break;
    }

    homeUi.pool = imaged;
    homeUi.displayed = imaged.slice(0, MAX_HOME_NEWS);
    homeUi.nextPoolIndex = homeUi.displayed.length;
    homeUi.loaded = true;
  } catch (err) {
    homeUi.error = `Belum bisa memuat sorotan berita (${err.message}).`;
  } finally {
    homeUi.loading = false;
    renderHomeNewsArea(container);
  }
}

function setupNewsRevealObserver() {
  const section = dom.newsSection;
  if (!section) return;

  if (revealObserver) {
    revealObserver.disconnect();
    revealObserver = null;
  }

  if (typeof IntersectionObserver === 'undefined') {
    section.classList.add('is-visible');
    return;
  }

  revealObserver = new IntersectionObserver(
    (entries) => {
      for (let i = 0; i < entries.length; i++) {
        section.classList.toggle('is-visible', entries[i].isIntersecting);
      }
    },
    { threshold: 0.08 }
  );

  revealObserver.observe(section);
}

function setupHeroPauseObserver() {
  const hero = dom.hero;
  if (!hero || typeof IntersectionObserver === 'undefined') return;

  if (heroObserver) {
    heroObserver.disconnect();
    heroObserver = null;
  }

  heroObserver = new IntersectionObserver(
    (entries) => {
      for (let i = 0; i < entries.length; i++) {
        hero.classList.toggle('is-offscreen', !entries[i].isIntersecting);
      }
    },
    { threshold: 0.01 }
  );

  heroObserver.observe(hero);
}

function bindHomeEvents(container) {
  if (!container || boundContainer === container) return;
  boundContainer = container;

  container.addEventListener('click', (e) => {
    if (e.target.closest('#homeScrollDownBtn')) {
      const vh = window.innerHeight;

      if (dom.newsSection && dom.newsSection.getBoundingClientRect().top > vh * 0.35) {
        dom.newsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (dom.ptnHeader && dom.ptnHeader.getBoundingClientRect().top > vh * 0.35) {
        dom.ptnHeader.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        window.scrollBy({ top: Math.round(vh * 0.72), behavior: 'smooth' });
      }
      return;
    }

    if (e.target.closest('#homeScrollTopBtn')) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (e.target.closest('#homeOpenAllNewsBtn')) {
      onOpenNewsFn();
      return;
    }

    const subtestBtn = e.target.closest('[data-hm-subtest]');
    if (subtestBtn) {
      onSelectSubtestFn(subtestBtn.dataset.hmSubtest);
      return;
    }

    if (e.target.closest('#homeOpenTryoutBtn')) {
      onOpenTryoutFn();
      return;
    }

    const prevBtn = e.target.closest('#homeNewsPrevBtn');
    const nextBtn = e.target.closest('#homeNewsNextBtn');
    if (prevBtn || nextBtn) {
      const track = newsDom.track;
      const firstCard = newsDom.cards[0];
      if (!track || !firstCard) return;
      const step = firstCard.offsetWidth + 16;
      track.scrollBy({ left: nextBtn ? step : -step, behavior: 'smooth' });
      return;
    }

    const dotBtn = e.target.closest('[data-hm-dot]');
    if (dotBtn) {
      const idx = Number(dotBtn.dataset.hmDot);
      const track = newsDom.track;
      const card = newsDom.cards[idx];
      if (track && card) {
        track.scrollTo({ left: card.offsetLeft, behavior: 'smooth' });
      }
    }
  });

  window.addEventListener('scroll', () => {
    if (container.classList.contains('hidden')) return;
    ptnMotion.scrollDirty = true;
    scheduleHomeFrame();
  }, { passive: true });

  const onViewportResize = () => {
    if (container.classList.contains('hidden') || ptnMotion.resizeRafId) return;
    ptnMotion.resizeRafId = requestAnimationFrame(() => {
      ptnMotion.resizeRafId = 0;
      updateTrackControls();
      syncHomeImmediate();
    });
  };

  window.addEventListener('resize', onViewportResize, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onViewportResize, { passive: true });
  }
}

export function setHomeHeroImage(url) {
  if (!url) return;
  homeUi.heroImage = url;

  const imgEl = dom.sharedImg || document.getElementById('hmSharedImg');
  if (imgEl) imgEl.setAttribute('href', url);

  if (!PTN_BG_IMAGE_1) {
    const ptnBgEl1 = dom.bgImg1 || document.getElementById('hmPtnBgImg1');
    if (ptnBgEl1) ptnBgEl1.src = url;
  }
}

export function initHomeModule({ onOpenNews, onSelectSubtest, onOpenTryout } = {}) {
  if (typeof onOpenNews === 'function') onOpenNewsFn = onOpenNews;
  if (typeof onSelectSubtest === 'function') onSelectSubtestFn = onSelectSubtest;
  if (typeof onOpenTryout === 'function') onOpenTryoutFn = onOpenTryout;
  const container = ensureHomeContainer();
  bindHomeEvents(container);
}

export function renderHomeView() {
  const container = ensureHomeContainer();
  if (!container) return;
  bindHomeEvents(container);

  if (!container.dataset.rendered) {
    container.innerHTML = buildHomeMarkup();
    container.dataset.rendered = '1';
    cacheHomeDom(container);
    attachPtnMediaGuards(container);
    setupNewsRevealObserver();
    setupHeroPauseObserver();
  } else {
    if (dom.root !== container) cacheHomeDom(container);
    if (dom.sharedImg && homeUi.heroImage) dom.sharedImg.setAttribute('href', homeUi.heroImage);
    requestAnimationFrame(updateTrackControls);
  }

  loadHomeNews(container, false);
  requestAnimationFrame(syncHomeImmediate);
}

export function leaveHomeView() {
  if (ptnMotion.rafId) {
    cancelAnimationFrame(ptnMotion.rafId);
    ptnMotion.rafId = 0;
  }

  const header = dom.mobileHeader || document.getElementById('mobileHeader');
  if (header) header.classList.remove('is-on-dark');
  paintCache.headerDark = false;

  if (dom.scrollCue) dom.scrollCue.classList.add('is-hidden');
  paintCache.cueHidden = true;

  if (dom.ptnSticky) dom.ptnSticky.style.visibility = 'hidden';
  paintCache.stickyVisible = false;
}