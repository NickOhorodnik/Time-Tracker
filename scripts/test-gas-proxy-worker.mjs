import fs from 'node:fs';
import assert from 'node:assert';

console.log('--- STARTING GAS PROXY WORKER TEST SUITE ---');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`[PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`[FAIL] ${name}: ${err.message}`);
    failed++;
  }
}

const workerCode = fs.readFileSync('worker/gas-proxy.js', 'utf8');

test('Worker validates ALLOWED_GAS_METHODS and GAS_URL_PATH', () => {
  assert(workerCode.includes('ALLOWED_GAS_METHODS'));
  assert(workerCode.includes('GAS_URL_PATH'));
  assert(workerCode.includes('script.google.com'));
});

test('Worker handles manual redirect (302/303/307/308) and googleusercontent.com response', () => {
  assert(workerCode.includes("redirect: 'manual'"));
  assert(workerCode.includes('googleusercontent.com'));
  assert(workerCode.includes('location'));
});

test('Worker preserves security guards (Origin, Content-Length limit, readOnly guard)', () => {
  assert(workerCode.includes('APP_ORIGIN'));
  assert(workerCode.includes('REQUEST_TOO_LARGE'));
  assert(workerCode.includes('READ_ONLY_MODE'));
});

test('Worker allows gasExecutePointsCommand while keeping it out of GAS_READ_METHODS', () => {
  const readMethodsMatch = workerCode.match(/const GAS_READ_METHODS = new Set\(\[([\s\S]*?)\]\);/);
  assert(readMethodsMatch, 'GAS_READ_METHODS must be declared');
  assert(workerCode.includes("'gasExecutePointsCommand'"));
  assert(!readMethodsMatch[1].includes("'gasExecutePointsCommand'"));
});

console.log(`\n--- TEST SUMMARY: ${passed} PASSED, ${failed} FAILED ---`);
if (failed > 0) process.exit(1);
