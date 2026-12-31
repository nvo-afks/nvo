import fs from 'node:fs/promises';
import path from 'node:path';

const OUTPUT_PATH = path.resolve('data/news.json');
const MAX_ITEMS_PER_CATEGORY = 80;
const MAX_AGE_DAYS = 60;

// Atur kategori dan kata kunci RSS di sini
const CATEGORIES = [
  {
    id: 'utbk',
    label: 'UTBK & SNBT',
    query: 'UTBK OR SNBT OR SNPMB'
  },
  {
    id: 'ptn',
    label: 'PTN & Jurusan',
    query: 'IPB OR "Sains Data" OR "SNBP" OR "Seleksi PTN"'
  }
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

function decodeEntities(str = '') {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(re);
  return match ? decodeEntities(match[1]) : '';
}

function parseRssItems(xml, categoryId) {
  const items = [];
  const itemMatches = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

  for (const raw of itemMatches) {
    const rawTitle = extractTag(raw, 'title');
    const link = extractTag(raw, 'link');
    const guid = extractTag(raw, 'guid') || link;
    const pubDateStr = extractTag(raw, 'pubDate');
    const source = extractTag(raw, 'source') || 'Berita';

    if (!rawTitle || !link) continue;

    // Bersihkan akhiran " - Nama Media" bawaan Google News agar judul lebih rapi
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
      publishedAt
    });
  }
  return items;
}

function normalizeTitleKey(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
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
  const fetchedItems = [];

  for (const cat of CATEGORIES) {
    const url = buildGoogleNewsRssUrl(cat.query);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NVO-NewsBot/1.0)' }
      });
      if (!res.ok) {
        console.warn(`[${cat.id}] HTTP ${res.status}`);
        continue;
      }
      const xml = await res.text();
      fetchedItems.push(...parseRssItems(xml, cat.id));
    } catch (err) {
      console.warn(`[${cat.id}] Gagal fetch:`, err.message);
    }
  }

  // Merge berita lama + baru tanpa duplikat per kategori
  const cutoffMs = Date.now() - MAX_AGE_DAYS * 86400000;
  const mergedByCategory = new Map();
  CATEGORIES.forEach(c => mergedByCategory.set(c.id, new Map()));

  // Masukkan berita baru dulu, lalu berita lama (agar metadata terbaru diprioritaskan)
  for (const item of [...fetchedItems, ...existingItems]) {
    const catMap = mergedByCategory.get(item.category);
    if (!catMap) continue;
    const pubMs = Date.parse(item.publishedAt);
    if (!Number.isNaN(pubMs) && pubMs < cutoffMs) continue;

    const dedupKey = `${item.category}::${normalizeTitleKey(item.title)}`;
    if (!catMap.has(dedupKey)) {
      catMap.set(dedupKey, item);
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

  const payload = {
    updatedAt: new Date().toISOString(),
    categories: CATEGORIES.map(({ id, label }) => ({ id, label })),
    items: finalItems
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Selesai: ${finalItems.length} berita tersimpan di data/news.json`);
}

main();