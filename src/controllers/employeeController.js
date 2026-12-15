const { StoreEmployee } = require('../models/Employee');
const { StoreUser } = require('../models/User');
const { StoreAuditLog } = require('../models/Others');
const bcrypt = require('bcrypt');
const { validateDateParams, isDateInRange, extractLocalDateStr } = require('../utils/dateUtils');

function getWeekRange(weekStr) {
  const match = weekStr.match(/^(\d{4})-W(\d{2})$/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const week = parseInt(match[2], 10);

  // Approximate ISO week start (Monday) and end (Sunday)
  const simple = new Date(Date.UTC(year, 0, 1 + (week - 1) * 7));
  const dow = simple.getUTCDay();
  const ISOweekStart = new Date(simple);
  if (dow <= 4) {
    ISOweekStart.setUTCDate(simple.getUTCDate() - (simple.getUTCDay() || 7) + 1);
  } else {
    ISOweekStart.setUTCDate(simple.getUTCDate() + (8 - (simple.getUTCDay() || 7)));
  }
  const ISOweekEnd = new Date(ISOweekStart);
  ISOweekEnd.setUTCDate(ISOweekStart.getUTCDate() + 6);

  return {
    start: ISOweekStart.toISOString().split('T')[0],
    end: ISOweekEnd.toISOString().split('T')[0]
  };
}

exports.getEmployees = async (req, res) => {
  try {
    const { department, designation, status, search, week, month, dateFrom, dateTo, fromDate, toDate } = req.query;
    let employees = StoreEmployee.find();

    if (department) {
      employees = employees.filter(e => e.departmentName === department);
    }
    if (designation) {
      employees = employees.filter(e => e.designation === designation || e.designationName === designation);
    }
    if (status) {
      employees = employees.filter(e => e.employeeStatus === status);
    }
    if (search) {
      const q = search.toLowerCase();
      employees = employees.filter(e =>
        (e.firstName && e.firstName.toLowerCase().includes(q)) ||
        (e.lastName && e.lastName.toLowerCase().includes(q)) ||
        (e.email && e.email.toLowerCase().includes(q)) ||
        (e.username && e.username.toLowerCase().includes(q)) ||
        (e.employeeCode && e.employeeCode.toLowerCase().includes(q))
      );
    }

    // Monthly Filter
    if (month) {
      employees = employees.filter(e => {
        const joinDate = e.joiningDate ? extractLocalDateStr(e.joiningDate) : '';
        const createdDate = e.createdAt ? extractLocalDateStr(e.createdAt) : '';
        return joinDate.startsWith(month) || createdDate.startsWith(month);
      });
    }

    // Weekly Filter
    if (week) {
      const range = getWeekRange(week);
      if (range) {
        employees = employees.filter(e => {
          const d = e.joiningDate ? extractLocalDateStr(e.joiningDate) : (e.createdAt ? extractLocalDateStr(e.createdAt) : '');
          return d >= range.start && d <= range.end;
        });
      }
    }

    // Custom Date Range filter if provided
    const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
    if (!dateValidation.valid) {
      return res.status(400).json({ success: false, message: dateValidation.error });
    }
    const { from, to } = dateValidation;

    if (from || to) {
      employees = employees.filter(e => {
        const d = e.joiningDate || e.createdAt;
        return isDateInRange(d, from, to);
      });
    }

    // Attach account status and password status from User collection for completeness
    const enrichedEmployees = employees.map(emp => {
      const user = StoreUser.findOne({ employeeId: emp._id }) || StoreUser.findOne({ email: emp.email });
      return {
        ...emp,
        accountStatus: user ? (user.isActive ? 'Active' : 'Inactive') : emp.employeeStatus,
        username: emp.username || (user ? user.username : emp.email?.split('@')[0]),
        mustChangePassword: user ? !!user.mustChangePassword : false,
        isTemporaryPassword: user ? !!user.isTemporaryPassword : false,
        passwordStatus: user
          ? (user.mustChangePassword ? 'Temporary (Change Pending)' : (user.password ? 'Configured / Active' : 'Not Set'))
          : 'Not Provisioned',
        passwordLastChanged: user?.passwordLastChanged || null
      };
    });

    res.json({ success: true, count: enrichedEmployees.length, data: enrichedEmployees });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getEmployeeById = async (req, res) => {
  try {
    const employee = StoreEmployee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }
    // Security check: If Employee role, cannot view another employee's records
    if (req.user.role === 'Employee' && req.user.employeeId !== employee._id) {
      return res.status(403).json({ success: false, message: 'Access denied to other employee records' });
    }
    res.json({ success: true, data: employee });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createEmployee = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      employeeCode,
      phone,
      email,
      username,
      designation = 'Employee',
      departmentName = 'General',
      password = 'Password@123'
    } = req.body;

    const codeUpper = (employeeCode || `EMP-${Math.floor(100 + Math.random() * 900)}`).toUpperCase();
    const emailLower = email.toLowerCase().trim();
    const usernameClean = (username || emailLower.split('@')[0]).toLowerCase().trim();

    if (StoreEmployee.findOne({ employeeCode: codeUpper })) {
      return res.status(400).json({ success: false, message: 'Employee code already exists' });
    }
    if (StoreEmployee.findOne({ email: emailLower }) || StoreUser.findOne({ email: emailLower })) {
      return res.status(400).json({ success: false, message: 'Employee email already exists' });
    }

    const employee = StoreEmployee.create({
      ...req.body,
      employeeCode: codeUpper,
      email: emailLower,
      username: usernameClean,
      designation,
      designationName: designation,
      departmentName,
      employeeStatus: 'Active'
    });

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const user = StoreUser.create({
      username: usernameClean,
      email: emailLower,
      password: hashedPassword,
      role: 'Employee',
      employeeId: employee._id,
      isActive: true
    });

    StoreEmployee.findByIdAndUpdate(employee._id, { userId: user._id });

    StoreAuditLog.create({
      action: 'ADMIN_CREATE_EMPLOYEE',
      performedBy: req.user ? req.user.username || req.user.email : 'Admin',
      role: 'Admin',
      module: 'Employee Management',
      details: `Admin created employee record ${employee.employeeCode} (${employee.firstName} ${employee.lastName})`
    });

    res.status(201).json({ success: true, data: employee });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateEmployee = async (req, res) => {
  try {
    const employee = StoreEmployee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    // Employees can edit only permitted personal fields (e.g. phone, address, emergencyContact)
    if (req.user.role === 'Employee') {
      if (req.user.employeeId !== employee._id) {
        return res.status(403).json({ success: false, message: 'Unauthorized to edit this profile' });
      }
      const allowedUpdates = {
        phone: req.body.phone || employee.phone,
        address: req.body.address || employee.address,
        emergencyContact: req.body.emergencyContact || employee.emergencyContact
      };
      const updated = StoreEmployee.findByIdAndUpdate(req.params.id, allowedUpdates);
      return res.json({ success: true, data: updated });
    }

    // Admin can update all fields except credentials
    const updated = StoreEmployee.findByIdAndUpdate(req.params.id, req.body);

    StoreAuditLog.create({
      action: 'UPDATE_EMPLOYEE',
      performedBy: req.user.username || req.user.email,
      role: 'Admin',
      module: 'Employee Management',
      details: `Admin updated details for employee ${employee.employeeCode}`
    });

    res.json({ success: true, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// PATCH /api/v1/employees/:id/status (Activate / Deactivate)
exports.toggleEmployeeStatus = async (req, res) => {
  try {
    const { status, isActive } = req.body;
    const employee = StoreEmployee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const newStatus = status || (isActive ? 'Active' : 'Inactive');
    const newActiveState = newStatus === 'Active';

    // Update Employee
    StoreEmployee.findByIdAndUpdate(req.params.id, { employeeStatus: newStatus });

    // Update User account
    const user = StoreUser.findOne({ employeeId: employee._id }) || StoreUser.findOne({ email: employee.email });
    if (user) {
      StoreUser.findByIdAndUpdate(user._id, { isActive: newActiveState });
    }

    StoreAuditLog.create({
      action: newActiveState ? 'ACTIVATE_EMPLOYEE' : 'DEACTIVATE_EMPLOYEE',
      performedBy: req.user.username || req.user.email,
      role: 'Admin',
      module: 'Employee Management',
      details: `Admin changed status of ${employee.employeeCode} (${employee.firstName} ${employee.lastName}) to ${newStatus}`
    });

    res.json({ success: true, message: `Employee status changed to ${newStatus}`, employeeStatus: newStatus, isActive: newActiveState });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// DELETE /api/v1/employees/:id (Safe Soft Delete preserving referential integrity and history)
exports.deleteEmployee = async (req, res) => {
  try {
    const employee = StoreEmployee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    // Safe deletion preserves historical records by setting status to Terminated & deactivating user
    StoreEmployee.findByIdAndUpdate(req.params.id, { employeeStatus: 'Terminated' });

    const user = StoreUser.findOne({ employeeId: employee._id }) || StoreUser.findOne({ email: employee.email });
    if (user) {
      StoreUser.findByIdAndUpdate(user._id, { isActive: false });
    }

    StoreAuditLog.create({
      action: 'SAFE_DELETE_EMPLOYEE',
      performedBy: req.user.username || req.user.email,
      role: 'Admin',
      module: 'Employee Management',
      details: `Admin performed safe deletion on ${employee.employeeCode}; historical records preserved.`
    });

    res.json({ success: true, message: 'Employee record safely removed and deactivated. Historical data preserved.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
