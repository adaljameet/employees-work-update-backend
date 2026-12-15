/**
 * Enterprise Date Utilities for EMS Date Range Filtering & Timezone Normalization
 */

const isValidDateStr = (str) => {
  if (typeof str !== 'string') return false;
  const trimmed = str.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
};

/**
 * Returns the exclusive next day date string YYYY-MM-DD
 * e.g. '2026-11-25' => '2026-11-26'
 */
function getNextDayStr(dateStr) {
  if (!dateStr || !isValidDateStr(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().split('T')[0];
}

/**
 * Extracts a normalized YYYY-MM-DD date string from various input formats:
 * - YYYY-MM-DD string
 * - ISO string (e.g. 2026-11-26T14:30:00.000Z)
 * - Date object
 * Handles both local timezone and UTC representation.
 */
function extractLocalDateStr(val) {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
  }

  try {
    const d = val instanceof Date ? val : new Date(val);
    if (!isNaN(d.getTime())) {
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
  } catch (e) {}

  return '';
}

function extractUtcDateStr(val) {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
  }

  try {
    const d = val instanceof Date ? val : new Date(val);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  } catch (e) {}

  return '';
}

/**
 * Robust date-in-range evaluation for both YYYY-MM-DD date strings and ISO timestamps:
 * - Inclusive start of day for From Date
 * - Inclusive entire day / exclusive next-day boundary for To Date
 * - Timezone-safe across UTC and local time
 */
function isDateInRange(val, fromDate, toDate) {
  if (!val) return false;

  const from = fromDate ? fromDate.trim() : null;
  const to = toDate ? toDate.trim() : null;

  if (!from && !to) return true;

  // 1. Pure YYYY-MM-DD string
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    const d = val.trim();
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  }

  // 2. Timestamp / Date object
  const localD = extractLocalDateStr(val);
  const utcD = extractUtcDateStr(val);

  const matchLocal = (!from || localD >= from) && (!to || localD <= to);
  const matchUtc = (!from || utcD >= from) && (!to || utcD <= to);

  if (matchLocal || matchUtc) return true;

  // 3. Fallback timestamp boundary check with exclusive next-day upper limit
  try {
    const time = (val instanceof Date ? val : new Date(val)).getTime();
    if (!isNaN(time)) {
      const fromTime = from ? new Date(`${from}T00:00:00.000Z`).getTime() : -Infinity;
      const nextDay = to ? getNextDayStr(to) : null;
      const toNextDayTime = nextDay ? new Date(`${nextDay}T00:00:00.000Z`).getTime() : Infinity;

      if (time >= fromTime && time < toNextDayTime) {
        return true;
      }
    }
  } catch (e) {}

  return false;
}

/**
 * Validates request query parameters for fromDate / toDate.
 * Returns { valid: boolean, error?: string, from?: string, to?: string }
 */
function validateDateParams(fromDate, toDate) {
  const from = fromDate && typeof fromDate === 'string' ? fromDate.trim() : null;
  const to = toDate && typeof toDate === 'string' ? toDate.trim() : null;

  if (from && !isValidDateStr(from)) {
    return { valid: false, error: 'Invalid From Date format. Expected YYYY-MM-DD' };
  }
  if (to && !isValidDateStr(to)) {
    return { valid: false, error: 'Invalid To Date format. Expected YYYY-MM-DD' };
  }
  if (from && to && to < from) {
    return { valid: false, error: 'To Date must not be earlier than From Date' };
  }

  return { valid: true, from, to };
}

/**
 * Builds MongoDB Mongoose query object for date range filtering
 */
function buildMongoDateQuery(field, fromDate, toDate, isTimestamp = false) {
  if (!fromDate && !toDate) return {};
  const query = {};
  if (isTimestamp) {
    if (fromDate) {
      query.$gte = new Date(`${fromDate}T00:00:00.000Z`);
    }
    if (toDate) {
      const nextDay = getNextDayStr(toDate);
      query.$lt = new Date(`${nextDay}T00:00:00.000Z`);
    }
  } else {
    if (fromDate) query.$gte = fromDate;
    if (toDate) query.$lte = toDate;
  }
  return { [field]: query };
}

