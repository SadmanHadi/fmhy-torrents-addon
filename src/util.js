const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const Q_RANK = { '2160p': 4, '1080p': 3, '720p': 2, '480p': 1, SD: 0 };

const TRACKERS = [
  'tracker:udp://tracker.opentrackr.org:1337/announce',
  'tracker:udp://open.stealth.si:80/announce',
  'tracker:udp://tracker.torrent.eu.org:451/announce',
  'tracker:udp://tracker.bittor.pw:1337/announce',
  'tracker:udp://explodie.org:6969/announce',
  'tracker:http://nyaa.tracker.wf:7777/announce',
];

function decodeEntities(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)));
}

function formatBytes(n) {
  const b = Number(n);
  if (!Number.isFinite(b) || b <= 0) return '';
  if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
  return Math.round(b / 1048576) + ' MB';
}

function parseQuality(str) {
  const s = String(str || '');
  if (/2160p|4k|uhd/i.test(s)) return '2160p';
  if (/1080p|fhd|1920x1080/i.test(s)) return '1080p';
  if (/720p|1280x720/i.test(s)) return '720p';
  if (/480p/i.test(s)) return '480p';
  return 'SD';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function parseStreamId(type, rawId) {
  const decoded = decodeURIComponent(String(rawId || '')).trim();
  const parts = decoded.split(':');
  const out = {
    prefix: '',
    baseId: decoded,
    imdbId: null,
    malId: null,
    kitsuId: null,
    anilistId: null,
    season: null,
    episode: null,
  };

  if (/^tt\d+$/i.test(parts[0])) {
    out.prefix = 'tt';
    out.imdbId = parts[0];
    out.baseId = parts[0];
    if (parts[1]) out.season = parseInt(parts[1], 10) || null;
    if (parts[2]) out.episode = parseInt(parts[2], 10) || null;
  } else if (/^(mal|kitsu|anilist)$/i.test(parts[0]) && parts[1]) {
    const p = parts[0].toLowerCase();
    const num = parseInt(parts[1], 10) || null;
    out.prefix = p + ':';
    out.baseId = `${p}:${num}`;
    if (p === 'mal') out.malId = num;
    if (p === 'kitsu') out.kitsuId = num;
    if (p === 'anilist') out.anilistId = num;
    if (parts.length >= 4) {
      out.season = parseInt(parts[2], 10) || null;
      out.episode = parseInt(parts[3], 10) || null;
    } else if (parts[2]) {
      out.season = 1;
      out.episode = parseInt(parts[2], 10) || null;
    }
  }
  return out;
}

function matchesEpisode(title, season, episode, isAnime = false) {
  const s = String(title || '');
  const ep = Number(episode);
  const se = Number(season) || 1;
  if (!ep) return true;

  const seRegex = new RegExp(`S0*${se}[.\\s_-]*E0*${ep}(?!\\d)|\\b${se}x0*${ep}(?!\\d)`, 'i');
  if (seRegex.test(s)) return true;

  // Reject clear mismatches to another episode in the same title if another SxxEyy is present
  if (/S\d+E\d+/i.test(s) || /\b\d+x\d+\b/i.test(s)) return false;

  // Accept season packs (matching season or complete pack)
  const packRegex = new RegExp(`(?:\\bS0*${se}\\b(?!E)|Season\\s*0*${se}\\b|Complete\\s+Series|Batch)`, 'i');
  if (packRegex.test(s)) return true;

  if (isAnime) {
    const animeEpRegex = new RegExp(`(?:\\s-\\s|\\bE(?:P)?\\s*)0*${ep}(?:v\\d)?(?:\\s|\\[|\\(|\\.|\\b)`, 'i');
    if (animeEpRegex.test(s)) return true;
    const rangeMatch = s.match(/(?:^|[\s\[(|])0*(\d{1,3})\s*[-~]\s*0*(\d{1,3})(?:[\s\])|]|$)/);
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1], 10);
      const end = parseInt(rangeMatch[2], 10);
      if (ep >= start && ep <= end) return true;
    }
  }
  return false;
}

function dedupeAndSort(items) {
  const byHash = new Map();
  for (const it of items) {
    const hash = String(it && it.infoHash ? it.infoHash : '').trim().toLowerCase();
    if (!/^[a-f0-9]{40}$/.test(hash)) continue;
    const seeders = Number(it.seeders) || 0;
    const quality = parseQuality(it.title);
    const existing = byHash.get(hash);
    if (existing) {
      if (it.source && !existing.sourcesList.includes(it.source)) {
        existing.sourcesList.push(it.source);
      }
      if (seeders > existing.seeders) existing.seeders = seeders;
      if (!existing.size && it.size) existing.size = it.size;
      if (it.isBest) existing.isBest = true;
      if (it.dualAudio) existing.dualAudio = true;
      if ((it.title || '').length > existing.title.length) {
        existing.title = it.title;
        existing.quality = parseQuality(it.title);
      }
    } else {
      byHash.set(hash, {
        infoHash: hash,
        title: String(it.title || 'Torrent').trim(),
        quality,
        seeders,
        size: String(it.size || '').trim(),
        isBest: Boolean(it.isBest),
        dualAudio: Boolean(it.dualAudio),
        sourcesList: it.source ? [it.source] : [],
      });
    }
  }

  const list = [...byHash.values()];
  list.sort((a, b) => {
    if (a.isBest !== b.isBest) return a.isBest ? -1 : 1;
    const qd = (Q_RANK[b.quality] || 0) - (Q_RANK[a.quality] || 0);
    if (qd !== 0) return qd;
    return b.seeders - a.seeders;
  });

  return list.slice(0, 25).map((item) => {
    const srcLabel = item.sourcesList.join('+');
    const tags = [item.isBest ? 'SeaDex Best' : srcLabel];
    if (item.dualAudio) tags.push('Dual');
    const metaParts = [];
    if (item.size) metaParts.push(item.size);
    if (item.seeders > 0) metaParts.push(`S:${item.seeders}`);
    metaParts.push(srcLabel || 'P2P');

    return {
      name: `FMHY ${item.quality}\n${tags.filter(Boolean).join(' • ')}`,
      title: `${item.title}\n${metaParts.join(' | ')}`,
      infoHash: item.infoHash,
      sources: TRACKERS,
      behaviorHints: { bingeGroup: `fmhy-${srcLabel || 'p2p'}-${item.quality}` },
    };
  });
}

module.exports = {
  UA,
  Q_RANK,
  TRACKERS,
  decodeEntities,
  formatBytes,
  parseQuality,
  pad2,
  parseStreamId,
  matchesEpisode,
  dedupeAndSort,
};
