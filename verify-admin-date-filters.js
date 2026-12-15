const assert = require('assert');
const { getCollection } = require('./src/utils/dbStore');
const attendanceCtrl = require('./src/controllers/attendanceController');
const taskWorkCtrl = require('./src/controllers/taskWorkController');
const leaveCtrl = require('./src/controllers/leaveController');
const workCountCtrl = require('./src/controllers/workCountController');
const employeeCtrl = require('./src/controllers/employeeController');

// Helper to mock express req/res
function mockReqRes(query = {}, user = { role: 'Admin', username: 'admin@company.com' }) {
  let statusCode = 200;
  let jsonResult = null;
  const req = { query, user };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(data) {
      jsonResult = data;
      return this;
    }
  };
  return { req, res, getStatus: () => statusCode, getJson: () => jsonResult };
}

async function runTests() {
  console.log('=== STARTING EXTENDED DATE FILTER VERIFICATION ===\n');

  let passed = 0;
  let failed = 0;

  function test(name, fn) {
    try {
      fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err) {
      console.error(`[FAIL] ${name}:`, err.message);
      failed++;
    }
  }

  // Seed sample records for test verification
  const StoreAttendance = getCollection('attendance');
  const StoreSchedule = getCollection('schedules');
  const StoreTask = getCollection('tasks');
  const StoreWorkUpdate = getCollection('workUpdates');
  const StoreLeaveRequest = getCollection('leaveRequests');
  const StoreWorkCount = getCollection('workCounts');
  const StoreEmployee = getCollection('employees');

  // Add predictable test records
  StoreAttendance.create({
    _id: 'att-test-1',
    employee: 'emp-101',
    employeeName: 'Alice Smith',
    date: '2026-11-20',
    checkIn: '2026-11-20T09:00:00.000Z',
    status: 'Present'
  });
  StoreAttendance.create({
    _id: 'att-test-2',
    employee: 'emp-101',
    employeeName: 'Alice Smith',
    date: '2026-11-25',
    checkIn: '2026-11-25T09:10:00.000Z',
    status: 'Present'
  });
  StoreAttendance.create({
    _id: 'att-test-3',
    employee: 'emp-102',
    employeeName: 'Bob Jones',
    date: '2026-11-28',
    checkIn: '2026-11-28T09:05:00.000Z',
    status: 'Present'
  });

  // 1. Attendance Tests
  console.log('--- 1. Attendance Management & Audit ---');
  await (async () => {
    // 1A: From + To Range
    const t1 = mockReqRes({ fromDate: '2026-11-21', toDate: '2026-11-26' });
    await attendanceCtrl.getAttendance(t1.req, t1.res);
    test('Attendance Range [2026-11-21 to 2026-11-26]', () => {
      assert.strictEqual(t1.getStatus(), 200);
      const records = t1.getJson().data;
      assert.ok(records.some(r => r._id === 'att-test-2'));
      assert.ok(!records.some(r => r._id === 'att-test-1'));
      assert.ok(!records.some(r => r._id === 'att-test-3'));
    });

    // 1B: Single Day (fromDate === toDate)
    const t2 = mockReqRes({ fromDate: '2026-11-25', toDate: '2026-11-25' });
    await attendanceCtrl.getAttendance(t2.req, t2.res);
    test('Attendance Single-Day [2026-11-25 to 2026-11-25]', () => {
      assert.strictEqual(t2.getStatus(), 200);
      const records = t2.getJson().data;
      assert.ok(records.some(r => r._id === 'att-test-2'));
      assert.ok(!records.some(r => r._id === 'att-test-1'));
      assert.ok(!records.some(r => r._id === 'att-test-3'));
    });

    // 1C: Invalid range rejection
    const t3 = mockReqRes({ fromDate: '2026-11-26', toDate: '2026-11-20' });
    await attendanceCtrl.getAttendance(t3.req, t3.res);
    test('Attendance Invalid Range toDate < fromDate returns 400', () => {
      assert.strictEqual(t3.getStatus(), 400);
      assert.strictEqual(t3.getJson().message, 'To Date must not be earlier than From Date');
    });

    // 1D: Invalid date format
    const t3b = mockReqRes({ fromDate: 'invalid-date', toDate: '2026-11-20' });
    await attendanceCtrl.getAttendance(t3b.req, t3b.res);
    test('Attendance Invalid From Date format returns 400', () => {
      assert.strictEqual(t3b.getStatus(), 400);
      assert.strictEqual(t3b.getJson().message, 'Invalid From Date format. Expected YYYY-MM-DD');
    });

    // 1E: Open-ended From Date only
    const t4 = mockReqRes({ fromDate: '2026-11-26' });
    await attendanceCtrl.getAttendance(t4.req, t4.res);
    test('Attendance Open-Ended From Date Only (>= 2026-11-26)', () => {
      assert.strictEqual(t4.getStatus(), 200);
      const records = t4.getJson().data;
      assert.ok(records.some(r => r._id === 'att-test-3'));
      assert.ok(!records.some(r => r._id === 'att-test-1'));
      assert.ok(!records.some(r => r._id === 'att-test-2'));
    });

    // 1F: Open-ended To Date only
    const t5 = mockReqRes({ toDate: '2026-11-22' });
    await attendanceCtrl.getAttendance(t5.req, t5.res);
    test('Attendance Open-Ended To Date Only (<= 2026-11-22)', () => {
      assert.strictEqual(t5.getStatus(), 200);
      const records = t5.getJson().data;
      assert.ok(records.some(r => r._id === 'att-test-1'));
      assert.ok(!records.some(r => r._id === 'att-test-2'));
      assert.ok(!records.some(r => r._id === 'att-test-3'));
    });
  })();

  // 2. Schedule Tests
  console.log('\n--- 2. Schedule Management & Assignments ---');
  StoreSchedule.create({
    _id: 'sched-test-1',
    employee: 'emp-101',
    title: 'Daily Standup',
    date: '2026-11-22',
    startTime: '09:30',
    endTime: '10:00'
  });
  StoreSchedule.create({
    _id: 'sched-test-2',
    employee: 'emp-102',
    title: 'Client Demo',
    date: '2026-11-27',
    startTime: '14:00',
    endTime: '15:00'
  });

  await (async () => {
    // 2A: Range filter
    const t1 = mockReqRes({ fromDate: '2026-11-20', toDate: '2026-11-25' });
    await taskWorkCtrl.getSchedules(t1.req, t1.res);
    test('Schedule Range [2026-11-20 to 2026-11-25]', () => {
      assert.strictEqual(t1.getStatus(), 200);
      const records = t1.getJson().data;
      assert.ok(records.some(r => r._id === 'sched-test-1'));
      assert.ok(!records.some(r => r._id === 'sched-test-2'));
    });

    // 2B: Single-day filter
    const t2 = mockReqRes({ fromDate: '2026-11-27', toDate: '2026-11-27' });
    await taskWorkCtrl.getSchedules(t2.req, t2.res);
    test('Schedule Single-Day [2026-11-27 to 2026-11-27]', () => {
      assert.strictEqual(t2.getStatus(), 200);
      const records = t2.getJson().data;
      assert.ok(records.some(r => r._id === 'sched-test-2'));
      assert.ok(!records.some(r => r._id === 'sched-test-1'));
    });

    // 2C: From Date Only
    const t3 = mockReqRes({ fromDate: '2026-11-25' });
    await taskWorkCtrl.getSchedules(t3.req, t3.res);
    test('Schedule From Date Only (>= 2026-11-25)', () => {
      assert.strictEqual(t3.getStatus(), 200);
      const records = t3.getJson().data;
      assert.ok(records.some(r => r._id === 'sched-test-2'));
      assert.ok(!records.some(r => r._id === 'sched-test-1'));
    });
  })();

  // 3. Task Management Tests
  console.log('\n--- 3. Task Management ---');
  StoreTask.create({
    _id: 'task-test-1',
    taskId: 'TSK-901',
    title: 'Backend API Migration',
    startDate: '2026-11-15',
    dueDate: '2026-11-24',
    createdAt: '2026-11-15T10:00:00.000Z',
    status: 'In Progress',
    priority: 'High'
  });
  StoreTask.create({
    _id: 'task-test-2',
    taskId: 'TSK-902',
    title: 'Security Compliance Audit',
    startDate: '2026-11-28',
    dueDate: '2026-12-05',
    createdAt: '2026-11-28T10:00:00.000Z',
    status: 'To Do',
    priority: 'Critical'
  });

  await (async () => {
    // 3A: Task overlap range
    const t1 = mockReqRes({ fromDate: '2026-11-20', toDate: '2026-11-26' });
    await taskWorkCtrl.getTasks(t1.req, t1.res);
    test('Task Overlap Range [2026-11-20 to 2026-11-26]', () => {
      assert.strictEqual(t1.getStatus(), 200);
      const records = t1.getJson().data;
      assert.ok(records.some(r => r._id === 'task-test-1'));
      assert.ok(!records.some(r => r._id === 'task-test-2'));
    });

    // 3B: Task Combined with Status & Priority
    const t2 = mockReqRes({ fromDate: '2026-11-10', toDate: '2026-11-30', status: 'In Progress', priority: 'High' });
    await taskWorkCtrl.getTasks(t2.req, t2.res);
    test('Task Combined Date Range + Status + Priority', () => {
      assert.strictEqual(t2.getStatus(), 200);
      const records = t2.getJson().data;
      assert.ok(records.some(r => r._id === 'task-test-1'));
      assert.ok(!records.some(r => r._id === 'task-test-2'));
    });
  })();

  // 4. Daily Work Updates Tests
  console.log('\n--- 4. Daily Work Updates ---');
  StoreWorkUpdate.create({
    _id: 'update-test-1',
    employee: 'emp-101',
    workTitle: 'Fixed DB Indexing',
    workDescription: 'Optimized query latency',
    date: '2026-11-23',
    timeSpent: 4
  });
  StoreWorkUpdate.create({
    _id: 'update-test-2',
    employee: 'emp-102',
    workTitle: 'Refactored UI Components',
    workDescription: 'Responsive layout adjustments',
    date: '2026-11-29',
    timeSpent: 6
  });

  await (async () => {
    const t1 = mockReqRes({ fromDate: '2026-11-20', toDate: '2026-11-25' });
    await taskWorkCtrl.getWorkUpdates(t1.req, t1.res);
    test('Work Update Range [2026-11-20 to 2026-11-25]', () => {
      assert.strictEqual(t1.getStatus(), 200);
      const records = t1.getJson().data;
      assert.ok(records.some(r => r._id === 'update-test-1'));
      assert.ok(!records.some(r => r._id === 'update-test-2'));
    });

    const t2 = mockReqRes({ fromDate: '2026-11-23', toDate: '2026-11-23' });
    await taskWorkCtrl.getWorkUpdates(t2.req, t2.res);
    test('Work Update Single-Day [2026-11-23 to 2026-11-23]', () => {
      assert.strictEqual(t2.getStatus(), 200);
      const records = t2.getJson().data;
      assert.ok(records.some(r => r._id === 'update-test-1'));
      assert.ok(!records.some(r => r._id === 'update-test-2'));
    });
  })();

  // 5. Leave Management & Quotas Tests
  console.log('\n--- 5. Leave Management & Quotas ---');
  StoreLeaveRequest.create({
    _id: 'leave-test-1',
    employee: 'emp-101',
    leaveType: 'Sick Leave',
    startDate: '2026-11-24',
    endDate: '2026-11-26',
    totalDays: 3,
    status: 'Approved'
  });
  StoreLeaveRequest.create({
    _id: 'leave-test-2',
    employee: 'emp-102',
    leaveType: 'Emergency Leave',
    startDate: '2026-12-01',
    endDate: '2026-12-02',
    totalDays: 2,
    status: 'Pending'
  });

  await (async () => {
    // Active leave in range
    const t1 = mockReqRes({ fromDate: '2026-11-25', toDate: '2026-11-30' });
    await leaveCtrl.getLeaveRequests(t1.req, t1.res);
    test('Leave Active Within Range [2026-11-25 to 2026-11-30]', () => {
      assert.strictEqual(t1.getStatus(), 200);
      const records = t1.getJson().data;
      assert.ok(records.some(r => r._id === 'leave-test-1'), 'Leave ending on 26th is active on 25th');
      assert.ok(!records.some(r => r._id === 'leave-test-2'), 'Leave starting Dec 1 is excluded');
    });

    // Single-day active check
    const t2 = mockReqRes({ fromDate: '2026-11-25', toDate: '2026-11-25' });
    await leaveCtrl.getLeaveRequests(t2.req, t2.res);
    test('Leave Active on Single-Day [2026-11-25]', () => {
      assert.strictEqual(t2.getStatus(), 200);
      const records = t2.getJson().data;
      assert.ok(records.some(r => r._id === 'leave-test-1'));
    });
  })();

  // 6. Work Count Management Tests
  console.log('\n--- 6. Work Count Management ---');
  StoreWorkCount.create({
    _id: 'wc-test-1',
    employee: 'emp-101',
    category: 'Ticket Resolution',
    target: 10,
    actualCompleted: 12,
    date: '2026-11-21'
  });
  StoreWorkCount.create({
    _id: 'wc-test-2',
    employee: 'emp-102',
    category: 'Ticket Resolution',
    target: 15,
    actualCompleted: 14,
    date: '2026-11-27'
  });

  await (async () => {
    const t1 = mockReqRes({ fromDate: '2026-11-20', toDate: '2026-11-24' });
    await workCountCtrl.getWorkCounts(t1.req, t1.res);
    test('Work Count Range [2026-11-20 to 2026-11-24]', () => {
      assert.strictEqual(t1.getStatus(), 200);
      const records = t1.getJson().data;
      assert.ok(records.some(r => r._id === 'wc-test-1'));
      assert.ok(!records.some(r => r._id === 'wc-test-2'));
    });

    const t2 = mockReqRes({ fromDate: '2026-11-27', toDate: '2026-11-27' });
    await workCountCtrl.getWorkCounts(t2.req, t2.res);
    test('Work Count Single-Day [2026-11-27]', () => {
      assert.strictEqual(t2.getStatus(), 200);
      const records = t2.getJson().data;
      assert.ok(records.some(r => r._id === 'wc-test-2'));
      assert.ok(!records.some(r => r._id === 'wc-test-1'));
    });
  })();

  // 7. Employee Management Tests
  console.log('\n--- 7. Employee Management ---');
  StoreEmployee.create({
    _id: 'emp-test-1',
    employeeCode: 'EMP-901',
    firstName: 'Charlie',
    lastName: 'Brown',
    email: 'charlie@company.com',
    joiningDate: '2026-11-10',
    departmentName: 'Engineering',
    designation: 'Employee',
    employeeStatus: 'Active'
  });
  StoreEmployee.create({
    _id: 'emp-test-2',
    employeeCode: 'EMP-902',
    firstName: 'Diana',
    lastName: 'Prince',
    email: 'diana@company.com',
    joiningDate: '2026-11-26',
    departmentName: 'Product',
    designation: 'Intern',
    employeeStatus: 'Active'
  });

  await (async () => {
    // 7A: Range
    const t1 = mockReqRes({ fromDate: '2026-11-20', toDate: '2026-11-30' });
    await employeeCtrl.getEmployees(t1.req, t1.res);
    test('Employee Range [2026-11-20 to 2026-11-30]', () => {
      assert.strictEqual(t1.getStatus(), 200);
      const records = t1.getJson().data;
      assert.ok(records.some(r => r._id === 'emp-test-2'));
      assert.ok(!records.some(r => r._id === 'emp-test-1'));
    });

    // 7B: Single Day
    const t2 = mockReqRes({ fromDate: '2026-11-26', toDate: '2026-11-26' });
    await employeeCtrl.getEmployees(t2.req, t2.res);
    test('Employee Single-Day [2026-11-26]', () => {
      assert.strictEqual(t2.getStatus(), 200);
      const records = t2.getJson().data;
      assert.ok(records.some(r => r._id === 'emp-test-2'));
      assert.ok(!records.some(r => r._id === 'emp-test-1'));
    });

    // 7C: Combined Date Range + Department + Designation
    const t3 = mockReqRes({ fromDate: '2026-11-01', toDate: '2026-11-30', department: 'Engineering', designation: 'Employee' });
    await employeeCtrl.getEmployees(t3.req, t3.res);
    test('Employee Date Range + Department + Designation Combined', () => {
      assert.strictEqual(t3.getStatus(), 200);
      const records = t3.getJson().data;
      assert.ok(records.some(r => r._id === 'emp-test-1'));
      assert.ok(!records.some(r => r._id === 'emp-test-2'));
    });

    // 7D: Invalid Range
    const t4 = mockReqRes({ fromDate: '2026-11-30', toDate: '2026-11-01' });
    await employeeCtrl.getEmployees(t4.req, t4.res);
    test('Employee Invalid Range returns 400', () => {
      assert.strictEqual(t4.getStatus(), 400);
      assert.strictEqual(t4.getJson().message, 'To Date must not be earlier than From Date');
    });
  })();

  console.log(`\n========================================`);
  console.log(`TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(e => {
  console.error('Fatal error during test run:', e);
  process.exit(1);
});
