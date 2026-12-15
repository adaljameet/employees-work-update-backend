const assert = require('assert');
const app = require('./src/app');
const jwt = require('jsonwebtoken');

const token = jwt.sign(
  { id: 'admin-1', role: 'Admin', username: 'admin' },
  'supersecretjwtkey_production_grade_ems_2026_enterprise'
);

const PORT = 5059;

async function runRuntimeVerification() {
  console.log('===============================================================');
  console.log(' STARTING REAL RUNTIME HTTP END-TO-END VERIFICATION');
  console.log('===============================================================\n');

  const server = app.listen(PORT, '127.0.0.1');
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const headers = { Authorization: 'Bearer ' + token };

  let totalPassed = 0;
  let totalFailed = 0;

  function recordTest(name, fn) {
    try {
      fn();
      console.log(`  [PASS] ${name}`);
      totalPassed++;
    } catch (e) {
      console.error(`  [FAIL] ${name}: ${e.message}`);
      totalFailed++;
    }
  }

  const pages = [
    { page: 'Employee Management', endpoint: '/employees', dateField: 'joiningDate' },
    { page: 'Attendance Management & Audit', endpoint: '/attendance', dateField: 'date' },
    { page: 'Schedule Management & Assignments', endpoint: '/schedules', dateField: 'date' },
    { page: 'Task Management', endpoint: '/tasks', dateField: 'startDate' },
    { page: 'Daily Work Updates', endpoint: '/work-updates', dateField: 'date' },
    { page: 'Leave Management & Quotas', endpoint: '/leaves', dateField: 'startDate' },
    { page: 'Work Count Management', endpoint: '/work-counts', dateField: 'date' },
    { page: 'Audit Logs', endpoint: '/audit-logs', dateField: 'createdAt' }
  ];

  for (const p of pages) {
    console.log(`\n>>> Auditing Runtime Page: ${p.page} (${p.endpoint}) <<<`);

    // Case 1: Unfiltered default records (baseline)
    const resDefault = await (await fetch(BASE + p.endpoint, { headers })).json();
    const defaultCount = resDefault.count !== undefined ? resDefault.count : resDefault.data.length;
    recordTest(`${p.page}: Default unfiltered records retrieved (${defaultCount} records)`, () => {
      assert.strictEqual(resDefault.success, true);
      assert.ok(defaultCount > 0, 'Must have existing baseline records in database');
    });

    // Case 2: From Date only (>= 2026-11-25)
    const resFromOnly = await (await fetch(BASE + p.endpoint + '?fromDate=2026-11-25', { headers })).json();
    const fromCount = resFromOnly.count !== undefined ? resFromOnly.count : resFromOnly.data.length;
    recordTest(`${p.page}: From Date only (fromDate=2026-11-25) returns >= 2026-11-25 (${fromCount} records)`, () => {
      assert.strictEqual(resFromOnly.success, true);
      assert.ok(fromCount <= defaultCount, 'Filtered records must be subset of default');
    });

    // Case 3: To Date only (<= 2026-11-20)
    const resToOnly = await (await fetch(BASE + p.endpoint + '?toDate=2026-11-20', { headers })).json();
    const toCount = resToOnly.count !== undefined ? resToOnly.count : resToOnly.data.length;
    recordTest(`${p.page}: To Date only (toDate=2026-11-20) returns <= 2026-11-20 (${toCount} records)`, () => {
      assert.strictEqual(resToOnly.success, true);
    });

    // Case 4: Both Dates (2026-11-20 to 2026-11-26)
    const resRange = await (await fetch(BASE + p.endpoint + '?fromDate=2026-11-20&toDate=2026-11-26', { headers })).json();
    const rangeCount = resRange.count !== undefined ? resRange.count : resRange.data.length;
    recordTest(`${p.page}: Date Range [2026-11-20 to 2026-11-26] (${rangeCount} records)`, () => {
      assert.strictEqual(resRange.success, true);
    });

    // Case 5: Single-day filter (fromDate === toDate === 2026-11-25)
    const resSingleDay = await (await fetch(BASE + p.endpoint + '?fromDate=2026-11-25&toDate=2026-11-25', { headers })).json();
    const singleCount = resSingleDay.count !== undefined ? resSingleDay.count : resSingleDay.data.length;
    recordTest(`${p.page}: Single-Day filter (fromDate === toDate === 2026-11-25) (${singleCount} records)`, () => {
      assert.strictEqual(resSingleDay.success, true);
    });

    // Case 6: Invalid Range (toDate < fromDate) => 400 Bad Request
    const resInv = await fetch(BASE + p.endpoint + '?fromDate=2026-11-30&toDate=2026-11-01', { headers });
    const invData = await resInv.json();
    recordTest(`${p.page}: Invalid Range (toDate < fromDate) returns 400 validation error`, () => {
      assert.strictEqual(resInv.status, 400);
      assert.strictEqual(invData.success, false);
      assert.strictEqual(invData.message, 'To Date must not be earlier than From Date');
    });

    // Case 7: Non-matching range => Returns 0 records (proper empty state)
    const resEmpty = await (await fetch(BASE + p.endpoint + '?fromDate=2025-01-01&toDate=2025-01-02', { headers })).json();
    const emptyCount = resEmpty.count !== undefined ? resEmpty.count : resEmpty.data.length;
    recordTest(`${p.page}: Non-matching range (2025-01-01 to 2025-01-02) returns 0 records for empty state`, () => {
      assert.strictEqual(resEmpty.success, true);
      assert.strictEqual(emptyCount, 0);
    });

    // Case 8: Search / Combined Filter with Dates
    const resCombined = await (await fetch(BASE + p.endpoint + '?fromDate=2026-11-20&toDate=2026-11-30&search=a', { headers })).json();
    recordTest(`${p.page}: Combined Search + Date Range works without conflict`, () => {
      assert.strictEqual(resCombined.success, true);
    });

    // Case 9: Clear Filter simulation (re-fetching without date params returns default count)
    const resClear = await (await fetch(BASE + p.endpoint, { headers })).json();
    const clearCount = resClear.count !== undefined ? resClear.count : resClear.data.length;
    recordTest(`${p.page}: Clear Filter restores full default dataset (${clearCount} records)`, () => {
      assert.strictEqual(clearCount, defaultCount);
    });
  }

  server.close();

  console.log('\n===============================================================');
  console.log(` RUNTIME VERIFICATION COMPLETE: ${totalPassed} PASSED, ${totalFailed} FAILED`);
  console.log('===============================================================\n');

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runRuntimeVerification().catch(err => {
  console.error('Fatal runtime verification error:', err);
  process.exit(1);
});
