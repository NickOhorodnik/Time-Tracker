import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'att-month-key-test-'));
const engineBundlePath = path.join(tmpDir, 'pointsEngine.mjs');
const adapterBundlePath = path.join(tmpDir, 'canonicalSheetsAdapter.mjs');

await esbuild.build({
  entryPoints: ['src/utils/pointsEngine.ts'],
  outfile: engineBundlePath,
  bundle: true,
  platform: 'node',
  format: 'esm',
});

await esbuild.build({
  entryPoints: ['src/utils/canonicalSheetsAdapter.ts'],
  outfile: adapterBundlePath,
  bundle: true,
  platform: 'node',
  format: 'esm',
});

const { normalizeMonthKey } = await import(pathToFileURL(engineBundlePath).href);
const {
  fromCanonicalPointsTransactionRow,
  normalizeLoadedPointsTransactions,
  fromCanonicalPointsPeriodRow,
} = await import(pathToFileURL(adapterBundlePath).href);

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.stack || err.message}`);
    failed += 1;
  }
}

test('Preserves plain YYYY-MM and YYYY-MM-DD calendar strings', () => {
  assert.equal(normalizeMonthKey('2026-12'), '2026-12');
  assert.equal(normalizeMonthKey(' 2026-11 '), '2026-11');
  assert.equal(normalizeMonthKey('2026-12-01'), '2026-12');
  assert.equal(normalizeMonthKey('2026-11-30'), '2026-11');
});

test('Converts UTC month-boundary ISO timestamps to Europe/Kyiv YYYY-MM (winter UTC+2)', () => {
  // 2026-11-30T22:00:00.000Z === 2026-12-01 00:00:00 Europe/Kyiv
  assert.equal(normalizeMonthKey('2026-11-30T22:00:00.000Z'), '2026-12');
  // 1ms before Kyiv midnight remains November
  assert.equal(normalizeMonthKey('2026-11-30T21:59:59.999Z'), '2026-11');
  // Year boundary: 2026-12-31T22:00:00.000Z === 2027-01-01 00:00:00 Europe/Kyiv
  assert.equal(normalizeMonthKey('2026-12-31T22:00:00.000Z'), '2027-01');
  assert.equal(normalizeMonthKey('2026-12-31T21:59:59.999Z'), '2026-12');
});

test('Converts UTC month-boundary ISO timestamps across Kyiv DST (summer UTC+3 & fall-back UTC+2)', () => {
  // 2026-03-31T21:00:00.000Z === 2026-04-01 00:00:00 Europe/Kyiv (EEST UTC+3)
  assert.equal(normalizeMonthKey('2026-03-31T21:00:00.000Z'), '2026-04');
  assert.equal(normalizeMonthKey('2026-03-31T20:59:59.999Z'), '2026-03');
  // 2026-10-31T22:00:00.000Z === 2026-11-01 00:00:00 Europe/Kyiv (EET UTC+2)
  assert.equal(normalizeMonthKey('2026-10-31T22:00:00.000Z'), '2026-11');
  assert.equal(normalizeMonthKey('2026-10-31T21:59:59.999Z'), '2026-10');
});

test('Handles explicit offsets, space-separated UTC timestamps, Date objects, and RFC date strings', () => {
  assert.equal(normalizeMonthKey('2026-12-01T00:00:00+02:00'), '2026-12');
  assert.equal(normalizeMonthKey('2026-11-30T23:59:59+02:00'), '2026-11');
  assert.equal(normalizeMonthKey('2026-11-30 22:00:00Z'), '2026-12');
  assert.equal(normalizeMonthKey(new Date('2026-11-30T22:00:00.000Z')), '2026-12');
  assert.equal(
    normalizeMonthKey('Tue Dec 01 2026 00:00:00 GMT+0200 (Eastern European Standard Time)'),
    '2026-12'
  );
  // Naive timestamps without timezone keep their calendar YYYY-MM prefix
  assert.equal(normalizeMonthKey('2026-12-01 00:00:00'), '2026-12');
  assert.equal(normalizeMonthKey('2026-12-01T00:00:00'), '2026-12');
});

test('Uses fallback ISO in Europe/Kyiv when raw month_key is empty and avoids garbage parsing', () => {
  assert.equal(normalizeMonthKey('', '2026-11-30T22:00:00.000Z'), '2026-12');
  assert.equal(normalizeMonthKey(null, '2026-11-30T21:59:59.000Z'), '2026-11');
  assert.equal(normalizeMonthKey('', ''), '');
  assert.equal(normalizeMonthKey('123'), '123');
});

test('Normalizes PointsTransaction and PointsPeriod adapter rows and deduplicates journal filter options', () => {
  const txIsoMonth = fromCanonicalPointsTransactionRow({
    transaction_id: 'tx-iso',
    employee_id: 'emp-1',
    operation_type: 'manual_award',
    points_delta: 5,
    month_key: '2026-11-30T22:00:00.000Z',
    occurred_at_utc: '2026-11-30T22:00:00.000Z',
  });
  const txBlankMonth = fromCanonicalPointsTransactionRow({
    transaction_id: 'tx-blank',
    employee_id: 'emp-1',
    operation_type: 'manual_award',
    points_delta: 2,
    month_key: '',
    occurred_at_utc: '2026-11-30T22:00:00.000Z',
  });
  const txPlainDec = fromCanonicalPointsTransactionRow({
    transaction_id: 'tx-dec',
    employee_id: 'emp-1',
    operation_type: 'monthly_allocation',
    points_delta: 10,
    month_key: '2026-12',
    occurred_at_utc: '2026-12-05T10:00:00.000Z',
  });
  const txPlainNov = fromCanonicalPointsTransactionRow({
    transaction_id: 'tx-nov',
    employee_id: 'emp-1',
    operation_type: 'manual_deduction',
    points_delta: -3,
    month_key: '2026-11',
    occurred_at_utc: '2026-11-30T21:59:59.000Z',
  });

  assert.equal(txIsoMonth?.monthKey, '2026-12');
  assert.equal(txBlankMonth?.monthKey, '2026-12');
  assert.equal(txPlainDec?.monthKey, '2026-12');
  assert.equal(txPlainNov?.monthKey, '2026-11');

  const normalizedList = normalizeLoadedPointsTransactions([
    {
      transaction_id: 'tx-iso',
      employee_id: 'emp-1',
      operation_type: 'manual_award',
      points_delta: 5,
      month_key: '2026-11-30T22:00:00.000Z',
      occurred_at_utc: '2026-11-30T22:00:00.000Z',
    },
    {
      transaction_id: 'tx-dec',
      employee_id: 'emp-1',
      operation_type: 'monthly_allocation',
      points_delta: 10,
      month_key: '2026-12',
      occurred_at_utc: '2026-12-05T10:00:00.000Z',
    },
    {
      transaction_id: 'tx-nov',
      employee_id: 'emp-1',
      operation_type: 'manual_deduction',
      points_delta: -3,
      month_key: '2026-11',
      occurred_at_utc: '2026-11-30T21:59:59.000Z',
    },
  ]);

  const monthOptions = Array.from(
    new Set(normalizedList.map((tx) => normalizeMonthKey(tx.monthKey, tx.occurredAtUtc)))
  )
    .sort()
    .reverse();

  assert.deepEqual(monthOptions, ['2026-12', '2026-11']);

  // Also verify stale cached transaction with raw ISO monthKey filters cleanly under '2026-12'
  const staleCache = [
    { id: 's1', monthKey: '2026-11-30T22:00:00.000Z', occurredAtUtc: '2026-11-30T22:00:00.000Z' },
    { id: 's2', monthKey: '2026-12', occurredAtUtc: '2026-12-05T10:00:00.000Z' },
    { id: 's3', monthKey: '2026-11', occurredAtUtc: '2026-11-20T10:00:00.000Z' },
  ];
  const staleOptions = Array.from(
    new Set(staleCache.map((tx) => normalizeMonthKey(tx.monthKey, tx.occurredAtUtc)))
  )
    .sort()
    .reverse();
  assert.deepEqual(staleOptions, ['2026-12', '2026-11']);
  assert.deepEqual(
    staleCache.filter((tx) => normalizeMonthKey(tx.monthKey, tx.occurredAtUtc) === '2026-12').map((t) => t.id),
    ['s1', 's2']
  );
  assert.deepEqual(
    staleCache.filter((tx) => normalizeMonthKey(tx.monthKey, tx.occurredAtUtc) === '2026-11').map((t) => t.id),
    ['s3']
  );

  const period = fromCanonicalPointsPeriodRow({
    period_id: 'per-1',
    employee_id: 'emp-1',
    month_key: '2026-11-30T22:00:00.000Z',
    status: 'closed',
  });
  assert.equal(period?.monthKey, '2026-12');
});

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(`Done: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