/**
 * Calculates working hours summary based on unique completed attendance days:
 * - A day is counted ONLY when there is at least one valid completed session (both checkIn and checkOut exist).
 * - Incomplete sessions (checkIn without checkOut) are NOT counted.
 * - Multiple sessions on the same date count as ONLY 1 working day.
 * - Also calculates actual total completed minutes and formatted duration for the employee.
 */
function calculateWorkingHoursSummary(records = [], dailyHours = 6) {
  const uniqueDates = new Set();
  let totalMinutes = 0;

  (records || []).forEach(r => {
    // Session is completed if both checkIn and checkOut are present and non-null
    if (r && r.checkIn && r.checkOut) {
      const dateStr = r.date || extractLocalDateStr(r.checkIn);
      if (dateStr && isValidDateStr(dateStr)) {
        uniqueDates.add(dateStr);
      }

      const start = new Date(r.checkIn).getTime();
      const end = new Date(r.checkOut).getTime();
      if (!isNaN(start) && !isNaN(end) && end > start) {
        totalMinutes += Math.round((end - start) / (1000 * 60));
      } else if (r.workingHours && !isNaN(parseFloat(r.workingHours))) {
        totalMinutes += Math.round(parseFloat(r.workingHours) * 60);
      }
    }
  });

  const totalWorkingDays = uniqueDates.size;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const formattedDuration = hours > 0 
    ? (minutes > 0 ? `${hours} hr ${minutes} min` : `${hours} hr`)
    : `${minutes} min`;

  const totalWorkingHours = parseFloat((totalMinutes / 60).toFixed(2));

  return {
    totalWorkingDays,
    totalWorkingHours,
    formattedDuration,
    totalMinutes,
    completedDates: Array.from(uniqueDates).sort()
  };
}

/**
 * Calculates employee-wise working hours summary independently for Administrator view:
 * - Independent of pagination.
 * - Grouped by employee.
 */
function calculateEmployeeWiseSummary(records = [], employees = [], dailyHours = 6) {
  const standardHours = Number(dailyHours) > 0 ? Number(dailyHours) : 6;
  const empDateMap = new Map();
  const empInfoMap = new Map();

  // Populate known employees
  (employees || []).forEach(e => {
    if (!e || !e._id) return;
    const id = e._id.toString();
    empDateMap.set(id, new Set());
    empInfoMap.set(id, {
      employeeId: id,
      employeeName: `${e.firstName || ''} ${e.lastName || ''}`.trim() || e.username || 'Unknown Employee',
      employeeCode: e.employeeCode || '—',
      department: e.departmentName || 'General',
      designation: e.designation || 'Employee'
    });
  });

  // Process attendance records
  (records || []).forEach(r => {
    if (r && r.checkIn && r.checkOut && r.employee) {
      const empId = r.employee.toString();
      const dateStr = r.date || extractLocalDateStr(r.checkIn);
      if (dateStr && isValidDateStr(dateStr)) {
        if (!empDateMap.has(empId)) {
          empDateMap.set(empId, new Set());
        }
        empDateMap.get(empId).add(dateStr);

        if (!empInfoMap.has(empId)) {
          empInfoMap.set(empId, {
            employeeId: empId,
            employeeName: r.employeeName || 'Unknown Employee',
            employeeCode: r.employeeCode || '—',
            department: r.department || 'General',
            designation: 'Employee'
          });
        }
      }
    }
  });

  const result = [];
  empInfoMap.forEach((info, empId) => {
    const days = empDateMap.get(empId)?.size || 0;
    result.push({
      ...info,
      totalWorkingDays: days,
      dailyWorkingHours: standardHours,
      totalWorkingHours: days * standardHours
    });
  });

  // Sort by employee name alphabetically
  result.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  return result;
}

module.exports = {
  isValidDateStr,
  getNextDayStr,
  extractLocalDateStr,
  extractUtcDateStr,
  isDateInRange,
  validateDateParams,
  buildMongoDateQuery,
  calculateWorkingHoursSummary,
  calculateEmployeeWiseSummary
};
