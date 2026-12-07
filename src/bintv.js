const { UA } = require('./util.js');

const MATCHES_URL = 'https://api.gvapi.cc/api/matches';
const TIMEOUT_MS = 9000;

function cleanText(s) {
  return String(s || '').replace(/[\r\n"]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function cleanCommaText(s) {
  return cleanText(s).replace(/,/g, ' ');
}

function sportLabel(sportId) {
  if (sportId === 1) return 'Football';
  if (sportId === 2) return 'Basketball';
  return 'Other';
}

function buildBinTvM3u(json) {
  const values = Object.values((json && json.data) || {});
  const matches = values.filter(
    (m) => m && typeof m === 'object' && Array.isArray(m.anchorAppointmentVoList) && Number(m.matchStatus || 0) < 8
  );

  matches.sort((a, b) => {
    const aLive = Number(a.matchStatus) >= 2 && Number(a.matchStatus) <= 7 ? 1 : 0;
    const bLive = Number(b.matchStatus) >= 2 && Number(b.matchStatus) <= 7 ? 1 : 0;
    if (aLive !== bLive) return bLive - aLive;
    return (Number(a.matchTime) || 0) - (Number(b.matchTime) || 0);
  });

  const lines = ['#EXTM3U'];

  for (const m of matches) {
    const status = Number(m.matchStatus) || 0;
    const isLive = status >= 2 && status <= 7;
    if (!isLive && status !== 1) continue;

    const anchors = [...m.anchorAppointmentVoList].sort(
      (a, b) => (Number(b && b.visitHistory) || 0) - (Number(a && a.visitHistory) || 0)
    );

    const urls = [];
    const seen = new Set();
    for (const a of anchors) {
      if (!a) continue;
      const candidates = [a.playStreamAddress2, a.playStreamAddress];
      const pick = candidates.find((u) => typeof u === 'string' && /\.m3u8(\?|$)/i.test(u));
      if (pick && !seen.has(pick)) {
        seen.add(pick);
        urls.push(pick);
        if (urls.length >= 2) break;
      }
    }
    if (!urls.length) continue;

    const home = cleanCommaText(m.homeTeamName || 'Home');
    const away = cleanCommaText(m.awayTeamName || 'Away');
    const comp = cleanCommaText(m.competitionName || '');
    const logo = cleanText(m.homeTeamLogo || m.competitionLogo || '');
    const group = `${isLive ? 'Live Sports' : 'Upcoming'} - ${sportLabel(Number(m.sportId))}`;
    const matchId = cleanText(m.matchId || 'm').replace(/[^a-z0-9_-]/gi, '');

    urls.forEach((streamUrl, idx) => {
      const title = `${isLive ? '[LIVE] ' : ''}${home} vs ${away}${comp ? ` (${comp})` : ''}${idx > 0 ? ' [Alt]' : ''}`;
      lines.push(`#EXTINF:-1 tvg-id="bintv-${matchId}-${idx}" tvg-logo="${logo}" group-title="${group}",${title}`);
      lines.push(streamUrl);
    });
  }

  return lines.join('\n') + '\n';
}

async function fetchBinTvM3u() {
  try {
    const res = await fetch(MATCHES_URL, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return '#EXTM3U\n';
    const json = await res.json();
    return buildBinTvM3u(json);
  } catch {
    return '#EXTM3U\n';
  }
}

module.exports = { buildBinTvM3u, fetchBinTvM3u };
