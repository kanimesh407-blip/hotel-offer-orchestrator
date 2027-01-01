const { test } = require('node:test');
const assert = require('node:assert/strict');
const { cheapest, parseQuery, listings } = require('../dist/domain');
const { catalog } = require('../dist/suppliers');

test('normalization and zero-price boundaries', () => {
  assert.deepEqual(parseQuery({ city: '  New   DELHI ', minPrice: '0', maxPrice: '4.55' }), {
    city: 'new delhi',
    minPrice: 0,
    maxPrice: 4.55,
  });
});
test('reject missing, repeated or invalid values', () => {
  for (const q of [
    { city: null },
    { city: ' ' },
    { city: ['a', 'b'] },
    { minPrice: '-1' },
    { maxPrice: 'NaN' },
    { minPrice: '' },
    { maxPrice: '1.123' },
    { minPrice: '9', maxPrice: '8' },
  ]) {
    assert.throws(() => parseQuery({ city: 'delhi', ...q }));
  }
});
test('same hotel ignores whitespace and casing and keeps the winning offer intact', () => {
  const a = catalog.A[0],
    b = { ...catalog.B[0], name: '  HOLTIN  ' };
  const result = cheapest([a], [b]);
  assert.deepEqual(result, [
    { name: 'HOLTIN', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
  ]);
});
test('ties go to A and unique hotels survive', () => {
  const a = catalog.A[0];
  assert.deepEqual(
    cheapest([a], [{ ...a, commissionPct: 99 }, catalog.B[2]]).map((r) => r.supplier),
    ['Supplier A', 'Supplier B'],
  );
});
test('supplier responses must be well formed and scoped to the city', () => {
  for (const bad of [
    null,
    [null],
    catalog.A,
    [{ ...catalog.A[0], price: -2 }],
    [{ ...catalog.A[0], commissionPct: 101 }],
  ]) {
    assert.throws(() => listings(bad, 'delhi'));
  }
  assert.deepEqual(listings([], 'delhi'), []);
});
