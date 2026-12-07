const manifest = require('./manifest.js');
const { pad2, parseStreamId, matchesEpisode, dedupeAndSort } = require('./util.js');
const { resolveMedia } = require('./resolve.js');
const providers = require('./providers.js');
const { fetchBinTvM3u } = require('./bintv.js');

async function getStreamsForRequest(type, rawId) {
  const parsed = parseStreamId(type, rawId);
  const media = await resolveMedia(type, parsed);
  const { title, romaji, year, imdbId, anilistId, isAnime, season, episode } = media;

  const jobs = [];
  if (isAnime) {
    const qPrimary = title || romaji;
    const qEp = qPrimary && episode ? `${qPrimary} ${pad2(episode)}` : qPrimary;
    if (anilistId) jobs.push(providers.fetchSeaDex(anilistId));
    if (qPrimary) {
      jobs.push(providers.fetchNekoBT(qPrimary));
      jobs.push(providers.fetchNyaa(qEp || qPrimary));
      jobs.push(providers.fetchAnimeTosho(qEp || qPrimary));
      if (romaji && romaji !== qPrimary) jobs.push(providers.fetchNyaa(episode ? `${romaji} ${pad2(episode)}` : romaji));
      jobs.push(providers.fetchKnaben(qEp || qPrimary));
    }
    if (imdbId) jobs.push(providers.fetchApiBay(imdbId));
  } else if (type === 'series' && season && episode) {
    const seTag = `S${pad2(season)}E${pad2(episode)}`;
    const q = title ? `${title} ${seTag}` : '';
    if (imdbId) {
      jobs.push(providers.fetchEztv(imdbId, season, episode));
      jobs.push(providers.fetchApiBay(imdbId));
    }
    if (q) {
      jobs.push(providers.fetchKnaben(q));
      jobs.push(providers.fetchLimeTorrents(q));
    }
  } else {
    const q = [title, year].filter(Boolean).join(' ').trim();
    if (imdbId) jobs.push(providers.fetchApiBay(imdbId));
    if (q) {
      jobs.push(providers.fetchKnaben(q));
      jobs.push(providers.fetchLimeTorrents(q));
    }
  }

  const results = (await Promise.all(jobs)).flat();
  const filtered = episode
    ? results.filter((item) => item.isBest || item.source === 'SeaDex' || matchesEpisode(item.title, season, episode, isAnime))
    : results;

  return dedupeAndSort(filtered);
}

async function handleRequest(rawUrl) {
  const clean = String(rawUrl || '/').split('?')[0];
  if (clean === '/' || clean === '/manifest.json') {
    return { status: 200, body: manifest };
  }

  if (clean === '/bintv.m3u' || clean === '/bintv.m3u8') {
    return {
      status: 200,
      contentType: 'audio/x-mpegurl; charset=utf-8',
      cacheControl: 'public, max-age=60',
      body: await fetchBinTvM3u(),
    };
  }

  const m = clean.match(/^\/stream\/([^/]+)\/([^/]+)\.json$/);
  if (m) {
    try {
      const streams = await getStreamsForRequest(decodeURIComponent(m[1]), m[2]);
      return { status: 200, body: { streams } };
    } catch {
      return { status: 200, body: { streams: [] } };
    }
  }

  return { status: 404, body: { error: 'Not found' } };
}

module.exports = { handleRequest, getStreamsForRequest };
