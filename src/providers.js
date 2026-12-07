const { UA, decodeEntities, formatBytes } = require('./util.js');

const TIMEOUT_MS = 9000;

async function fetchJson(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers || {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function parseSeaDex(json) {
  const items = (json && json.items) || [];
  const out = [];
  for (const entry of items) {
    const trs = (entry && entry.expand && entry.expand.trs) || [];
    for (const t of trs) {
      const hash = String(t.infoHash || '').trim();
      if (!/^[a-f0-9]{40}$/i.test(hash)) continue;
      const group = t.releaseGroup || 'SeaDex';
      const files = Array.isArray(t.files) ? t.files : [];
      const totalBytes = files.reduce((sum, f) => sum + (Number(f.length) || 0), 0);
      const flags = [];
      if (t.isBest) flags.push('Best');
      if (t.dualAudio) flags.push('Dual Audio');
      const label = `[${group}] ${flags.join(' • ') || 'Curated'} (${t.tracker || 'SeaDex'})`;
      out.push({
        source: 'SeaDex',
        title: label,
        infoHash: hash.toLowerCase(),
        seeders: t.isBest ? 999 : 500,
        size: formatBytes(totalBytes),
        isBest: Boolean(t.isBest),
        dualAudio: Boolean(t.dualAudio),
      });
    }
  }
  return out;
}

async function fetchSeaDex(anilistId) {
  if (!anilistId) return [];
  try {
    const j = await fetchJson(`https://releases.moe/api/collections/entries/records?filter=alID=${encodeURIComponent(anilistId)}&expand=trs`);
    return parseSeaDex(j);
  } catch {
    return [];
  }
}

function parseNekoBT(json) {
  const list = (json && json.data && (json.data.results || json.data)) || [];
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const r of list.slice(0, 15)) {
    const hash = String(r.infohash || r.info_hash || '').trim();
    if (!/^[a-f0-9]{40}$/i.test(hash)) continue;
    out.push({
      source: 'NekoBT',
      title: String(r.title || 'NekoBT Release').trim(),
      infoHash: hash.toLowerCase(),
      seeders: parseInt(r.seeders, 10) || 0,
      size: formatBytes(r.filesize),
      isBest: false,
      dualAudio: /dual[\s_-]?audio|multi[\s_-]?audio/i.test(r.title || ''),
    });
  }
  return out;
}

async function fetchNekoBT(query) {
  if (!query) return [];
  try {
    const j = await fetchJson(`https://nekobt.to/api/v1/torrents/search?query=${encodeURIComponent(query)}`);
    return parseNekoBT(j);
  } catch {
    return [];
  }
}

function parseNyaaRss(xml) {
  const items = [];
  for (const m of String(xml || '').matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const hash = (block.match(/<nyaa:infoHash>([a-f0-9]{40})<\/nyaa:infoHash>/i) || [])[1];
    if (!hash) continue;
    const title = decodeEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || 'Nyaa Release').trim();
    const seeders = parseInt((block.match(/<nyaa:seeders>(\d+)<\/nyaa:seeders>/i) || [])[1] || '0', 10);
    const size = decodeEntities((block.match(/<nyaa:size>([\s\S]*?)<\/nyaa:size>/i) || [])[1] || '').trim();
    items.push({
      source: 'Nyaa',
      title,
      infoHash: hash.toLowerCase(),
      seeders,
      size,
      isBest: false,
      dualAudio: /dual[\s_-]?audio/i.test(title),
    });
  }
  return items.slice(0, 15);
}

async function fetchNyaa(query) {
  if (!query) return [];
  try {
    const xml = await fetchText(`https://nyaa.si/?page=rss&c=1_2&q=${encodeURIComponent(query)}`);
    return parseNyaaRss(xml);
  } catch {
    return [];
  }
}

function parseKnaben(json) {
  const hits = (json && json.hits) || [];
  const out = [];
  for (const h of hits.slice(0, 20)) {
    const hash = String(h.hash || '').trim();
    if (!/^[a-f0-9]{40}$/i.test(hash)) continue;
    out.push({
      source: 'Knaben',
      title: String(h.title || 'Knaben Release').trim(),
      infoHash: hash.toLowerCase(),
      seeders: Number(h.seeders) || 0,
      size: formatBytes(h.bytes),
      isBest: false,
      dualAudio: /dual[\s_-]?audio/i.test(h.title || ''),
    });
  }
  return out;
}

async function fetchKnaben(query) {
  if (!query) return [];
  try {
    const j = await fetchJson('https://api.knaben.org/v1', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, size: 20, order_by: 'seeders' }),
    });
    return parseKnaben(j);
  } catch {
    return [];
  }
}

