const test = require('node:test');
const assert = require('node:assert');

const util = require('../src/util.js');
const providers = require('../src/providers.js');
const { handleRequest } = require('../src/router.js');

test('parseStreamId handles imdb, mal, kitsu, anilist with/without episode', () => {
  assert.deepStrictEqual(util.parseStreamId('movie', 'tt0468569'), {
    prefix: 'tt', baseId: 'tt0468569', imdbId: 'tt0468569', malId: null, kitsuId: null, anilistId: null, season: null, episode: null,
  });
  assert.deepStrictEqual(util.parseStreamId('series', 'tt0903747:2:5'), {
    prefix: 'tt', baseId: 'tt0903747', imdbId: 'tt0903747', malId: null, kitsuId: null, anilistId: null, season: 2, episode: 5,
  });
  assert.deepStrictEqual(util.parseStreamId('series', 'mal%3A52991%3A3'), {
    prefix: 'mal:', baseId: 'mal:52991', imdbId: null, malId: 52991, kitsuId: null, anilistId: null, season: 1, episode: 3,
  });
  assert.deepStrictEqual(util.parseStreamId('anime', 'anilist:154587'), {
    prefix: 'anilist:', baseId: 'anilist:154587', imdbId: null, malId: null, kitsuId: null, anilistId: 154587, season: null, episode: null,
  });
});

test('matchesEpisode matches exact SxxEyy, anime numbering, and rejects wrong episode', () => {
  assert.strictEqual(util.matchesEpisode('Breaking.Bad.S01E01.1080p.mkv', 1, 1, false), true);
  assert.strictEqual(util.matchesEpisode('Breaking.Bad.S01E02.1080p.mkv', 1, 1, false), false);
  assert.strictEqual(util.matchesEpisode('Breaking Bad Season 1 Complete', 1, 5, false), true);
  assert.strictEqual(util.matchesEpisode('[SubsPlease] Sousou no Frieren - 01 (1080p) [ABC].mkv', 1, 1, true), true);
  assert.strictEqual(util.matchesEpisode('[Judas] Frieren 01-28 Batch', 1, 12, true), true);
});

test('dedupeAndSort merges duplicate hashes and puts SeaDex Best first', () => {
  const h1 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  const h2 = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const h3 = 'cccccccccccccccccccccccccccccccccccccccc';
  const streams = util.dedupeAndSort([
    { source: 'APIBay', title: 'Movie 2160p x265', infoHash: h2, seeders: 200, size: '8.00 GB' },
    { source: 'Knaben', title: 'Movie 2160p x265 HDR', infoHash: h2, seeders: 350, size: '8.00 GB' },
    { source: 'LimeTorrents', title: 'Movie 720p', infoHash: h3, seeders: 900, size: '1.20 GB' },
    { source: 'SeaDex', title: '[PMR] Best (Nyaa)', infoHash: h1, seeders: 999, isBest: true, dualAudio: true },
  ]);
  assert.strictEqual(streams.length, 3);
  assert.strictEqual(streams[0].infoHash, h1);
  assert.ok(streams[0].name.includes('SeaDex Best'));
  assert.strictEqual(streams[1].infoHash, h2);
  assert.ok(streams[1].title.includes('S:350'));
  assert.ok(streams[1].title.includes('APIBay+Knaben'));
  assert.strictEqual(streams[2].infoHash, h3);
});

test('providers parse SeaDex, NekoBT, Nyaa RSS, Knaben, EZTV, and LimeTorrents RSS', () => {
  const sd = providers.parseSeaDex({
    items: [{ expand: { trs: [{ releaseGroup: 'PMR', infoHash: '143ed15e5e3df072ae91adaeb149973a887590dd', isBest: true, dualAudio: true, tracker: 'Nyaa', files: [{ length: 1073741824 }] }] } }],
  });
  assert.strictEqual(sd.length, 1);
  assert.strictEqual(sd[0].isBest, true);
  assert.strictEqual(sd[0].size, '1.00 GB');

  const nb = providers.parseNekoBT({
    data: { results: [{ title: '[Group] Frieren 1080p Multi-Audio', infohash: '07a748304e430ed0367e293cab7c3f0d8d89175e', seeders: '42', filesize: '2147483648' }] },
  });
  assert.strictEqual(nb.length, 1);
  assert.strictEqual(nb[0].seeders, 42);
  assert.strictEqual(nb[0].dualAudio, true);

  const ny = providers.parseNyaaRss(`
    <rss><channel><item>
      <title>[SubsPlease] Frieren - 01 (1080p)</title>
      <nyaa:seeders>120</nyaa:seeders>
      <nyaa:size>1.4 GiB</nyaa:size>
      <nyaa:infoHash>bc2d166b24839e28d0ac6b53d55e7511c7abbf17</nyaa:infoHash>
    </item></channel></rss>
  `);
  assert.strictEqual(ny.length, 1);
  assert.strictEqual(ny[0].seeders, 120);

  const lr = providers.parseLimeRss(`
    <rss><channel><item>
      <title>Sample 2160p</title>
      <size>10737418240</size>
      <description>Seeds: 14 , Leechers 2</description>
      <enclosure url="https://itorrents.net/torrent/CF47416CF557A1456E1EF6284CF83F9BCB6081A4.torrent?title=x" />
    </item></channel></rss>
  `);
  assert.strictEqual(lr.length, 1);
  assert.strictEqual(lr[0].infoHash, 'cf47416cf557a1456e1ef6284cf83f9bcb6081a4');
  assert.strictEqual(lr[0].seeders, 14);
});

test('parseAnimeToshoHtml extracts hash, title, size, dualAudio', () => {
  const at = providers.parseAnimeToshoHtml(`
    <div class="home_list_entry">
      <div class="size" title="Total">7.84 GiB</div>
      <div class="link"><a href="/view/1">[BlackRabbit] Frieren S01 [1080p][Dual Audio]</a></div>
      <div class="links">
        <a href="magnet:?xt=urn:btih:05bd3a45348e1338117e89cf1e25fd76b7a30de3&amp;dn=x">Magnet</a>
      </div>
    </div>
  `);
  assert.strictEqual(at.length, 1);
  assert.strictEqual(at[0].source, 'AnimeTosho');
  assert.strictEqual(at[0].infoHash, '05bd3a45348e1338117e89cf1e25fd76b7a30de3');
  assert.strictEqual(at[0].size, '7.84 GiB');
  assert.strictEqual(at[0].dualAudio, true);
});

test('router serves manifest and 404', async () => {
  const m = await handleRequest('/manifest.json');
  assert.strictEqual(m.status, 200);
  assert.strictEqual(m.body.id, 'com.sadmanhadi.fmhytorrents');
  const nf = await handleRequest('/unknown/path');
  assert.strictEqual(nf.status, 404);
});
