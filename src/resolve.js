const { UA } = require('./util.js');

const FRIBB_URL = 'https://raw.githubusercontent.com/Fribb/anime-list/master/anime-list-mini.json';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

let fribbCache = null;
let fribbFetchedAt = 0;

function extractImdb(entry) {
  const raw = entry && entry.imdb_id;
  if (Array.isArray(raw)) return raw.find((x) => typeof x === 'string' && x.startsWith('tt')) || null;
  if (typeof raw === 'string' && raw.startsWith('tt')) return raw;
  return null;
}

async function getFribbIndex() {
  if (fribbCache && (Date.now() - fribbFetchedAt < CACHE_TTL_MS)) return fribbCache;
  try {
    const res = await fetch(FRIBB_URL, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return fribbCache;
    const list = await res.json();
    const byImdb = new Map();
    const byMal = new Map();
    const byKitsu = new Map();
    const byAnilist = new Map();
    for (const item of list) {
      const imdb = extractImdb(item);
      if (imdb && !byImdb.has(imdb)) byImdb.set(imdb, item);
      if (item.mal_id && !byMal.has(item.mal_id)) byMal.set(item.mal_id, item);
      if (item.kitsu_id && !byKitsu.has(item.kitsu_id)) byKitsu.set(item.kitsu_id, item);
      if (item.anilist_id && !byAnilist.has(item.anilist_id)) byAnilist.set(item.anilist_id, item);
    }
    fribbCache = { byImdb, byMal, byKitsu, byAnilist };
    fribbFetchedAt = Date.now();
  } catch {
    // Keep previous cache if present
  }
  return fribbCache;
}

async function fetchCinemeta(type, imdbId) {
  const cType = type === 'movie' ? 'movie' : 'series';
  try {
    const res = await fetch(`https://v3-cinemeta.strem.io/meta/${cType}/${imdbId}.json`, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const j = await res.json();
    const m = j && j.meta;
    if (!m || !m.name) return null;
    const ym = String(m.releaseInfo || m.year || '').match(/\d{4}/);
    return { title: m.name, year: ym ? ym[0] : '' };
  } catch {
    return null;
  }
}

async function fetchAniList(anilistId, malId) {
  const varDef = anilistId ? '$id: Int' : '$mal: Int';
  const filterArg = anilistId ? 'id: $id, type: ANIME' : 'idMal: $mal, type: ANIME';
  const query = `query (${varDef}) { Media(${filterArg}) { id idMal seasonYear format title { english romaji } } }`;
  const variables = anilistId ? { id: anilistId } : { mal: malId };
  try {
    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const j = await res.json();
    const m = j && j.data && j.data.Media;
    if (!m) return null;
    return {
      anilistId: m.id || anilistId || null,
      malId: m.idMal || malId || null,
      title: (m.title && (m.title.english || m.title.romaji)) || '',
      romaji: (m.title && m.title.romaji) || '',
      year: m.seasonYear ? String(m.seasonYear) : '',
      isMovie: m.format === 'MOVIE',
    };
  } catch {
    return null;
  }
}

async function resolveMedia(type, parsed) {
  const idx = await getFribbIndex();
  let entry = null;
  if (idx) {
    if (parsed.anilistId) entry = idx.byAnilist.get(parsed.anilistId);
    else if (parsed.malId) entry = idx.byMal.get(parsed.malId);
    else if (parsed.kitsuId) entry = idx.byKitsu.get(parsed.kitsuId);
    else if (parsed.imdbId) entry = idx.byImdb.get(parsed.imdbId);
  }

  const anilistId = parsed.anilistId || (entry && entry.anilist_id) || null;
  const malId = parsed.malId || (entry && entry.mal_id) || null;
  const imdbId = parsed.imdbId || extractImdb(entry) || null;
  const isAnime = type === 'anime' || Boolean(parsed.malId || parsed.kitsuId || parsed.anilistId || entry);

  const [cine, ani] = await Promise.all([
    imdbId ? fetchCinemeta(type, imdbId) : null,
    isAnime && (anilistId || malId) ? fetchAniList(anilistId, malId) : null,
  ]);

  const title = (ani && (ani.title || ani.romaji)) || (cine && cine.title) || '';
  const romaji = (ani && ani.romaji) || '';
  const year = (cine && cine.year) || (ani && ani.year) || '';

  return {
    title,
    romaji: romaji && romaji !== title ? romaji : '',
    year,
    imdbId,
    malId: (ani && ani.malId) || malId,
    anilistId: (ani && ani.anilistId) || anilistId,
    isAnime,
    season: parsed.season,
    episode: parsed.episode,
  };
}

module.exports = { getFribbIndex, fetchCinemeta, fetchAniList, resolveMedia };
