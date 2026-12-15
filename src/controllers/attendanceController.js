const { StoreAttendance } = require('../models/AttendanceSchedule');
const { StoreEmployee } = require('../models/Employee');
const { StoreAuditLog, StoreSetting } = require('../models/Others');
const { 
  validateDateParams, 
  isDateInRange, 
  extractLocalDateStr, 
  calculateWorkingHoursSummary, 
  calculateEmployeeWiseSummary 
} = require('../utils/dateUtils');

exports.getAttendance = async (req, res) => {
  try {
    const { date, employeeId, department, fromDate, toDate, dateFrom, dateTo } = req.query;
    let list = await StoreAttendance.find();

    const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
    if (!dateValidation.valid) {
      return res.status(400).json({ success: false, message: dateValidation.error });
    }
    const { from, to } = dateValidation;

    if (date) {
      list = list.filter(a => {
        const d = a.date || extractLocalDateStr(a.checkIn);
        return d === date;
      });
    }

    if (from || to) {
      list = list.filter(a => {
        const d = a.date || a.checkIn || a.createdAt;
        return isDateInRange(d, from, to);
      });
    }

    // Role-based security: Employee only accesses personal records, ignore query spoofing
    if (req.user.role === 'Employee') {
      list = list.filter(a => a.employee === req.user.employeeId);
    } else if (employeeId) {
      list = list.filter(a => a.employee === employeeId);
    }

    if (department) {
      list = list.filter(a => a.department === department);
    }

    // Standard daily working hours rule: fixed 6 hours per completed working day (configurable in settings)
    const setting = await StoreSetting.findOne();
    const dailyHours = setting && Number(setting.workHoursPerDay) > 0 ? Number(setting.workHoursPerDay) : 6;

    const workingHoursSummary = calculateWorkingHoursSummary(list, dailyHours);

    // For Admin: Calculate independent employee-wise working hours summary
    let employeeSummaries;
    if (req.user.role === 'Admin') {
      const allEmployees = await StoreEmployee.find();
      const targetEmployees = employeeId 
        ? allEmployees.filter(e => e._id === employeeId) 
        : allEmployees;
      employeeSummaries = calculateEmployeeWiseSummary(list, targetEmployees, dailyHours);
    }

    res.json({ 
      success: true, 
      count: list.length, 
      data: list, 
      workingHoursSummary, 
      employeeSummaries 
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.checkIn = async (req, res) => {
  try {
    const employeeId = req.user.employeeId;
    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'User does not have an associated employee profile' });
    }

    const todayStr = new Date().toISOString().split('T')[0];

    // Check if employee already has an ACTIVE attendance session (checkIn exists, checkOut is null)
    const allSessions = await StoreAttendance.find({ employee: employeeId });
    const activeSession = allSessions.find(a => a.checkIn && !a.checkOut);

    if (activeSession) {
      return res.status(400).json({
        success: false,
        message: 'You are already checked in.'
      });
    }

    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const isLate = hours > 9 || (hours === 9 && minutes > 15);

    const employee = await StoreEmployee.findById(employeeId);

    let locationData = req.body.location || null;
    if (typeof locationData === 'string') {
      try { locationData = JSON.parse(locationData); } catch (e) {}
    }
    const lat = locationData ? (locationData.latitude !== undefined ? locationData.latitude : locationData.lat) : null;
    const lng = locationData ? (locationData.longitude !== undefined ? locationData.longitude : (locationData.lng || locationData.lon)) : null;
    const parsedLocation = (lat !== null && lat !== undefined && lng !== null && lng !== undefined && !isNaN(Number(lat)) && !isNaN(Number(lng))) ? {
      latitude: Number(lat),
      longitude: Number(lng),
      accuracy: Number(locationData.accuracy || 15),
      address: locationData.address || `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`
    } : null;

    const record = await StoreAttendance.create({
      employee: employeeId,
      employeeCode: employee ? employee.employeeCode : 'N/A',
      employeeName: employee ? `${employee.firstName} ${employee.lastName}` : 'N/A',
      date: todayStr,
      checkIn: now.toISOString(),
      checkOut: null,
      status: isLate ? 'Late Arrival' : 'Present',
      workingHours: 0,
      isLate,
      location: parsedLocation
    });

    await StoreAuditLog.create({
      action: 'CLOCK_IN',
      performedBy: req.user.username || req.user.email,
      role: req.user.role,
      module: 'Attendance',
      details: `Employee ${record.employeeName || req.user.username} clocked in at ${now.toLocaleTimeString()}`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.status(201).json({ success: true, message: 'Clocked in successfully', data: record });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.checkOut = async (req, res) => {
  try {
    const employeeId = req.user.employeeId;
    if (!employeeId) {
      return res.status(400).json({ success: false, message: 'User does not have an associated employee profile' });
    }

    // Locate the active session (checkIn exists, checkOut is null)
    const allSessions = await StoreAttendance.find({ employee: employeeId });
    const activeSession = allSessions.slice().reverse().find(a => a.checkIn && !a.checkOut);

    if (!activeSession) {
      return res.status(400).json({
        success: false,
        message: 'Please clock in first.'
      });
    }

    const now = new Date();
    const checkInTime = new Date(activeSession.checkIn);
    const diffMs = now - checkInTime;
    const workingHours = parseFloat((diffMs / (1000 * 60 * 60)).toFixed(2));

    const isEarlyDeparture = workingHours < 8.0;

    let checkOutLocationData = req.body.location || null;
    if (typeof checkOutLocationData === 'string') {
      try { checkOutLocationData = JSON.parse(checkOutLocationData); } catch (e) {}
    }
    const outLat = checkOutLocationData ? (checkOutLocationData.latitude !== undefined ? checkOutLocationData.latitude : checkOutLocationData.lat) : null;
    const outLng = checkOutLocationData ? (checkOutLocationData.longitude !== undefined ? checkOutLocationData.longitude : (checkOutLocationData.lng || checkOutLocationData.lon)) : null;
    const parsedOutLocation = (outLat !== null && outLat !== undefined && outLng !== null && outLng !== undefined && !isNaN(Number(outLat)) && !isNaN(Number(outLng))) ? {
      latitude: Number(outLat),
      longitude: Number(outLng),
      accuracy: Number(checkOutLocationData.accuracy || 15),
      address: checkOutLocationData.address || `${Number(outLat).toFixed(5)}, ${Number(outLng).toFixed(5)}`
    } : null;

    const record = await StoreAttendance.findByIdAndUpdate(activeSession._id, {
      checkOut: now.toISOString(),
      workingHours,
      isEarlyDeparture,
      status: workingHours < 4.5 ? 'Half Day' : (activeSession.isLate ? 'Late Arrival' : 'Present'),
      checkOutLocation: parsedOutLocation
    });

    await StoreAuditLog.create({
      action: 'CLOCK_OUT',
      performedBy: req.user.username || req.user.email,
      role: req.user.role,
      module: 'Attendance',
      details: `Employee ${record.employeeName || req.user.username} clocked out. Working hours: ${workingHours}`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.json({ success: true, message: 'Clocked out successfully', data: record });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.correctAttendance = async (req, res) => {
  try {
    const { attendanceId, checkIn, checkOut, status, reason } = req.body;
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Reason is required for manual attendance correction' });
    }

    const record = await StoreAttendance.findByIdAndUpdate(attendanceId, {
      checkIn,
      checkOut,
      status,
      isManualCorrection: true,
      correctionReason: reason,
      correctedBy: req.user.email
    });

    await StoreAuditLog.create({
      action: 'ATTENDANCE_CORRECTION',
      performedBy: req.user.email,
      role: req.user.role,
      module: 'Attendance',
      details: `Corrected attendance for ${record.employeeName} on ${record.date}. Reason: ${reason}`
    });

    res.json({ success: true, message: 'Attendance corrected successfully', data: record });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
