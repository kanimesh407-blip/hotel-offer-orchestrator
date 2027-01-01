const { test } = require('node:test');
const assert = require('node:assert/strict');
const base = process.env.BASE_URL || 'http://127.0.0.1:3000';
const get = (path) => fetch(base + path, { signal: AbortSignal.timeout(30000) });
const search = (query) => get('/api/hotels?' + query);
const scenario = process.env.SCENARIO || 'normal';
if (scenario === 'normal') {
  test('both supplier endpoints and probe', async () => {
    assert.deepEqual((await (await get('/health')).json()).suppliers, { A: 'up', B: 'up' });
    for (const id of ['A', 'B']) {
      const rows = await (await get('/supplier' + id + '/hotels?city=delhi')).json();
      assert.equal(rows.length, 3);
      assert.ok(rows.every((row) => row.city === 'delhi'));
    }
  });
  test('best offers ordered by price, inclusive bounds and no matches', async () => {
    const rows = await (await search('city=Delhi')).json();
    assert.deepEqual(
      rows.map((h) => h.price),
      [4400, 5340, 5900, 8200],
    );
    const actual = await (await search('city=delhi&minPrice=5340&maxPrice=5900')).json();
    assert.deepEqual(actual, [
      { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
    ]);
    assert.deepEqual(await (await search('city=unknown')).json(), []);
    assert.deepEqual(await (await search('city=delhi&minPrice=6000&maxPrice=6000')).json(), []);
  });
  test('concurrent snapshots do not mix', async () => {
    const requests = ['delhi&maxPrice=5340', 'delhi&minPrice=8200', 'mumbai', 'empty'];
    const answers = await Promise.all(requests.map((q) => search('city=' + q)));
    assert.equal(new Set(answers.map((r) => r.headers.get('x-workflow-id'))).size, 4);
    const data = await Promise.all(answers.map((r) => r.json()));
    assert.deepEqual(
      data.map((rows) => rows.map((r) => r.price)),
      [[4400, 5340], [8200], [7000], []],
    );
  });
  test('bad query fails before creating a workflow', async () => {
    for (const str of [
      '',
      'city=a&city=b',
      'city=a&maxPrice=-1',
      'city=a&minPrice=11&maxPrice=2',
    ]) {
      const r = await search(str);
      assert.equal(r.status, 400);
      assert.equal(r.headers.get('x-workflow-id'), null);
    }
  });
} else if (scenario === 'partial') {
  test('B offline, A still available', async () => {
    const r = await search('city=delhi');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-unavailable-supplier'), 'B');
    assert.deepEqual(
      (await r.json()).map((h) => h.price),
      [4400, 5900, 6000],
    );
    assert.deepEqual((await (await get('/health')).json()).suppliers, { A: 'up', B: 'down' });
  });
} else if (scenario === 'outage') {
  test('both offline, never present an empty success', async () => {
    assert.equal((await search('city=delhi')).status, 503);
    assert.equal((await get('/health')).status, 503);
  });
} else throw Error('Expected normal, partial or outage');
