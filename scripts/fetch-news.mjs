import fs from 'node:fs/promises';
import path from 'node:path';

const OUTPUT_PATH = path.resolve('data/news.json');
const MAX_ITEMS_PER_CATEGORY = 120;
const MAX_AGE_DAYS = 30;
const FETCH_TIMEOUT_MS = 10000;

const CATEGORIES = [
  {
    id: 'utbk-snbt',
    label: 'UTBK / SNBT',
    query: 'UTBK OR SNBT OR "UTBK-SNBT"',
    pattern: /\b(utbk|snbt|utbk-snbt)\b/i
  },
  {
    id: 'snpmb',
    label: 'SNPMB',
    query: 'SNPMB OR "Seleksi Nasional Penerimaan Mahasiswa Baru"',
    pattern: /\b(snpmb|snbp|seleksi nasional penerimaan mahasiswa baru)\b/i
  }
];

const DIRECT_FEEDS = [
  { name: 'Antara News', url: 'https://www.antaranews.com/rss/terkini.xml' },
  { name: 'Antara Humaniora', url: 'https://www.antaranews.com/rss/humaniora.xml' },
  { name: 'Detik Edu', url: 'https://rss.detik.com/index.php/edu' },
  { name: 'CNN Indonesia', url: 'https://www.cnnindonesia.com/nasional/rss' },
  { name: 'Sindonews Edukasi', url: 'https://edukasi.sindonews.com/rss' },
  { name: 'Tempo Nasional', url: 'https://rss.tempo.co/nasional' },
  { name: 'Detik Edu', url: 'https://www.detik.com/edu/rss' },
  { name: 'Sindonews Edukasi', url: 'https://edukasi.sindonews.com/rss' },
  { name: 'Republika Pendidikan', url: 'https://www.republika.co.id/rss/pendidikan/' },
  { name: 'Okezone Kampus', url: 'https://sindikasi.okezone.com/index.php/kampus/RSS2.0' },
  { name: 'Antara Humaniora', url: 'https://www.antaranews.com/rss/humaniora.xml' },
  { name: 'Detik News', url: 'https://news.detik.com/rss' },
  { name: 'Liputan6', url: 'https://feed.liputan6.com/rss/news' },
  { name: 'Republika Nasional', url: 'https://www.republika.co.id/rss/nasional/' },
  { name: 'Sindonews Nasional', url: 'https://nasional.sindonews.com/rss' },
  { name: 'Kumparan', url: 'https://lapi.kumparan.com/v2.0/rss/' },
  { name: 'Tirto', url: 'https://tirto.id/sitemap/r/google-discover' },
  { name: 'Tribunnews', url: 'https://www.tribunnews.com/rss' },
  { name: 'Media Indonesia', url: 'https://mediaindonesia.com/feed' },
  { name: 'JawaPos', url: 'https://www.jawapos.com/rss/nasional' },
  { name: 'JPNN', url: 'https://www.jpnn.com/index.php?mib=rss' },
  { name: 'VIVA', url: 'https://www.viva.co.id/get/all' },
  { name: 'CNBC Indonesia', url: 'https://www.cnbcindonesia.com/news/rss' }
];

function buildGoogleNewsRssUrl(query) {
  const params = new URLSearchParams({
    q: query,
    hl: 'id',
    gl: 'ID',
    ceid: 'ID:id'
  });
  return `https://news.google.com/rss/search?${params.toString()}`;
}