function parseEztv(json, season, episode) {
  const list = (json && json.torrents) || [];
  const out = [];
  const se = season ? String(Number(season)) : null;
  const ep = episode ? String(Number(episode)) : null;
  for (const t of list) {
    const hash = String(t.hash || '').trim();
    if (!/^[a-f0-9]{40}$/i.test(hash)) continue;
    if (se && ep && (String(Number(t.season)) !== se || String(Number(t.episode)) !== ep)) continue;
    out.push({
      source: 'EZTV',
      title: String(t.title || t.filename || 'EZTV Release').trim(),
      infoHash: hash.toLowerCase(),
      seeders: Number(t.seeds) || 0,
      size: formatBytes(t.size_bytes),
      isBest: false,
      dualAudio: false,
    });
  }
  return out.slice(0, 15);
}

async function fetchEztv(imdbId, season, episode) {
  const num = String(imdbId || '').replace(/^tt/i, '').replace(/^0+/, '');
  if (!num) return [];
  try {
    const j = await fetchJson(`https://eztvx.to/api/get-torrents?imdb_id=${encodeURIComponent(num)}&limit=50`);
    return parseEztv(j, season, episode);
  } catch {
    return [];
  }
}

async function fetchApiBay(imdbId) {
  if (!imdbId) return [];
  try {
    const list = await fetchJson(`https://apibay.org/q.php?q=${encodeURIComponent(imdbId)}`);
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const r of list.slice(0, 20)) {
      const hash = String(r.info_hash || '').trim();
      if (!/^[a-f0-9]{40}$/i.test(hash) || /^0+$/.test(hash)) continue;
      out.push({
        source: 'APIBay',
        title: String(r.name || 'APIBay Release').trim(),
        infoHash: hash.toLowerCase(),
        seeders: parseInt(r.seeders, 10) || 0,
        size: formatBytes(r.size),
        isBest: false,
        dualAudio: /dual[\s_-]?audio/i.test(r.name || ''),
      });
    }
    return out;
  } catch {
    return [];
  }
}

function parseLimeRss(xml) {
  const items = [];
  for (const m of String(xml || '').matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const block = m[1];
    const hash = (block.match(/<enclosure[^>]+url="[^"]*\/torrent\/([a-f0-9]{40})\.torrent/i) || block.match(/([a-f0-9]{40})/i) || [])[1];
    if (!hash) continue;
    const title = decodeEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || 'LimeTorrents Release').trim();
    const sizeBytes = (block.match(/<size>(\d+)<\/size>/i) || [])[1];
    const seeds = parseInt((block.match(/Seeds:\s*(\d+)/i) || [])[1] || '0', 10);
    items.push({
      source: 'LimeTorrents',
      title,
      infoHash: hash.toLowerCase(),
      seeders: seeds,
      size: formatBytes(sizeBytes),
      isBest: false,
      dualAudio: false,
    });
  }
  return items.slice(0, 15);
}

async function fetchLimeTorrents(query) {
  if (!query) return [];
  try {
    const xml = await fetchText(`https://www.limetorrents.fun/searchrss/${encodeURIComponent(query)}/`);
    return parseLimeRss(xml);
  } catch {
    return [];
  }
}

function parseAnimeToshoHtml(html) {
  const entries = String(html || '').split('<div class="home_list_entry');
  const out = [];
  for (let i = 1; i < entries.length && out.length < 15; i++) {
    const block = entries[i];
    const hash = (block.match(/magnet:\?xt=urn:btih:([a-f0-9]{40})/i) || [])[1];
    if (!hash) continue;
    const rawTitle = (
      block.match(/<div class="link">\s*<a[^>]*>([\s\S]*?)<\/a>/i) ||
      block.match(/<div class="link">[\s\S]*?title="([^"]+)"/i) ||
      []
    )[1];
    const title = decodeEntities((rawTitle || 'AnimeTosho Release').replace(/<[^>]+>/g, '')).trim();
    const size = decodeEntities((block.match(/<div class="size"[^>]*>([^<]+)<\/div>/i) || [])[1] || '').trim();
    const seedMatch = block.match(/Seeders:\s*(\d+)/i);
    const seeders = seedMatch ? parseInt(seedMatch[1], 10) : 15;
    out.push({
      source: 'AnimeTosho',
      title,
      infoHash: hash.toLowerCase(),
      seeders,
      size,
      isBest: false,
      dualAudio: /dual[\s_-]?audio|multi[\s_-]?audio/i.test(title),
    });
  }
  return out;
}

async function fetchAnimeTosho(query) {
  if (!query) return [];
  try {
    const html = await fetchText(`https://animetosho.net/search?q=${encodeURIComponent(query)}`);
    return parseAnimeToshoHtml(html);
  } catch {
    return [];
  }
}

module.exports = {
  parseSeaDex,
  parseNekoBT,
  parseNyaaRss,
  parseKnaben,
  parseEztv,
  parseLimeRss,
  parseAnimeToshoHtml,
  fetchSeaDex,
  fetchNekoBT,
  fetchNyaa,
  fetchKnaben,
  fetchEztv,
  fetchApiBay,
  fetchLimeTorrents,
  fetchAnimeTosho,
};
