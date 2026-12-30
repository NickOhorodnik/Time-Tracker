import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

console.log('--- STARTING ATT-POINTS-REWARDS-01 OFFLINE TEST SUITE ---');

// Bundle TS domain & adapter modules into temporary ESM bundles so tests run actual production TypeScript code
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'att-points-test-'));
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

const engine = await import(pathToFileURL(engineBundlePath).href);
const adapter = await import(pathToFileURL(adapterBundlePath).href);

let passedCount = 0;
let failedCount = 0;

function runTest(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passedCount++;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.stack || err.message}`);
    failedCount++;
  }
}

/* ============================================================================
 * Mock Sheet & GAS VM Helpers
 * ========================================================================== */

function createMockSheet(name, rows) {
  const data = rows.map((r) => [...r]);
  return {
    getName: () => name,
    getLastRow: () => data.length,
    getLastColumn: () => (data.length > 0 ? data[0].length : 0),
    getDataRange: () => ({
      getValues: () => data.map((r) => [...r]),
    }),
    getRange: (row, col, numRows = 1, numCols = 1) => ({
      getValues: () => {
        const out = [];
        for (let r = row - 1; r < row - 1 + numRows; r++) {
          const rowArr = data[r] || [];
          out.push(rowArr.slice(col - 1, col - 1 + numCols));
        }
        return out;
      },
      setValues: (vals) => {
        for (let i = 0; i < vals.length; i++) {
          const targetRow = row - 1 + i;
          while (data.length <= targetRow) data.push([]);
          for (let j = 0; j < vals[i].length; j++) {
            data[targetRow][col - 1 + j] = vals[i][j];
          }
        }
      },
      setValue: (val) => {
        const targetRow = row - 1;
        while (data.length <= targetRow) data.push([]);
        data[targetRow][col - 1] = val;
      },
      setNumberFormat: () => {},
      setFontWeight: () => {},
      setBackground: () => {},
      clearContent: () => {},
    }),
    appendRow: (rowVals) => data.push([...rowVals]),
    _rows: data,
  };
}

function createPointsMockSpreadsheet({
  id = 'sheet-points-001',
  name = 'Allonsy Team Sheet',
  ownerEmail = 'owner@example.com',
  editorEmails = [],
  includePointsSheets = true,
} = {}) {
  const sheets = [
    createMockSheet('Записи', [
      ['segment_id', 'session_id', 'command_id', 'дата', 'початок_utc', 'кінець_utc', 'секунд', 'category_id', 'категорія_назва', 'action_id', 'project_id', 'опис', 'створено_utc', 'джерело', 'month_key', 'примітка', 'employee_id', 'related_employee_id', 'updated_at_utc', 'deleted_at_utc', 'change_reason'],
      ['seg-m1-1', 'sess-1', 'cmd-1', '2026-11-10', '2026-11-10T08:00:00Z', '2026-11-10T08:01:30Z', 90, 'cat-help', 'Допомога', 'act-1', 'proj-1', 'Швидка правка', '2026-11-10T08:01:30Z', 'timer', '2026-11', '', 'emp-mgr-1', 'emp-perf-1', '2026-11-10T08:01:30Z', '', ''],
      ['seg-m1-2', 'sess-2', 'cmd-2', '2026-11-10', '2026-11-10T09:00:00Z', '2026-11-10T09:28:30Z', 1710, 'cat-help', 'Допомога', 'act-1', 'proj-1', 'Розбір проблеми колеги', '2026-11-10T09:28:30Z', 'timer', '2026-11', '', 'emp-mgr-1', 'emp-perf-1', '2026-11-10T09:28:30Z', '', ''],
    ]),
    createMockSheet('Категорії', [
      ['id', 'назва', 'колір_hex', 'іконка_lucide', 'активна'],
      ['cat-help', 'Допомога', '#f97316', 'Code', true],
      ['cat-admin', 'Адмін', '#94a3b8', 'FileText', true],
    ]),
    createMockSheet('Типи дій', [
      ['id', 'назва', 'активний'],
      ['act-1', 'Аналіз', true],
    ]),
    createMockSheet('Проєкти', [
      ['id', 'назва', 'активний'],
      ['proj-1', 'Проєкт Альфа', true],
    ]),
    createMockSheet('Бонуси', [
      ['id', 'назва', 'опис', 'тип', 'ціна_балів', 'активний', 'image_asset_id'],
      ['bon-coffee', 'Сертифікат на каву', 'Приємна перерва', 'custom', 40, true, ''],
      ['bon-dayoff', 'Вихідний день', 'Для менеджера зі знижкою', 'custom', 150, true, ''],
    ]),
    createMockSheet('Отримані бонуси', [
      ['claim_id', 'bonus_id', 'назва_на_момент_запиту', 'employee_id', 'quantity', 'unit_price_points', 'вартість_балів', 'дата_запиту_utc', 'статус', 'дата_отримання_utc', 'коментар', 'command_id', 'updated_at_utc', 'approved_by_employee_id', 'approved_at_utc', 'points_transaction_id', 'eligibility_id'],
    ]),
    createMockSheet('Фрази', [
      ['id', 'текст', 'активна', 'порядок'],
      ['ph-1', 'Гарної зміни!', true, 1],
    ]),
    createMockSheet('Мотиваційні фрази', [
      ['id', 'template', 'active', 'sort_order'],
      ['mot-1', 'Вже {hours} год!', true, 1],
    ]),
    createMockSheet('Налаштування', [
      ['ключ', 'значення'],
      ['hourlyRate', '25'],
      ['targetHours', '100'],
      ['pointsEligibleCategoryIds', '["cat-help"]'],
    ]),
    createMockSheet('Працівники', [
      ['employee_id', 'name', 'role', 'status', 'avatar_asset_id', 'portrait_asset_id', 'notes', 'created_at_utc', 'updated_at_utc', 'email'],
      ['emp-mgr-1', 'Олена', 'Тімлід дизайну', 'active', '', '', '', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z', 'olena@example.com'],
      ['emp-perf-1', 'Тарас', 'Дизайнер', 'active', '', '', '', '2026-11-01T00:00:00Z', '2026-11-01T00:00:00Z', 'taras@example.com'],
    ]),
    createMockSheet('Оцінки', [
      ['rating_id', 'employee_id', 'score', 'comment', 'rated_at_utc', 'created_at_utc', 'updated_at_utc', 'deleted_at_utc'],
    ]),
    createMockSheet('Бібліотека зображень', [
      ['asset_id', 'filename', 'display_name', 'folder_path', 'mime_type', 'storage_status', 'drive_file_id', 'file_reference', 'is_active', 'image_url', 'updated_at_utc'],
    ]),
    createMockSheet('Призначення зображень', [
      ['assignment_id', 'target_type', 'target_id', 'slot_key', 'asset_id', 'inheritance_mode', 'updated_at_utc', 'active'],
    ]),
    createMockSheet('Журнал змін', [
      ['audit_id', 'entity_type', 'entity_id', 'action', 'before_json', 'after_json', 'reason', 'timestamp_utc', 'command_id'],
    ]),
  ];

  if (includePointsSheets) {
    sheets.push(
      createMockSheet('Ролі балів', [
        ['role_id', 'назва', 'опис', 'monthly_base_points', 'time_earning_enabled', 'minutes_per_point', 'eligible_time_mode', 'positive_grace_months', 'negative_carryover', 'active', 'updated_at_utc'],
        ['manager', 'Керівник', 'За час допомоги та перевірок', 0, true, 30, 'selected_categories', 1, true, true, '2026-11-01T00:00:00Z'],
        ['performer', 'Виконавець', 'Щомісячна база + коригування', 60, false, 30, 'selected_categories', 1, true, true, '2026-11-01T00:00:00Z'],
      ]),
      createMockSheet('Профілі балів', [
        ['employee_id', 'points_role', 'monthly_base_override', 'time_earning_override', 'minutes_per_point_override', 'points_enabled', 'updated_at_utc'],
        ['emp-mgr-1', 'manager', '', '', '', true, '2026-11-01T00:00:00Z'],
        ['emp-perf-1', 'performer', '', '', '', true, '2026-11-01T00:00:00Z'],
      ]),
      createMockSheet('Причини балів', [
        ['reason_id', 'operation_type', 'назва', 'default_points', 'опис', 'allowed_roles', 'active', 'sort_order', 'updated_at_utc'],
        ['reason-clean', 'manual_award', 'Чиста робота без правок', 5, 'Виконано з першого разу', 'performer,manager', true, 1, '2026-11-01T00:00:00Z'],
        ['reason-miss', 'manual_deduction', 'Пропущена помилка', 10, 'Пропущений баг', 'performer', true, 2, '2026-11-01T00:00:00Z'],
        ['reason-self', 'neutral_self_report', 'Самостійне виправлення', 0, 'Інформаційна фіксація', 'performer,manager', true, 3, '2026-11-01T00:00:00Z'],
        ['reason-other', 'manual_award', 'Інше', 1, 'Пояснення вручну', 'manager,performer', true, 99, '2026-11-01T00:00:00Z'],
      ]),
      createMockSheet('Операції балів', [
        ['transaction_id', 'employee_id', 'operation_type', 'points_delta', 'reason_id', 'reason_snapshot', 'comment', 'project_id', 'segment_id', 'related_employee_id', 'occurred_at_utc', 'created_at_utc', 'actor_employee_id', 'command_id', 'reversal_of_transaction_id', 'month_key', 'expires_at_utc'],
      ]),
      createMockSheet('Періоди балів', [
        ['period_id', 'employee_id', 'month_key', 'base_allocation', 'debt_carried_in', 'earned_points', 'deducted_points', 'spent_points', 'expired_points', 'status', 'closed_at_utc', 'command_id'],
      ]),
      createMockSheet('Доступність бонусів', [
        ['eligibility_id', 'bonus_id', 'target_type', 'target_id', 'price_override', 'active', 'requires_approval', 'max_quantity', 'updated_at_utc'],
        ['elig-dayoff-mgr', 'bon-dayoff', 'role', 'manager', 50, true, true, 1, '2026-11-01T00:00:00Z'],
      ])
    );
  }

  return {
    getId: () => id,
    getName: () => name,
    getOwner: () => (ownerEmail ? { getEmail: () => ownerEmail } : null),
    getEditors: () => editorEmails.map((em) => ({ getEmail: () => em })),
    getSheets: () => sheets,
    getSheetByName: (targetName) => sheets.find((s) => s.getName() === targetName) || null,
  };
}

function createPointsGasSandbox({
  spreadsheets = [],
  activeSpreadsheet = null,
  scriptProperties = {},
  activeUserEmail = '',
} = {}) {
  const registry = new Map();
  for (const s of spreadsheets) {
    registry.set(s.getId(), s);
  }
  const propStore = { ...scriptProperties };

  const sandbox = {
    SpreadsheetApp: {
      openById: (id) => {
        if (!registry.has(id)) {
          throw new Error(`Spreadsheet not found id=${id}`);
        }
        return registry.get(id);
      },
      getActiveSpreadsheet: () => activeSpreadsheet,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (Object.prototype.hasOwnProperty.call(propStore, k) ? propStore[k] : null),
        setProperty: (k, v) => {
          propStore[k] = String(v);
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => true,
        waitLock: () => undefined,
        hasLock: () => true,
        releaseLock: () => {},
      }),
      getUserLock: () => ({
        tryLock: () => true,
        waitLock: () => undefined,
        hasLock: () => true,
        releaseLock: () => {},
      }),
    },
    Utilities: {
      formatDate: (dateObj, _tz, fmt) => {
        const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
        if (isNaN(d.getTime())) return '';
        const pad = (n) => String(n).padStart(2, '0');
        if (fmt === 'yyyy-MM') return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
        if (fmt === 'HH:mm') return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
        if (fmt === 'yyyy-MM-dd') return d.toISOString().split('T')[0];
        return d.toISOString();
      },
      parseDate: (str) => new Date(str.replace(' ', 'T') + 'Z'),
    },
    Session: {
      getScriptTimeZone: () => 'Europe/Kyiv',
      getActiveUser: () => ({ getEmail: () => activeUserEmail }),
    },
    Logger: { log: () => {} },
    ContentService: {
      createTextOutput: () => ({ setMimeType: () => ({}) }),
      MimeType: { JSON: 'JSON' },
    },
    HtmlService: {
      createHtmlOutput: () => ({ setTitle: () => ({ setXFrameOptionsMode: () => ({}) }) }),
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    },
    _propStore: propStore,
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync('gas/Code.gs', 'utf8'), sandbox);
  return sandbox;
}

/* ============================================================================
 * 1. Domain Engine & Adapter Tests
 * ========================================================================== */

runTest('P01: Multiple managers & performers keep descriptive roles intact & numeric 0 override works', () => {
  const roles = engine.createDefaultPointsRoles();
  const profiles = [
    { employeeId: 'emp-mgr-1', pointsRole: 'manager', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true },
    { employeeId: 'emp-perf-1', pointsRole: 'performer', monthlyBaseOverride: 0, timeEarningOverride: true, minutesPerPointOverride: 15, pointsEnabled: true },
    { employeeId: 'emp-perf-2', pointsRole: 'performer', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true },
  ];
  const mgr1 = engine.resolveEffectiveEmployeePointsConfig('emp-mgr-1', roles, profiles);
  const perfOverrideZero = engine.resolveEffectiveEmployeePointsConfig('emp-perf-1', roles, profiles);
  const perfInherit = engine.resolveEffectiveEmployeePointsConfig('emp-perf-2', roles, profiles);

  assert.strictEqual(mgr1.monthlyBasePoints, 0);
  assert.strictEqual(mgr1.timeEarningEnabled, true);
  assert.strictEqual(mgr1.minutesPerPoint, 30);

  // Numeric 0 override must NOT fall back to role base 60!
  assert.strictEqual(perfOverrideZero.monthlyBasePoints, 0);
  assert.strictEqual(perfOverrideZero.timeEarningEnabled, true);
  assert.strictEqual(perfOverrideZero.minutesPerPoint, 15);

  assert.strictEqual(perfInherit.monthlyBasePoints, 60);
  assert.strictEqual(perfInherit.timeEarningEnabled, false);
});

runTest('P02: Accumulated seconds earn without rounding loss & edit/delete/closed period compensation', () => {
  const roles = engine.createDefaultPointsRoles();
  const profiles = [
    { employeeId: 'emp-m1', pointsRole: 'manager', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true },
    { employeeId: 'emp-p1', pointsRole: 'performer', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true },
  ];
  const mgrCfg = engine.resolveEffectiveEmployeePointsConfig('emp-m1', roles, profiles);

  // 20 segments of 90s = 1800s = 30 min = 1 point (even though each segment alone is < 30 min!)
  const smallSegments = Array.from({ length: 20 }, (_, i) => ({
    id: `seg-${i}`,
    date: '2026-11-15',
    startTime: '10:00',
    endTime: '10:02',
    durationMinutes: 2,
    elapsedSeconds: 90,
    categoryId: 'cat-help',
    actionTypeId: 'act-1',
    projectId: 'proj-1',
    employeeId: 'emp-m1',
    relatedEmployeeId: 'emp-p1',
    description: 'Short check',
    isManual: false,
  }));

  const firstSync = engine.computeTimeEarningSyncTransactions({
    employeeId: 'emp-m1',
    effectiveConfig: mgrCfg,
    entries: smallSegments,
    existingTransactions: [],
    periods: [],
    eligibleCategoryIds: ['cat-help'],
  });
  assert.strictEqual(firstSync.length, 1);
  assert.strictEqual(firstSync[0].pointsDelta, 1);

  // Re-syncing idempotently adds 0 new transactions
  const secondSync = engine.computeTimeEarningSyncTransactions({
    employeeId: 'emp-m1',
    effectiveConfig: mgrCfg,
    entries: smallSegments,
    existingTransactions: firstSync,
    periods: [],
    eligibleCategoryIds: ['cat-help'],
  });
  assert.strictEqual(secondSync.length, 0);

  // Check related employee earns 0 points from being linked in relatedEmployeeId
  const perfCfg = engine.resolveEffectiveEmployeePointsConfig('emp-p1', roles, profiles);
  const relatedSync = engine.computeTimeEarningSyncTransactions({
    employeeId: 'emp-p1',
    effectiveConfig: perfCfg,
    entries: smallSegments,
    existingTransactions: [],
    periods: [],
    eligibleCategoryIds: ['cat-help'],
  });
  assert.strictEqual(relatedSync.length, 0);

  // Deleting 10 segments creates a -1 reversal for the open month
  const reducedEntries = smallSegments.slice(0, 10);
  const afterDeleteSync = engine.computeTimeEarningSyncTransactions({
    employeeId: 'emp-m1',
    effectiveConfig: mgrCfg,
    entries: reducedEntries,
    existingTransactions: firstSync,
    periods: [],
    eligibleCategoryIds: ['cat-help'],
  });
  assert.strictEqual(afterDeleteSync.length, 1);
  assert.strictEqual(afterDeleteSync[0].operationType, 'reversal');
  assert.strictEqual(afterDeleteSync[0].pointsDelta, -1);

  // If the period is closed, sync skips that month cleanly
  const closedSync = engine.computeTimeEarningSyncTransactions({
    employeeId: 'emp-m1',
    effectiveConfig: mgrCfg,
    entries: reducedEntries,
    existingTransactions: firstSync,
    periods: [{ id: 'p-1', employeeId: 'emp-m1', monthKey: '2026-11', baseAllocation: 0, debtCarriedIn: 0, earnedPoints: 1, deductedPoints: 0, spentPoints: 0, expiredPoints: 0, status: 'closed' }],
    eligibleCategoryIds: ['cat-help'],
  });
  assert.strictEqual(closedSync.length, 0);
});

runTest('P03: Kyiv DST, leap year & Dec->Jan 1-month grace expiry + FIFO spend + non-resurrecting refund', () => {
  // Dec 2026 with grace=1 expires 2027-02-01 00:00 Europe/Kyiv (+02:00 => 2027-01-31T22:00:00Z)
  const decExp = engine.computePositiveExpiryUtc('2026-12', 1);
  assert.strictEqual(decExp, '2027-01-31T22:00:00.000Z');

  // Jan 2024 (leap year) with grace=1 -> 2024-03-01 00:00 Kyiv (+02:00 => 2024-02-29T22:00:00.000Z)
  const janLeapExp = engine.computePositiveExpiryUtc('2024-01', 1);
  assert.strictEqual(janLeapExp, '2024-02-29T22:00:00.000Z');

  // Feb 2026 -> 2026-04-01 Kyiv DST (+03:00 UTC because DST starts last Sunday of March) -> 2026-03-31T21:00:00.000Z
  const marDstExp = engine.computePositiveExpiryUtc('2026-02', 1);
  assert.strictEqual(marDstExp, '2026-03-31T21:00:00.000Z');

  const roles = engine.createDefaultPointsRoles();
  const perfCfg = engine.resolveEffectiveEmployeePointsConfig('emp-p', roles, [{ employeeId: 'emp-p', pointsRole: 'performer', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true }]);

  // Lots from Jan (+60, expires Feb 28 22:00Z) and Feb (+60, expires Mar 31 21:00Z)
  // Spend 40 in Jan (consumes from Jan lot first), let remaining 20 of Jan expire in March,
  // then refund the cancelled Jan claim in March -> the Jan slices ALREADY EXPIRED so must NOT resurrect!
  const txs = [
    {
      id: 'tx-jan-alloc',
      employeeId: 'emp-p',
      operationType: 'monthly_allocation',
      pointsDelta: 60,
      reasonId: 'sys',
      reasonSnapshot: 'База Січень',
      comment: 'Січень',
      occurredAtUtc: '2026-01-01T08:00:00Z',
      createdAtUtc: '2026-01-01T08:00:00Z',
      commandId: 'c1',
      monthKey: '2026-01',
      expiresAtUtc: engine.computePositiveExpiryUtc('2026-01', 1), // 2026-02-28T22:00:00.000Z
    },
    {
      id: 'tx-feb-alloc',
      employeeId: 'emp-p',
      operationType: 'monthly_allocation',
      pointsDelta: 60,
      reasonId: 'sys',
      reasonSnapshot: 'База Лютий',
      comment: 'Лютий',
      occurredAtUtc: '2026-02-01T08:00:00Z',
      createdAtUtc: '2026-02-01T08:00:00Z',
      commandId: 'c2',
      monthKey: '2026-02',
      expiresAtUtc: engine.computePositiveExpiryUtc('2026-02', 1), // 2026-03-31T21:00:00.000Z
    },
    {
      id: 'tx-spend-jan',
      employeeId: 'emp-p',
      operationType: 'reward_spend',
      pointsDelta: -40,
      reasonId: 'bonus:b1',
      reasonSnapshot: 'Бонус',
      comment: 'Spend',
      occurredAtUtc: '2026-02-05T10:00:00Z',
      createdAtUtc: '2026-02-05T10:00:00Z',
      commandId: 'c3',
      monthKey: '2026-02',
    },
    {
      id: 'tx-refund-mar',
      employeeId: 'emp-p',
      operationType: 'reward_refund',
      pointsDelta: 40,
      reasonId: 'bonus:b1',
      reasonSnapshot: 'Refund',
      comment: 'Cancelled in March',
      occurredAtUtc: '2026-03-05T10:00:00Z',
      createdAtUtc: '2026-03-05T10:00:00Z',
      commandId: 'c4',
      reversalOfTransactionId: 'tx-spend-jan',
      monthKey: '2026-03',
    },
  ];

  // As of 2026-03-10: Jan remaining 20 expired, Jan spent 40 NOT resurrected on March refund -> only Feb 60 remains!
  const stateMar = engine.computeEmployeePointsState('emp-p', perfCfg, txs, '2026-03-10T12:00:00Z');
  assert.strictEqual(stateMar.availablePoints, 60);
  assert.strictEqual(stateMar.expiredPointsTotal, 20);

  // Linked refund pointing to a spend tx with no consumed lots (e.g. debt-backed spend) must NOT invent unexpired free points
  const unbackedRefundTxs = [
    {
      id: 'tx-spend-debt',
      employeeId: 'emp-p',
      operationType: 'reward_spend',
      pointsDelta: -20,
      reasonId: 'bonus:b1',
      reasonSnapshot: 'Бонус у борг',
      comment: 'Spend debt',
      occurredAtUtc: '2026-04-01T10:00:00Z',
      createdAtUtc: '2026-04-01T10:00:00Z',
      commandId: 'c5',
      monthKey: '2026-04',
    },
    {
      id: 'tx-refund-debt',
      employeeId: 'emp-p',
      operationType: 'reward_refund',
      pointsDelta: 20,
      reasonId: 'bonus:b1',
      reasonSnapshot: 'Refund debt',
      comment: 'Cancel debt spend',
      occurredAtUtc: '2026-04-02T10:00:00Z',
      createdAtUtc: '2026-04-02T10:00:00Z',
      commandId: 'c6',
      reversalOfTransactionId: 'tx-spend-debt',
      monthKey: '2026-04',
    },
  ];
  const stateDebtRefund = engine.computeEmployeePointsState('emp-p', perfCfg, unbackedRefundTxs, '2026-04-05T10:00:00Z');
  assert.strictEqual(stateDebtRefund.availablePoints, 0);
});

runTest('P04: Debt carryover offsets future positive credits & reason snapshot remains immutable', () => {
  const roles = engine.createDefaultPointsRoles();
  const perfCfg = engine.resolveEffectiveEmployeePointsConfig('emp-p', roles, [{ employeeId: 'emp-p', pointsRole: 'performer', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true }]);

  const built = engine.buildManualAdjustmentTransaction({
    employeeId: 'emp-p',
    operationType: 'manual_deduction',
    amount: 25,
    reasonId: 'r-miss',
    reasonNameSnapshot: 'Помилка у макеті',
    comment: 'Не перевірено шрифт',
    commandId: 'c-ded',
    occurredAtUtc: '2026-11-10T10:00:00Z',
  });
  assert.strictEqual(built.ok, true);

  // Must fail when comment missing or Інше without custom explanation
  const badOther = engine.buildManualAdjustmentTransaction({
    employeeId: 'emp-p',
    operationType: 'manual_award',
    amount: 5,
    reasonId: engine.OTHER_REASON_ID,
    reasonNameSnapshot: 'Інше',
    customExplanation: '   ',
    comment: 'Коментар',
    commandId: 'c-bad',
  });
  assert.strictEqual(badOther.ok, false);

  const stateBeforeAlloc = engine.computeEmployeePointsState('emp-p', perfCfg, [built.transaction], '2026-11-20T00:00:00Z');
  assert.strictEqual(stateBeforeAlloc.availablePoints, 0);
  assert.strictEqual(stateBeforeAlloc.debtCarriedForward, 25);

  const nextAlloc = engine.createMonthlyAllocationIfNeeded({
    employeeId: 'emp-p',
    monthKey: '2026-12',
    effectiveConfig: perfCfg,
    existingTransactions: [built.transaction],
    periods: [],
    nowIso: '2026-12-01T08:00:00Z',
  });
  assert.ok(nextAlloc);
  const stateAfterDecAlloc = engine.computeEmployeePointsState('emp-p', perfCfg, [built.transaction, nextAlloc], '2026-12-02T00:00:00Z');
  // 60 - 25 debt = 35 available, debt = 0
  assert.strictEqual(stateAfterDecAlloc.availablePoints, 35);
  assert.strictEqual(stateAfterDecAlloc.debtCarriedForward, 0);
  assert.strictEqual(built.transaction.reasonSnapshot, 'Помилка у макеті');
});

runTest('P05: Bonus eligibility precedence (employee > role > all) + price 0 override + claim lifecycle', () => {
  const bonuses = [
    { id: 'b-off', name: 'Day Off', description: '', requiredPoints: 150, rewardType: 'custom', claimed: false, fulfilled: false, isActive: true },
  ];
  const rules = [
    { id: 'r-all', bonusId: 'b-off', targetType: 'all', targetId: '*', priceOverride: 120, active: true, requiresApproval: true, maxQuantity: 2 },
    { id: 'r-role', bonusId: 'b-off', targetType: 'role', targetId: 'manager', priceOverride: 60, active: true, requiresApproval: true, maxQuantity: 2 },
    { id: 'r-emp', bonusId: 'b-off', targetType: 'employee', targetId: 'emp-vip', priceOverride: 0, active: true, requiresApproval: false, maxQuantity: 1 },
  ];

  const vipOffer = engine.resolveBonusOfferForEmployee(bonuses[0], rules, [], 'emp-vip', 'manager');
  assert.strictEqual(vipOffer.unitPricePoints, 0);
  assert.strictEqual(vipOffer.hasPriceOverride, true);
  assert.strictEqual(vipOffer.requiresApproval, false);
  assert.strictEqual(vipOffer.matchedBy, 'employee');

  const claimRes = engine.createBonusClaimTransactionAndRecord({
    employeeId: 'emp-vip',
    offer: vipOffer,
    quantity: 1,
    availablePoints: 0,
    commandId: 'claim-vip-1',
    existingClaims: [],
  });
  assert.strictEqual(claimRes.ok, true);
  assert.strictEqual(claimRes.claim.status, 'approved'); // auto-approved because requiresApproval=false

  // Duplicate command_id rejected
  const dupRes = engine.createBonusClaimTransactionAndRecord({
    employeeId: 'emp-vip',
    offer: vipOffer,
    quantity: 1,
    availablePoints: 0,
    commandId: 'claim-vip-1',
    existingClaims: [claimRes.claim],
  });
  assert.strictEqual(dupRes.ok, false);

  // Max quantity exhausted
  const mgrOffer = engine.resolveBonusOfferForEmployee(bonuses[0], rules, [claimRes.claim], 'emp-vip', 'manager');
  assert.strictEqual(mgrOffer.remainingQuantity, 0);
});

runTest('P06: canonicalSheetsAdapter round-trip preserves numeric 0 overrides, default eligibleTimeMode & manual flags', () => {
  const normalizedProfiles = adapter.normalizeLoadedPointsProfiles([
    { employeeId: 'e1', pointsRole: 'manager', monthlyBaseOverride: 0, timeEarningOverride: false, minutesPerPointOverride: 15, pointsEnabled: true },
    { employeeId: 'e2', pointsRole: 'performer', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true },
  ]);
  assert.strictEqual(normalizedProfiles[0].monthlyBaseOverride, 0);
  assert.strictEqual(normalizedProfiles[0].timeEarningOverride, false);
  assert.strictEqual(normalizedProfiles[1].monthlyBaseOverride, null);

  const defaultRoles = engine.createDefaultPointsRoles();
  const mgrDefault = defaultRoles.find((r) => r.roleId === 'manager');
  assert.strictEqual(mgrDefault.eligibleTimeMode, 'selected_categories');

  const normalizedRoles = adapter.normalizeLoadedPointsRoles([
    { role_id: 'manager', назва: 'Керівник', eligible_time_mode: '', manual_awards_enabled: false, manual_deductions_enabled: true },
    { role_id: 'performer', назва: 'Виконавець', eligible_time_mode: 'all' },
  ]);
  assert.strictEqual(normalizedRoles[0].eligibleTimeMode, 'selected_categories');
  assert.strictEqual(normalizedRoles[0].manualAwardsEnabled, false);
  assert.strictEqual(normalizedRoles[0].manualDeductionsEnabled, true);
  assert.strictEqual(normalizedRoles[1].eligibleTimeMode, 'all');

  const rowOut = adapter.toCanonicalPointsRoleRow(normalizedRoles[0]);
  assert.strictEqual(rowOut.manual_awards_enabled, false);
  assert.strictEqual(rowOut.manual_deductions_enabled, true);
  assert.strictEqual(rowOut.eligible_time_mode, 'selected_categories');
});

/* ============================================================================
 * 2. GAS Server Security, Isolation & E2E Command Tests
 * ========================================================================== */

runTest('G01: Fail closed on anonymous manual_adjustment when POINTS_ANONYMOUS_SPREADSHEET_ID is unset (even with BOUND_SPREADSHEET_ID)', () => {
  const ss = createPointsMockSpreadsheet({ id: 'sheet-a', ownerEmail: 'owner@example.com' });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [ss],
    activeSpreadsheet: ss,
    scriptProperties: { BOUND_SPREADSHEET_ID: 'sheet-a', BOUND_SPREADSHEET_NAME: 'Team A' },
    activeUserEmail: '', // anonymous proxy / anyone deployment
  });

  const res = sandbox.gasExecutePointsCommand('sheet-a', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_award',
    amount: 10,
    reasonId: 'reason-clean',
    reasonSnapshot: 'Чиста робота',
    comment: 'Має бути заблоковано без POINTS_ANONYMOUS_SPREADSHEET_ID',
    commandId: 'cmd-anon-unconfigured-1',
  });
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'ANONYMOUS_WRITES_NOT_CONFIGURED');
  assert.strictEqual(ss.getSheetByName('Операції балів')._rows.length, 1);
});

runTest('G02: Employee with points_role=manager ONLY (not owner/editor) fails closed with FORBIDDEN_PRIVILEGED_MUTATION', () => {
  const ss = createPointsMockSpreadsheet({ id: 'sheet-a', ownerEmail: 'owner@example.com', editorEmails: [] });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [ss],
    scriptProperties: { BOUND_SPREADSHEET_ID: 'sheet-a', BOUND_SPREADSHEET_NAME: 'Team A' },
    // olena@example.com has points_role='manager' in Профілі балів, NOT editor/owner of the Spreadsheet!
    activeUserEmail: 'olena@example.com',
  });

  const res = sandbox.gasExecutePointsCommand('sheet-a', {
    type: 'save_roles',
    roles: [{ roleId: 'manager', name: 'Керівник', monthlyBasePoints: 999 }],
    commandId: 'cmd-priv-esc',
  });
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'FORBIDDEN_PRIVILEGED_MUTATION');
});

runTest('G03: Verified Spreadsheet owner executes time_earning sync, manual adjustment, claim & reversal + audit log', () => {
  const ss = createPointsMockSpreadsheet({ id: 'sheet-a', ownerEmail: 'owner@example.com' });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [ss],
    scriptProperties: { BOUND_SPREADSHEET_ID: 'sheet-a', BOUND_SPREADSHEET_NAME: 'Team A' },
    activeUserEmail: 'owner@example.com',
  });

  // 1. Ensure monthly base allocation (Тарас performer gets +60, Олена manager base=0)
  const allocRes = sandbox.gasExecutePointsCommand('sheet-a', {
    type: 'ensure_monthly_allocations',
    monthKey: '2026-11',
    commandId: 'cmd-alloc-2026-11',
  });
  assert.strictEqual(allocRes.ok, true);
  assert.strictEqual(allocRes.transactions.length, 1);
  assert.strictEqual(allocRes.transactions[0].employeeId, 'emp-perf-1');
  assert.strictEqual(allocRes.transactions[0].pointsDelta, 60);

  // 2. Sync time earning (Олена has 90s + 1710s = 1800s in cat-help -> +1 pt!)
  const syncRes = sandbox.gasExecutePointsCommand('sheet-a', {
    type: 'sync_time_earning',
    commandId: 'cmd-sync-1',
  });
  assert.strictEqual(syncRes.ok, true);
  assert.strictEqual(syncRes.transactions.length, 1);
  assert.strictEqual(syncRes.transactions[0].employeeId, 'emp-mgr-1');
  assert.strictEqual(syncRes.transactions[0].pointsDelta, 1);

  // 3. Re-running sync_time_earning creates 0 duplicates
  const syncRes2 = sandbox.gasExecutePointsCommand('sheet-a', {
    type: 'sync_time_earning',
    commandId: 'cmd-sync-2',
  });
  assert.strictEqual(syncRes2.ok, true);
  assert.strictEqual(syncRes2.transactions.length, 0);

  // 4. Claim bonus for Тарас (coffee 40 pts <= 60 pts)
  const claimRes = sandbox.gasExecutePointsCommand('sheet-a', {
    type: 'claim_bonus',
    employeeId: 'emp-perf-1',
    bonusId: 'bon-coffee',
    quantity: 1,
    comment: 'Кава в офісі',
    commandId: 'cmd-claim-coffee-1',
  });
  assert.strictEqual(claimRes.ok, true);
  assert.strictEqual(claimRes.spendTransaction.pointsDelta, -40);

  // 5. Verify loadAllData returns populated normalized slices + audit entries
  const loaded = sandbox.gasLoadAllData('sheet-a');
  assert.strictEqual(loaded.ok, true);
  assert.strictEqual(loaded.pointsRoles.length, 2);
  assert.strictEqual(loaded.pointsProfiles.length, 2);
  assert.strictEqual(loaded.pointsReasons.length, 4);
  assert.strictEqual(loaded.pointsTransactions.length, 3);
  assert.strictEqual(loaded.bonusClaims.length, 1);
  assert.strictEqual(loaded.pointsAudit.schemaReady, true);
  assert.strictEqual(ss.getSheetByName('Журнал змін')._rows.length, 4); // header + 3 audited ops
});

runTest('G04: Bound project isolation prevents client arguments from switching to another Sheet', () => {
  const sheetA = createPointsMockSpreadsheet({ id: 'sheet-project-A', name: 'Copy Team A', ownerEmail: 'a@example.com' });
  const sheetB = createPointsMockSpreadsheet({ id: 'sheet-project-B', name: 'Copy Team B', ownerEmail: 'b@example.com' });

  const sandboxA = createPointsGasSandbox({
    spreadsheets: [sheetA, sheetB],
    activeSpreadsheet: sheetA,
    activeUserEmail: 'a@example.com',
  });

  // One-time private initializer pins Sheet A in ScriptProperties
  const initA = sandboxA.initializeBoundSpreadsheet_();
  assert.strictEqual(initA.ok, true);
  assert.strictEqual(sandboxA._propStore.BOUND_SPREADSHEET_ID, 'sheet-project-A');

  // Re-running private initializer when active sheet differs returns explicit mismatch without overwriting
  const sandboxMismatch = createPointsGasSandbox({
    spreadsheets: [sheetA, sheetB],
    activeSpreadsheet: sheetB,
    scriptProperties: { BOUND_SPREADSHEET_ID: 'sheet-project-A', BOUND_SPREADSHEET_NAME: 'Copy Team A' },
  });
  const initMismatch = sandboxMismatch.initializeBoundSpreadsheet_();
  assert.strictEqual(initMismatch.ok, false);
  assert.strictEqual(initMismatch.code, 'SPREADSHEET_BINDING_MISMATCH');
  assert.strictEqual(sandboxMismatch._propStore.BOUND_SPREADSHEET_ID, 'sheet-project-A');

  // Passing Sheet B ID from client RPC into Project A fails closed with SPREADSHEET_MISMATCH
  const loadAttacker = sandboxA.gasLoadAllData('sheet-project-B');
  assert.strictEqual(loadAttacker.ok, false);
  assert.strictEqual(loadAttacker.code, 'SPREADSHEET_MISMATCH');
});

runTest('G05: Older spreadsheet without new 6 points tabs loads safely and fails closed on points write', () => {
  const legacySheet = createPointsMockSpreadsheet({ id: 'legacy-sheet', includePointsSheets: false, ownerEmail: 'owner@example.com' });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [legacySheet],
    scriptProperties: { BOUND_SPREADSHEET_ID: 'legacy-sheet' },
    activeUserEmail: 'owner@example.com',
  });

  const loaded = sandbox.gasLoadAllData('legacy-sheet');
  assert.strictEqual(loaded.ok, true);
  assert.strictEqual(loaded.pointsAudit.schemaReady, false);
  assert.strictEqual(loaded.pointsAudit.missingSheets.length, 6);

  const writeRes = sandbox.gasExecutePointsCommand('legacy-sheet', {
    type: 'save_reasons',
    reasons: [],
    commandId: 'cmd-legacy',
  });
  assert.strictEqual(writeRes.ok, false);
  assert.strictEqual(writeRes.code, 'SCHEMA_COMPATIBILITY_BLOCKED');
});

runTest('G06: Duplicate penalties blocked, disabled role operations/profiles fail closed, claim transitions & close_period hardened', () => {
  const ss = createPointsMockSpreadsheet({ id: 'sheet-guard', ownerEmail: 'owner@example.com' });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [ss],
    scriptProperties: { BOUND_SPREADSHEET_ID: 'sheet-guard', BOUND_SPREADSHEET_NAME: 'Guard Team' },
    activeUserEmail: 'owner@example.com',
  });

  // 1. Duplicate penalty blocking on manual_deduction (same employee, reasonId, month/comment)
  const firstDed = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_deduction',
    amount: 5,
    reasonId: 'reason-miss',
    reasonSnapshot: 'Пропущена помилка',
    comment: 'Баг у хедері на головній',
    commandId: 'cmd-ded-1',
  });
  assert.strictEqual(firstDed.ok, true);

  const dupDed = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_deduction',
    amount: 5,
    reasonId: 'reason-miss',
    reasonSnapshot: 'Пропущена помилка',
    comment: 'баг у хедері на головній',
    commandId: 'cmd-ded-2',
  });
  assert.strictEqual(dupDed.ok, false);
  assert.strictEqual(dupDed.code, 'DUPLICATE_PENALTY');

  // Reversing original deduction allows logging a non-duplicate later
  const revDed = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'reverse_transaction',
    transactionId: firstDed.transaction.id,
    comment: 'Сторно для тесту',
    commandId: 'cmd-rev-ded-1',
  });
  assert.strictEqual(revDed.ok, true);

  const reDed = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_deduction',
    amount: 5,
    reasonId: 'reason-miss',
    reasonSnapshot: 'Пропущена помилка',
    comment: 'Баг у хедері на головній',
    commandId: 'cmd-ded-3',
  });
  assert.strictEqual(reDed.ok, true);

  // 2. Grant points + test claim transition validation (requested -> fulfilled backfills approval, fulfilled -> approved blocked)
  const award = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'manual_adjustment',
    employeeId: 'emp-mgr-1',
    operationType: 'manual_award',
    amount: 100,
    reasonId: 'reason-clean',
    reasonSnapshot: 'Чиста робота без правок',
    comment: 'Тест нагорода',
    commandId: 'cmd-award-mgr',
  });
  assert.strictEqual(award.ok, true);

  const claimDayOff = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'claim_bonus',
    employeeId: 'emp-mgr-1',
    bonusId: 'bon-dayoff', // requires_approval = true, price_override = 50
    quantity: 1,
    commandId: 'cmd-claim-mgr-1',
  });
  assert.strictEqual(claimDayOff.ok, true);
  assert.strictEqual(claimDayOff.claim.статус, 'requested');

  const fulfillRes = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'transition_claim',
    claimId: claimDayOff.claim.claim_id,
    nextStatus: 'fulfilled',
    commandId: 'cmd-tr-1',
  });
  assert.strictEqual(fulfillRes.ok, true);

  const invalidApproveAfterFulfill = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'transition_claim',
    claimId: claimDayOff.claim.claim_id,
    nextStatus: 'approved',
    commandId: 'cmd-tr-2',
  });
  assert.strictEqual(invalidApproveAfterFulfill.ok, false);
  assert.strictEqual(invalidApproveAfterFulfill.code, 'INVALID_STATUS');

  // 3. Disable points for emp-perf-1 -> manual adjustment and bonus claim fail with POINTS_DISABLED
  const saveProfRes = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'save_profiles',
    profiles: [
      { employeeId: 'emp-mgr-1', pointsRole: 'manager', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: true },
      { employeeId: 'emp-perf-1', pointsRole: 'performer', monthlyBaseOverride: null, timeEarningOverride: null, minutesPerPointOverride: null, pointsEnabled: false },
    ],
    commandId: 'cmd-prof-dis',
  });
  assert.strictEqual(saveProfRes.ok, true);

  const blockedAdj = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_award',
    amount: 10,
    reasonId: 'reason-clean',
    reasonSnapshot: 'Чиста робота без правок',
    comment: 'Має бути заблоковано',
    commandId: 'cmd-blocked-adj',
  });
  assert.strictEqual(blockedAdj.ok, false);
  assert.strictEqual(blockedAdj.code, 'POINTS_DISABLED');

  const blockedClaim = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'claim_bonus',
    employeeId: 'emp-perf-1',
    bonusId: 'bon-coffee',
    quantity: 1,
    commandId: 'cmd-blocked-claim',
  });
  assert.strictEqual(blockedClaim.ok, false);
  assert.strictEqual(blockedClaim.code, 'POINTS_DISABLED');

  // 4. Authoritative server close_period ignores forged client totals and rejects double close
  const curMk = '2026-11';
  const forgedPeriodClose = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'close_period',
    employeeId: 'emp-mgr-1',
    monthKey: curMk,
    earnedPoints: 999999,
    commandId: 'cmd-close-1',
  });
  assert.strictEqual(forgedPeriodClose.ok, true);
  assert.notStrictEqual(forgedPeriodClose.period.earned_points, 999999);

  const doubleClose = sandbox.gasExecutePointsCommand('sheet-guard', {
    type: 'close_period',
    employeeId: 'emp-mgr-1',
    monthKey: curMk,
    commandId: 'cmd-close-2',
  });
  assert.strictEqual(doubleClose.ok, false);
  assert.strictEqual(doubleClose.code, 'PERIOD_ALREADY_CLOSED');
});

runTest('G07: Public Write Mode (BYO standalone) - configurePointsAnonymousSpreadsheet_ & allowed anonymous award/deduction/neutral self-report', () => {
  const byoSheet = createPointsMockSpreadsheet({ id: 'sheet-byo-main', name: 'Allonsy Main', ownerEmail: 'owner@example.com' });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [byoSheet],
    activeSpreadsheet: null, // Standalone BYO GAS deployment (no container-bound spreadsheet)
    scriptProperties: {},
    activeUserEmail: '', // Anonymous visitor
  });

  // Private configurator is blocked from external RPC dispatch
  const rpcBlocked = sandbox.gasHandleRpc_({
    method: 'configurePointsAnonymousSpreadsheet_',
    spreadsheetInput: 'sheet-byo-main',
    args: ['sheet-byo-main'],
  });
  assert.strictEqual(rpcBlocked.ok, false);
  assert.strictEqual(rpcBlocked.code, 'GAS_METHOD_BLOCKED');

  // Owner configures allowlist in Apps Script using full connected Google Sheet URL
  const sheetUrl = 'https://docs.google.com/spreadsheets/d/sheet-byo-main/edit#gid=0';
  const cfgRes = sandbox.configurePointsAnonymousSpreadsheet_(sheetUrl);
  assert.strictEqual(cfgRes.ok, true);
  assert.strictEqual(sandbox._propStore.POINTS_ANONYMOUS_SPREADSHEET_ID, 'sheet-byo-main');

  // 1. Anonymous manual_award via full URL succeeds with audit & snapshot
  const awardRes = sandbox.gasExecutePointsCommand(sheetUrl, {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_award',
    amount: 15,
    reasonId: 'reason-clean',
    reasonSnapshot: 'Чиста робота без правок',
    comment: 'Публічний нагородний бонус',
    commandId: 'cmd-anon-byo-award-1',
  });
  assert.strictEqual(awardRes.ok, true);
  assert.strictEqual(awardRes.transaction.pointsDelta, 15);
  assert.strictEqual(awardRes.transaction.actorEmployeeId, 'anonymous@visitor');

  // Idempotent replay of same commandId does not duplicate ledger row
  const awardDup = sandbox.gasExecutePointsCommand(sheetUrl, {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_award',
    amount: 15,
    reasonId: 'reason-clean',
    reasonSnapshot: 'Чиста робота без правок',
    comment: 'Публічний нагородний бонус',
    commandId: 'cmd-anon-byo-award-1',
  });
  assert.strictEqual(awardDup.ok, true);
  assert.strictEqual(awardDup.idempotent, true);

  // 2. Anonymous manual_deduction succeeds & duplicate penalty guard remains enforced
  const dedRes = sandbox.gasExecutePointsCommand('sheet-byo-main', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_deduction',
    amount: 5,
    reasonId: 'reason-miss',
    reasonSnapshot: 'Пропущена помилка',
    comment: 'Неопрацьований чекліст',
    commandId: 'cmd-anon-byo-ded-1',
  });
  assert.strictEqual(dedRes.ok, true);
  assert.strictEqual(dedRes.transaction.pointsDelta, -5);

  const dupDed = sandbox.gasExecutePointsCommand('sheet-byo-main', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_deduction',
    amount: 5,
    reasonId: 'reason-miss',
    reasonSnapshot: 'Пропущена помилка',
    comment: 'неопрацьований чекліст',
    commandId: 'cmd-anon-byo-ded-2',
  });
  assert.strictEqual(dupDed.ok, false);
  assert.strictEqual(dupDed.code, 'DUPLICATE_PENALTY');

  // 3. Anonymous neutral_self_report succeeds with 0 delta
  const selfRes = sandbox.gasExecutePointsCommand('sheet-byo-main', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'neutral_self_report',
    amount: 99,
    reasonId: 'reason-self',
    reasonSnapshot: 'Самостійне виправлення',
    comment: 'Виправив самостійно до рев’ю',
    commandId: 'cmd-anon-byo-self-1',
  });
  assert.strictEqual(selfRes.ok, true);
  assert.strictEqual(selfRes.transaction.pointsDelta, 0);
  assert.strictEqual(byoSheet.getSheetByName('Операції балів')._rows.length, 4); // header + 3 txs
  assert.strictEqual(byoSheet.getSheetByName('Журнал змін')._rows.length, 4); // header + 3 audit rows
});

runTest('G08: Public Write Mode - Rejected anonymous mismatched sheet, non-allowed opType, and signed-in non-admin bypass', () => {
  const allowedSheet = createPointsMockSpreadsheet({ id: 'sheet-byo-main', ownerEmail: 'owner@example.com' });
  const otherSheet = createPointsMockSpreadsheet({ id: 'sheet-other-target', ownerEmail: 'other@example.com' });
  const sandboxAnon = createPointsGasSandbox({
    spreadsheets: [allowedSheet, otherSheet],
    activeSpreadsheet: null,
    scriptProperties: { POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-byo-main' },
    activeUserEmail: '', // Anonymous visitor
  });

  // Targeting another spreadsheet must fail closed before writing or opening target
  const otherRes = sandboxAnon.gasExecutePointsCommand('sheet-other-target', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_award',
    amount: 15,
    reasonId: 'reason-clean',
    reasonSnapshot: 'Чиста робота без правок',
    comment: 'Спроба запису в чужу таблицю',
    commandId: 'cmd-anon-other-1',
  });
  assert.strictEqual(otherRes.ok, false);
  assert.strictEqual(otherRes.code, 'ANONYMOUS_SHEET_MISMATCH');
  assert.strictEqual(otherSheet.getSheetByName('Операції балів')._rows.length, 1);

  // Attempting to smuggle non-manual operationType via manual_adjustment fails closed
  const smuggleOpRes = sandboxAnon.gasExecutePointsCommand('sheet-byo-main', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'monthly_allocation',
    amount: 100,
    reasonId: 'reason-clean',
    comment: 'Підміна типу операції',
    commandId: 'cmd-anon-bad-op',
  });
  assert.strictEqual(smuggleOpRes.ok, false);
  assert.strictEqual(smuggleOpRes.code, 'AUTH_REQUIRED_PRIVILEGED_MUTATION');

  // Signed-in non-owner/editor user cannot bypass editor check via anonymous mode even on allowlisted sheet
  const sandboxSignedInNonAdmin = createPointsGasSandbox({
    spreadsheets: [allowedSheet],
    activeSpreadsheet: null,
    scriptProperties: { POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-byo-main' },
    activeUserEmail: 'olena@example.com',
  });
  const nonAdminRes = sandboxSignedInNonAdmin.gasExecutePointsCommand('sheet-byo-main', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_award',
    amount: 10,
    reasonId: 'reason-clean',
    comment: 'Користувач без прав редактора',
    commandId: 'cmd-nonadmin-1',
  });
  assert.strictEqual(nonAdminRes.ok, false);
  assert.strictEqual(nonAdminRes.code, 'FORBIDDEN_PRIVILEGED_MUTATION');
});

runTest('G09: Public Write Mode - Rejected all anonymous admin/config/sync/period/claim commands even on allowlisted sheet', () => {
  const allowedSheet = createPointsMockSpreadsheet({ id: 'sheet-byo-main', ownerEmail: 'owner@example.com' });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [allowedSheet],
    activeSpreadsheet: null,
    scriptProperties: { POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-byo-main' },
    activeUserEmail: '', // Anonymous visitor
  });

  const privilegedCmds = [
    { type: 'save_roles', roles: [], commandId: 'cmd-anon-roles' },
    { type: 'save_profiles', profiles: [], commandId: 'cmd-anon-profiles' },
    { type: 'save_reasons', reasons: [], commandId: 'cmd-anon-reasons' },
    { type: 'save_eligibility', rules: [], commandId: 'cmd-anon-elig' },
    { type: 'ensure_monthly_allocations', monthKey: '2026-11', commandId: 'cmd-anon-alloc' },
    { type: 'sync_time_earning', commandId: 'cmd-anon-sync' },
    { type: 'close_period', employeeId: 'emp-perf-1', monthKey: '2026-11', commandId: 'cmd-anon-close' },
    { type: 'reverse_transaction', transactionId: 'ptx-1', comment: 'Сторно', commandId: 'cmd-anon-rev' },
    { type: 'transition_claim', claimId: 'claim-1', nextStatus: 'approved', commandId: 'cmd-anon-tr-approve' },
    { type: 'claim_bonus', employeeId: 'emp-perf-1', bonusId: 'bon-coffee', quantity: 1, commandId: 'cmd-anon-claim' },
  ];

  for (const cmd of privilegedCmds) {
    const res = sandbox.gasExecutePointsCommand('sheet-byo-main', cmd);
    assert.strictEqual(res.ok, false, `Expected ${cmd.type} to fail for anonymous caller`);
    assert.strictEqual(res.code, 'AUTH_REQUIRED_PRIVILEGED_MUTATION', `Unexpected code for ${cmd.type}: ${res.code}`);
  }
});

runTest('G10: Signed-in owner/editor retains BYO multi-sheet read & privileged write access alongside POINTS_ANONYMOUS_SPREADSHEET_ID', () => {
  const mainSheet = createPointsMockSpreadsheet({ id: 'sheet-byo-main', ownerEmail: 'owner@example.com' });
  const secondByoSheet = createPointsMockSpreadsheet({ id: 'sheet-byo-second', ownerEmail: 'owner@example.com' });
  const sandbox = createPointsGasSandbox({
    spreadsheets: [mainSheet, secondByoSheet],
    activeSpreadsheet: null,
    scriptProperties: { POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-byo-main' },
    activeUserEmail: 'owner@example.com',
  });

  // Owner can still read & execute admin/manual commands on second BYO sheet
  const loadSecond = sandbox.gasLoadAllData('sheet-byo-second');
  assert.strictEqual(loadSecond.ok, true);
  assert.strictEqual(loadSecond.pointsReasons.length, 4);

  const allocSecond = sandbox.gasExecutePointsCommand('sheet-byo-second', {
    type: 'ensure_monthly_allocations',
    monthKey: '2026-11',
    commandId: 'cmd-owner-byo-2',
  });
  assert.strictEqual(allocSecond.ok, true);

  const awardSecond = sandbox.gasExecutePointsCommand('sheet-byo-second', {
    type: 'manual_adjustment',
    employeeId: 'emp-perf-1',
    operationType: 'manual_award',
    amount: 20,
    reasonId: 'reason-clean',
    reasonSnapshot: 'Чиста робота без правок',
    comment: 'Власник у другій BYO таблиці',
    commandId: 'cmd-owner-byo-award-2',
  });
  assert.strictEqual(awardSecond.ok, true);
  assert.strictEqual(awardSecond.transaction.actorEmployeeId, 'owner@example.com');
});

runTest('G11: Anonymous transition_claim marks existing approved request as fulfilled without re-deducting points, preserves dates/history, and enforces idempotency', () => {
  const ss = createPointsMockSpreadsheet({ id: 'sheet-bound-status', ownerEmail: 'owner@example.com' });
  const txSheet = ss.getSheetByName('Операції балів');
  const claimsSheet = ss.getSheetByName('Отримані бонуси');
  const auditSheet = ss.getSheetByName('Журнал змін');

  // Seed ledger award + spend + existing approved bonus claim
  txSheet.appendRow(['ptx-award-1', 'emp-perf-1', 'monthly_allocation', 60, 'base', 'Місячна база', '', '', '', '', '2026-11-01T08:00:00.000Z', '2026-11-01T08:00:00.000Z', 'owner@example.com', 'cmd-aw-1', '', '2026-11', '2027-01-01T00:00:00.000Z']);
  txSheet.appendRow(['ptx-spend-1', 'emp-perf-1', 'reward_spend', -40, 'bonus:bon-coffee', 'Бонус: Кава (×1)', 'Запит', '', '', '', '2026-11-10T10:00:00.000Z', '2026-11-10T10:00:00.000Z', 'owner@example.com', 'cmd-sp-1', '', '2026-11', '']);
  claimsSheet.appendRow([
    'claim-101', 'bon-coffee', 'Кава', 'emp-perf-1', 1, 40, 40,
    '2026-11-10T10:00:00.000Z', 'approved', '', 'Оригінальний коментар',
    'cmd-claim-101', '2026-11-10T10:05:00.000Z', 'owner@example.com',
    '2026-11-10T10:05:00.000Z', 'ptx-spend-1', 'elig-1',
  ]);
  const txCountBefore = txSheet._rows.length;

  const sandboxAnon = createPointsGasSandbox({
    spreadsheets: [ss],
    activeSpreadsheet: ss,
    scriptProperties: {
      BOUND_SPREADSHEET_ID: 'sheet-bound-status',
      POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-bound-status',
    },
    activeUserEmail: '', // anonymous caller
  });

  const fulfillRes = sandboxAnon.gasExecutePointsCommand('sheet-bound-status', {
    type: 'transition_claim',
    claimId: 'claim-101',
    nextStatus: 'fulfilled',
    comment: 'Видано особисто',
    commandId: 'cmd-mark-issued-101',
  });
  assert.strictEqual(fulfillRes.ok, true);
  assert.strictEqual(fulfillRes.claim.status, 'fulfilled');
  assert.ok(fulfillRes.claim.fulfilledAtUtc, 'fulfilledAtUtc must be populated');
  assert.strictEqual(fulfillRes.claim.requestedAtUtc, '2026-11-10T10:00:00.000Z');
  assert.strictEqual(fulfillRes.claim.approvedByEmployeeId, 'owner@example.com');
  assert.strictEqual(fulfillRes.claim.approvedAtUtc, '2026-11-10T10:05:00.000Z');
  assert.strictEqual(fulfillRes.claim.pointsTransactionId, 'ptx-spend-1');
  assert.ok(fulfillRes.claim.comment.includes('Оригінальний коментар'));
  assert.ok(fulfillRes.claim.comment.includes('Видано особисто'));

  // Must NEVER deduct points again
  assert.strictEqual(txSheet._rows.length, txCountBefore);
  assert.strictEqual(auditSheet._rows.length, 2); // header + 1 audit row
  assert.ok(String(auditSheet._rows[1][6]).includes('anonymous@visitor'));

  const fulfilledAtFirst = fulfillRes.claim.fulfilledAtUtc;

  // Idempotent replay with same commandId -> ok: true, idempotent: true, unchanged dates & audit count
  const replaySameCmd = sandboxAnon.gasExecutePointsCommand('sheet-bound-status', {
    type: 'transition_claim',
    claimId: 'claim-101',
    nextStatus: 'fulfilled',
    comment: 'Видано особисто',
    commandId: 'cmd-mark-issued-101',
  });
  assert.strictEqual(replaySameCmd.ok, true);
  assert.strictEqual(replaySameCmd.idempotent, true);
  assert.strictEqual(replaySameCmd.claim.fulfilledAtUtc, fulfilledAtFirst);
  assert.strictEqual(txSheet._rows.length, txCountBefore);
  assert.strictEqual(auditSheet._rows.length, 2);

  // Different commandId on already-fulfilled claim -> INVALID_STATUS and no overwrite
  const replayDiffCmd = sandboxAnon.gasExecutePointsCommand('sheet-bound-status', {
    type: 'transition_claim',
    claimId: 'claim-101',
    nextStatus: 'fulfilled',
    commandId: 'cmd-mark-issued-101-dup',
  });
  assert.strictEqual(replayDiffCmd.ok, false);
  assert.strictEqual(replayDiffCmd.code, 'INVALID_STATUS');
  assert.strictEqual(auditSheet._rows.length, 2);

  // Trying to revert fulfilled -> approved anonymously is blocked with AUTH_REQUIRED_PRIVILEGED_MUTATION
  const revertApprove = sandboxAnon.gasExecutePointsCommand('sheet-bound-status', {
    type: 'transition_claim',
    claimId: 'claim-101',
    nextStatus: 'approved',
    commandId: 'cmd-revert-101',
  });
  assert.strictEqual(revertApprove.ok, false);
  assert.strictEqual(revertApprove.code, 'AUTH_REQUIRED_PRIVILEGED_MUTATION');
});

runTest('G12: Anonymous cancellation refunds once, retains dates/audit, blocks double refund, and respects expiry rules', () => {
  const ss = createPointsMockSpreadsheet({ id: 'sheet-bound-cancel', ownerEmail: 'owner@example.com' });
  const txSheet = ss.getSheetByName('Операції балів');
  const claimsSheet = ss.getSheetByName('Отримані бонуси');
  const auditSheet = ss.getSheetByName('Журнал змін');

  // Claim 1: spent from EXPIRED January points (expired 2025-03-01)
  txSheet.appendRow(['ptx-old-award', 'emp-perf-1', 'monthly_allocation', 40, 'base', 'Січень 2025', '', '', '', '', '2025-01-05T08:00:00.000Z', '2025-01-05T08:00:00.000Z', 'owner@example.com', 'cmd-old-aw', '', '2025-01', '2025-03-01T00:00:00.000Z']);
  txSheet.appendRow(['ptx-old-spend', 'emp-perf-1', 'reward_spend', -40, 'bonus:bon-coffee', 'Бонус: Кава (×1)', '', '', '', '', '2025-01-10T10:00:00.000Z', '2025-01-10T10:00:00.000Z', 'owner@example.com', 'cmd-old-sp', '', '2025-01', '']);
  claimsSheet.appendRow([
    'claim-exp-1', 'bon-coffee', 'Кава', 'emp-perf-1', 1, 40, 40,
    '2025-01-10T10:00:00.000Z', 'fulfilled', '2025-01-11T12:00:00.000Z', 'Старе видане',
    'cmd-claim-exp-1', '2025-01-11T12:00:00.000Z', 'owner@example.com',
    '2025-01-10T11:00:00.000Z', 'ptx-old-spend', 'elig-1',
  ]);

  const sandboxAnon = createPointsGasSandbox({
    spreadsheets: [ss],
    activeSpreadsheet: ss,
    scriptProperties: {
      BOUND_SPREADSHEET_ID: 'sheet-bound-cancel',
      POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-bound-cancel',
    },
    activeUserEmail: '',
  });

  const cancelRes = sandboxAnon.gasExecutePointsCommand('sheet-bound-cancel', {
    type: 'transition_claim',
    claimId: 'claim-exp-1',
    nextStatus: 'cancelled',
    comment: 'Скасовано помилкове',
    commandId: 'cmd-cancel-exp-1',
  });
  assert.strictEqual(cancelRes.ok, true);
  assert.strictEqual(cancelRes.claim.status, 'cancelled');
  assert.strictEqual(cancelRes.claim.requestedAtUtc, '2025-01-10T10:00:00.000Z');
  assert.strictEqual(cancelRes.claim.approvedAtUtc, '2025-01-10T11:00:00.000Z');
  assert.strictEqual(cancelRes.claim.fulfilledAtUtc, '2025-01-11T12:00:00.000Z');
  assert.ok(cancelRes.refundTransaction);
  assert.strictEqual(cancelRes.refundTransaction.reversalOfTransactionId, 'ptx-old-spend');
  assert.strictEqual(cancelRes.refundTransaction.expiresAtUtc, '');
  assert.strictEqual(txSheet._rows.length, 4); // header + award + spend + 1 refund
  assert.strictEqual(auditSheet._rows.length, 2);

  // Verify expiry rule: cancelling claim funded by EXPIRED points must NOT resurrect balance!
  const loadedAfterCancel = sandboxAnon.gasLoadAllData('sheet-bound-cancel');
  const perfWallet = engine.computeEmployeePointsState(
    'emp-perf-1',
    engine.resolveEffectiveEmployeePointsConfig('emp-perf-1', loadedAfterCancel.pointsRoles, loadedAfterCancel.pointsProfiles),
    loadedAfterCancel.pointsTransactions,
    new Date('2026-12-30T12:00:00.000Z')
  );
  assert.strictEqual(perfWallet.availablePoints, 0);

  // Idempotent replay with same commandId creates no second refund or audit row
  const replaySame = sandboxAnon.gasExecutePointsCommand('sheet-bound-cancel', {
    type: 'transition_claim',
    claimId: 'claim-exp-1',
    nextStatus: 'cancelled',
    commandId: 'cmd-cancel-exp-1',
  });
  assert.strictEqual(replaySame.ok, true);
  assert.strictEqual(replaySame.idempotent, true);
  assert.strictEqual(txSheet._rows.length, 4);
  assert.strictEqual(auditSheet._rows.length, 2);

  // Second cancel with different commandId fails closed and creates no second refund
  const replayDiff = sandboxAnon.gasExecutePointsCommand('sheet-bound-cancel', {
    type: 'transition_claim',
    claimId: 'claim-exp-1',
    nextStatus: 'cancelled',
    commandId: 'cmd-cancel-exp-1-second',
  });
  assert.strictEqual(replayDiff.ok, false);
  assert.strictEqual(replayDiff.code, 'INVALID_STATUS');
  assert.strictEqual(txSheet._rows.length, 4);
  assert.strictEqual(auditSheet._rows.length, 2);

  // Re-opening cancelled claim to fulfilled is blocked
  const reopen = sandboxAnon.gasExecutePointsCommand('sheet-bound-cancel', {
    type: 'transition_claim',
    claimId: 'claim-exp-1',
    nextStatus: 'fulfilled',
    commandId: 'cmd-reopen-exp-1',
  });
  assert.strictEqual(reopen.ok, false);
  assert.strictEqual(reopen.code, 'INVALID_STATUS');
});

runTest('G13: Strict guards on anonymous transition_claim (unconfigured sheet, wrong sheet, conflict, invalid/missing/duplicate ID, invalid status, signed-in non-admin)', () => {
  const allowedSheet = createPointsMockSpreadsheet({ id: 'sheet-allowed-tr', ownerEmail: 'owner@example.com' });
  const otherSheet = createPointsMockSpreadsheet({ id: 'sheet-other-tr', ownerEmail: 'other@example.com' });
  const claimsSheet = allowedSheet.getSheetByName('Отримані бонуси');
  claimsSheet.appendRow(['claim-dup', 'bon-coffee', 'Кава', 'emp-perf-1', 1, 40, 40, '2026-11-10T10:00:00.000Z', 'approved', '', '', 'c1', '2026-11-10T10:00:00.000Z', '', '', '', '']);
  claimsSheet.appendRow(['claim-dup', 'bon-coffee', 'Кава', 'emp-perf-1', 1, 40, 40, '2026-11-10T10:00:00.000Z', 'approved', '', '', 'c2', '2026-11-10T10:00:00.000Z', '', '', '', '']);

  // 1. Unconfigured POINTS_ANONYMOUS_SPREADSHEET_ID (even with BOUND_SPREADSHEET_ID set)
  const unconfSandbox = createPointsGasSandbox({
    spreadsheets: [allowedSheet],
    activeSpreadsheet: allowedSheet,
    scriptProperties: { BOUND_SPREADSHEET_ID: 'sheet-allowed-tr' },
    activeUserEmail: '',
  });
  const unconfRes = unconfSandbox.gasExecutePointsCommand('sheet-allowed-tr', {
    type: 'transition_claim',
    claimId: 'claim-1',
    nextStatus: 'fulfilled',
    commandId: 'cmd-unconf',
  });
  assert.strictEqual(unconfRes.ok, false);
  assert.strictEqual(unconfRes.code, 'ANONYMOUS_WRITES_NOT_CONFIGURED');

  // 2. Mismatched target spreadsheet
  const anonSandbox = createPointsGasSandbox({
    spreadsheets: [allowedSheet, otherSheet],
    activeSpreadsheet: allowedSheet,
    scriptProperties: {
      BOUND_SPREADSHEET_ID: 'sheet-allowed-tr',
      POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-allowed-tr',
    },
    activeUserEmail: '',
  });
  const wrongSheetRes = anonSandbox.gasExecutePointsCommand('sheet-other-tr', {
    type: 'transition_claim',
    claimId: 'claim-1',
    nextStatus: 'fulfilled',
    commandId: 'cmd-wrong-sheet',
  });
  assert.strictEqual(wrongSheetRes.ok, false);
  assert.strictEqual(wrongSheetRes.code, 'ANONYMOUS_SHEET_MISMATCH');

  // 3. Conflicting BOUND_SPREADSHEET_ID and POINTS_ANONYMOUS_SPREADSHEET_ID
  const conflictSandbox = createPointsGasSandbox({
    spreadsheets: [allowedSheet, otherSheet],
    activeSpreadsheet: allowedSheet,
    scriptProperties: {
      BOUND_SPREADSHEET_ID: 'sheet-other-tr',
      POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-allowed-tr',
    },
    activeUserEmail: '',
  });
  const conflictRes = conflictSandbox.gasExecutePointsCommand('sheet-allowed-tr', {
    type: 'transition_claim',
    claimId: 'claim-1',
    nextStatus: 'fulfilled',
    commandId: 'cmd-conflict',
  });
  assert.strictEqual(conflictRes.ok, false);
  assert.strictEqual(conflictRes.code, 'ANONYMOUS_SHEET_MISMATCH');

  // 4. Missing/invalid/unknown/duplicate claimId
  const emptyIdRes = anonSandbox.gasExecutePointsCommand('sheet-allowed-tr', {
    type: 'transition_claim',
    claimId: '   ',
    nextStatus: 'fulfilled',
    commandId: 'cmd-empty-id',
  });
  assert.strictEqual(emptyIdRes.ok, false);
  assert.strictEqual(emptyIdRes.code, 'VALIDATION_ERROR');

  const notFoundRes = anonSandbox.gasExecutePointsCommand('sheet-allowed-tr', {
    type: 'transition_claim',
    claimId: 'claim-nonexistent',
    nextStatus: 'fulfilled',
    commandId: 'cmd-not-found',
  });
  assert.strictEqual(notFoundRes.ok, false);
  assert.strictEqual(notFoundRes.code, 'NOT_FOUND');

  const dupIdRes = anonSandbox.gasExecutePointsCommand('sheet-allowed-tr', {
    type: 'transition_claim',
    claimId: 'claim-dup',
    nextStatus: 'fulfilled',
    commandId: 'cmd-dup-id',
  });
  assert.strictEqual(dupIdRes.ok, false);
  assert.strictEqual(dupIdRes.code, 'DUPLICATE_CLAIM_ID');

  // 5. Disallowed nextStatus ('requested', 'approved', bogus)
  for (const badStatus of ['requested', 'approved', 'issued', '']) {
    const badRes = anonSandbox.gasExecutePointsCommand('sheet-allowed-tr', {
      type: 'transition_claim',
      claimId: 'claim-dup',
      nextStatus: badStatus,
      commandId: `cmd-bad-${badStatus}`,
    });
    assert.strictEqual(badRes.ok, false);
    assert.strictEqual(badRes.code, 'AUTH_REQUIRED_PRIVILEGED_MUTATION');
  }

  // 6. Signed-in non-admin user still blocked with FORBIDDEN_PRIVILEGED_MUTATION
  const nonAdminSandbox = createPointsGasSandbox({
    spreadsheets: [allowedSheet],
    activeSpreadsheet: allowedSheet,
    scriptProperties: {
      BOUND_SPREADSHEET_ID: 'sheet-allowed-tr',
      POINTS_ANONYMOUS_SPREADSHEET_ID: 'sheet-allowed-tr',
    },
    activeUserEmail: 'olena@example.com',
  });
  const nonAdminRes = nonAdminSandbox.gasExecutePointsCommand('sheet-allowed-tr', {
    type: 'transition_claim',
    claimId: 'claim-dup',
    nextStatus: 'fulfilled',
    commandId: 'cmd-nonadmin-tr',
  });
  assert.strictEqual(nonAdminRes.ok, false);
  assert.strictEqual(nonAdminRes.code, 'FORBIDDEN_PRIVILEGED_MUTATION');
});

runTest('G14: BonusesView UI text accurately describes external fulfillment and status marking vs Google-authenticated actions', () => {
  const bonusesViewCode = fs.readFileSync('src/components/BonusesView.tsx', 'utf8');
  assert(!bonusesViewCode.includes('Погодження, виконання, скасування та видача бонусів перевіряються на сервері через особу Google'));
  assert(bonusesViewCode.includes('поза застосунком'));
  assert(bonusesViewCode.includes('POINTS_ANONYMOUS_SPREADSHEET_ID'));
  assert(bonusesViewCode.includes('AUTH_REQUIRED_PRIVILEGED_MUTATION'));
});

// Clean up temporary directory
fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(`\n--- TEST SUMMARY: ${passedCount} PASSED, ${failedCount} FAILED ---`);
if (failedCount > 0) process.exit(1);