function unwrapCdata(str = '') {
  return str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

function decodeHtmlEntities(str = '') {
  return str
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'|'/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(str = '') {
  return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractRawTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(re);
  return match ? unwrapCdata(match[1]).trim() : '';
}

function extractTextTag(block, tag) {
  return stripTags(decodeHtmlEntities(extractRawTag(block, tag)));
}

function cleanImageUrl(url = '') {
  const cleaned = decodeHtmlEntities(url).trim();
  if (!/^https?:\/\//i.test(cleaned)) return '';
  return cleaned;
}

function extractImageFromItem(rawItem) {
  // 1. Cek <media:content> atau <media:thumbnail>
  const mediaMatch = rawItem.match(/<media:(?:content|thumbnail)\b[^>]*\burl=["']([^"']+)["']/i);
  if (mediaMatch) {
    const url = cleanImageUrl(mediaMatch[1]);
    if (url) return url;
  }

  // 2. Cek <enclosure url="..."> (abaikan audio/video)
  const encTagMatch = rawItem.match(/<enclosure\b[^>]*>/i);
  if (encTagMatch) {
    const tag = encTagMatch[0];
    const isNonImage = /\btype=["'](?:audio|video)\//i.test(tag);
    if (!isNonImage) {
      const urlMatch = tag.match(/\burl=["']([^"']+)["']/i);
      if (urlMatch) {
        const url = cleanImageUrl(urlMatch[1]);
        if (url) return url;
      }
    }
  }

  // 3. Cek <img src="..."> di dalam <content:encoded> atau <description>
  const htmlCandidates = [
    extractRawTag(rawItem, 'content:encoded'),
    extractRawTag(rawItem, 'description')
  ];
  for (const rawHtml of htmlCandidates) {
    if (!rawHtml) continue;
    const decoded = decodeHtmlEntities(rawHtml);
    const imgMatch = decoded.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
    if (imgMatch) {
      const url = cleanImageUrl(imgMatch[1]);
      if (url) return url;
    }
  }

  return '';
}

function parseGoogleNewsRss(xml, categoryId) {
  const items = [];
  const itemMatches = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];

  for (const raw of itemMatches) {
    const rawTitle = extractTextTag(raw, 'title');
    const link = extractTextTag(raw, 'link');
    const guid = extractTextTag(raw, 'guid') || link;
    const pubDateStr = extractTextTag(raw, 'pubDate');
    const source = extractTextTag(raw, 'source') || 'Berita';

    if (!rawTitle || !link) continue;

    const suffix = ` - ${source}`;
    const title = rawTitle.endsWith(suffix)
      ? rawTitle.slice(0, -suffix.length).trim()
      : rawTitle;

    const ts = Date.parse(pubDateStr);
    const publishedAt = Number.isNaN(ts) ? new Date().toISOString() : new Date(ts).toISOString();

    items.push({
      id: guid,
      category: categoryId,
      title,
      source,
      link,
      image: '',
      publishedAt
    });
  }
  return items;
}

function parseDirectFeedRss(xml, feedName) {
  const matchedItems = [];
  const itemMatches = xml.match(/<item\b[^>]*>[\s\S]*?<\/item>/gi) || [];

  for (const raw of itemMatches) {
    const title = extractTextTag(raw, 'title');
    const link = extractTextTag(raw, 'link');
    const guid = extractTextTag(raw, 'guid') || link;
    const pubDateStr = extractTextTag(raw, 'pubDate');
    const description = extractTextTag(raw, 'description');

    if (!title || !link) continue;

    const searchableText = `${title} ${description}`;
    const image = extractImageFromItem(raw);
    const ts = Date.parse(pubDateStr);
    const publishedAt = Number.isNaN(ts) ? new Date().toISOString() : new Date(ts).toISOString();

    for (const cat of CATEGORIES) {
      if (cat.pattern.test(searchableText)) {
        matchedItems.push({
          id: guid,
          category: cat.id,
          title,
          source: feedName,
          link,
          image,
          publishedAt
        });
      }
    }
  }
  return matchedItems;
}

function normalizeTitleKey(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NVO-NewsBot/1.0)' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function readExistingData() {
  try {
    const raw = await fs.readFile(OUTPUT_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.items) ? parsed.items : [];
  } catch {
    return [];
  }
}

async function main() {
  const existingItems = await readExistingData();
  const directItems = [];
  const googleItems = [];

  // 1. Tarik RSS langsung media (paralel, gagal 1 media tidak menghentikan lainnya)
  await Promise.all(DIRECT_FEEDS.map(async (feed) => {
    try {
      const xml = await fetchText(feed.url);
      const found = parseDirectFeedRss(xml, feed.name);
      directItems.push(...found);
      console.log(`[Direct: ${feed.name}] ${found.length} berita cocok`);
    } catch (err) {
      console.warn(`[Direct: ${feed.name}] Gagal fetch:`, err.message);
    }
  }));

  // 2. Tarik Google News RSS sebagai pelengkap cakupan
  await Promise.all(CATEGORIES.map(async (cat) => {
    try {
      const xml = await fetchText(buildGoogleNewsRssUrl(cat.query));
      const found = parseGoogleNewsRss(xml, cat.id);
      googleItems.push(...found);
      console.log(`[Google News: ${cat.id}] ${found.length} berita`);
    } catch (err) {
      console.warn(`[Google News: ${cat.id}] Gagal fetch:`, err.message);
    }
  }));

  // 3. Merge dengan prioritas: Direct RSS (punya gambar) > Google News > Data lama
  const cutoffMs = Date.now() - MAX_AGE_DAYS * 86400000;
  const mergedByCategory = new Map();
  CATEGORIES.forEach(c => mergedByCategory.set(c.id, new Map()));

  for (const item of [...directItems, ...googleItems, ...existingItems]) {
    const catMap = mergedByCategory.get(item.category);
    if (!catMap) continue;
    const pubMs = Date.parse(item.publishedAt);
    if (!Number.isNaN(pubMs) && pubMs < cutoffMs) continue;

    const dedupKey = `${item.category}::${normalizeTitleKey(item.title)}`;
    if (!catMap.has(dedupKey)) {
      catMap.set(dedupKey, {
        ...item,
        image: item.image || ''
      });
    } else {
      // Lengkapi gambar/link langsung jika entri sebelumnya belum punya gambar
      const cur = catMap.get(dedupKey);
      if (!cur.image && item.image) {
        cur.image = item.image;
        if (cur.link.includes('news.google.com') && !item.link.includes('news.google.com')) {
          cur.link = item.link;
        }
      }
    }
  }

  const finalItems = [];
  for (const cat of CATEGORIES) {
    const list = Array.from(mergedByCategory.get(cat.id).values())
      .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
      .slice(0, MAX_ITEMS_PER_CATEGORY);
    finalItems.push(...list);
  }

  finalItems.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));

  const withImageCount = finalItems.filter(i => i.image).length;
  const payload = {
    updatedAt: new Date().toISOString(),
    categories: CATEGORIES.map(({ id, label }) => ({ id, label })),
    items: finalItems
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Selesai: ${finalItems.length} berita tersimpan (${withImageCount} bergambar).`);
}

main();