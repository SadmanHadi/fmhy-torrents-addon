const assert = require('node:assert');
const { handleRequest } = require('../src/router.js');

(async () => {
  const m = await handleRequest('/manifest.json');
  assert.strictEqual(m.status, 200);
  console.log('Manifest OK:', m.body.name, m.body.version);

  const cases = [
    ['Movie (Dark Knight)', '/stream/movie/tt0468569.json', 5],
    ['TV (Breaking Bad S1E1)', '/stream/series/tt0903747:1:1.json', 3],
    ['Anime (Frieren Ep 1)', '/stream/series/mal%3A52991%3A1.json', 5],
  ];

  for (const [label, path, minCount] of cases) {
    const res = await handleRequest(path);
    assert.strictEqual(res.status, 200);
    const streams = (res.body && res.body.streams) || [];
    assert.ok(streams.length >= minCount, `${label} expected >=${minCount} streams, got ${streams.length}`);
    for (const s of streams) {
      assert.match(s.infoHash, /^[a-f0-9]{40}$/, `Invalid hash on ${label}`);
    }
    const sourcesSeen = [...new Set(streams.map((s) => s.title.split('|').pop().trim()))];
    console.log(`OK ${label.padEnd(24)} | streams=${String(streams.length).padEnd(2)} | sources=${sourcesSeen.join(', ')}`);
  }
  console.log('ALL FMHY TORRENTS LIVE CHECKS PASSED');
})();
