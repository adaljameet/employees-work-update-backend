const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { StoreUser } = require('../models/User');
const { StoreEmployee } = require('../models/Employee');
const { StoreLeaveBalance, StoreLeavePolicy, ALLOWED_LEAVE_TYPES } = require('../models/Leave');
const { StoreAuditLog } = require('../models/Others');

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretjwtkey_production_grade_ems_2026_enterprise';

// Phone validator (supports Indian mobile numbers e.g. 10 digits optionally starting with +91 or 0)
const validateIndianPhone = (phone) => {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  return /^(\+91|91|0)?[6-9]\d{9}$/.test(cleaned);
};

// Password complexity: >= 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special character
const validatePasswordComplexity = (password) => {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);
  return minLength && hasUpper && hasLower && hasNumber && hasSpecial;
};

// Generate a cryptographically secure random temporary password conforming to complexity rules
const generateSecureTemporaryPassword = () => {
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lowers = 'abcdefghjkmnpqrstuvwxyz';
  const numbers = '23456789';
  const specials = '!@#$%&*';

  let pass = '';
  pass += uppers[crypto.randomInt(0, uppers.length)];
  pass += lowers[crypto.randomInt(0, lowers.length)];
  pass += numbers[crypto.randomInt(0, numbers.length)];
  pass += specials[crypto.randomInt(0, specials.length)];

  const allChars = uppers + lowers + numbers + specials;
  for (let i = 0; i < 6; i++) {
    pass += allChars[crypto.randomInt(0, allChars.length)];
  }

  // Shuffle
  return pass.split('').sort(() => 0.5 - Math.random()).join('');
};

// 1. ADMIN LOGIN (Email or Username + Password)
exports.adminLogin = async (req, res) => {
  try {
    const { identifier, email, username, password } = req.body;
    const loginId = (identifier || email || username || '').toLowerCase().trim();

    if (!loginId || !password) {
      return res.status(400).json({ success: false, message: 'Please provide Email/Username and Password' });
    }

    const user = await StoreUser.findOne({ email: loginId }) || await StoreUser.findOne({ username: loginId });
    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    if (user.role !== 'Admin') {
      return res.status(403).json({ success: false, message: 'Access denied: Admin credentials required' });
    }

    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Admin account has been deactivated' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }

    const employee = user.employeeId ? await StoreEmployee.findById(user.employeeId) : null;

    const token = jwt.sign(
      { id: user._id, username: user.username, email: user.email, role: 'Admin', employeeId: user.employeeId },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    await StoreAuditLog.create({
      action: 'ADMIN_LOGIN',
      performedBy: user.username || user.email,
      role: 'Admin',
      module: 'Authentication',
      details: `Admin ${user.email} authenticated successfully`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.json({
      success: true,
      message: 'Admin login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: 'Admin',
        employeeId: user.employeeId,
        employee
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 2. EMPLOYEE REGISTRATION
exports.employeeRegister = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      employeeCode,
      phone,
      email,
      username,
      password,
      designation
    } = req.body;

    // Validate Required Fields
    if (!firstName || !lastName || !employeeCode || !phone || !email || !username || !password || !designation) {
      return res.status(400).json({ success: false, message: 'All registration fields are required' });
    }

    // Validate Designation (Strictly Intern or Employee)
    if (!['Intern', 'Employee'].includes(designation)) {
      return res.status(400).json({ success: false, message: 'Designation must be either "Intern" or "Employee"' });
    }

    // Validate Email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ success: false, message: 'Invalid email address format' });
    }

    // Validate Indian Phone format
    if (!validateIndianPhone(phone)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit mobile number' });
    }

    // Validate Username format (alphanumeric, underscores, min 3 chars)
    const usernameClean = username.toLowerCase().trim();
    if (!/^[a-z0-9_]{3,20}$/.test(usernameClean)) {
      return res.status(400).json({ success: false, message: 'Username must be 3-20 characters (letters, numbers, underscore only)' });
    }

    // Validate Password Complexity
    if (!validatePasswordComplexity(password)) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters with 1 uppercase, 1 lowercase, 1 number, and 1 special character'
      });
    }

    const codeUpper = employeeCode.toUpperCase().trim();
    const emailLower = email.toLowerCase().trim();

    // Check Unique Employee Code
    if (await StoreEmployee.findOne({ employeeCode: codeUpper })) {
      return res.status(400).json({ success: false, message: 'Employee Code is already registered' });
    }

    // Check Unique Email
    if (await StoreUser.findOne({ email: emailLower }) || await StoreEmployee.findOne({ email: emailLower })) {
      return res.status(400).json({ success: false, message: 'Email address is already registered' });
    }

    // Check Unique Username
    if (await StoreUser.findOne({ username: usernameClean }) || await StoreEmployee.findOne({ username: usernameClean })) {
      return res.status(400).json({ success: false, message: 'Username is already taken' });
    }

    // Hash Password with bcrypt
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // Create Employee Record in MongoDB / Store
    const employee = await StoreEmployee.create({
      employeeCode: codeUpper,
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      username: usernameClean,
      email: emailLower,
      phone: phone.trim(),
      designation: designation,
      designationName: designation,
      departmentName: 'General',
      employmentType: designation === 'Intern' ? 'Intern' : 'Full-Time',
      workLocation: 'Headquarters',
      employeeStatus: 'Active',
      joiningDate: new Date().toISOString()
    });

    // Create Associated User Record in MongoDB / Store
    const user = await StoreUser.create({
      username: usernameClean,
      email: emailLower,
      password: hashedPassword,
      role: 'Employee',
      employeeId: employee._id,
      isActive: true
    });

    // Update Employee with User ID reference
    await StoreEmployee.findByIdAndUpdate(employee._id, { userId: user._id });

    // Fetch Admin configured quotas for the 3 allowed categories
    const activePolicies = (await StoreLeavePolicy.find()).filter(p => ALLOWED_LEAVE_TYPES.includes(p.leaveType));
    const policyMap = {
      'Sick Leave': 10,
      'Unpaid Leave': 30,
      'Emergency Leave': 5
    };
    activePolicies.forEach(p => {
      if (p.daysPerYear !== undefined) policyMap[p.leaveType] = p.daysPerYear;
    });

    // Initialize Default Leave Balances for newly registered employee
    await StoreLeaveBalance.create({
      employee: employee._id,
      employeeName: `${employee.firstName} ${employee.lastName}`,
      year: new Date().getFullYear(),
      balances: [
        { leaveType: 'Sick Leave', total: policyMap['Sick Leave'], used: 0, available: policyMap['Sick Leave'] },
        { leaveType: 'Unpaid Leave', total: policyMap['Unpaid Leave'], used: 0, available: policyMap['Unpaid Leave'] },
        { leaveType: 'Emergency Leave', total: policyMap['Emergency Leave'], used: 0, available: policyMap['Emergency Leave'] }
      ]
    });

    // Security Audit Log
    await StoreAuditLog.create({
      action: 'EMPLOYEE_REGISTRATION',
      performedBy: usernameClean,
      role: 'Employee',
      module: 'Authentication',
      details: `New employee registered: ${employee.firstName} ${employee.lastName} (${employee.employeeCode}) as ${designation}`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.status(201).json({
      success: true,
      message: 'Employee registered successfully! You can now log in using your Username and Password.',
      data: {
        employeeId: employee._id,
        employeeCode: employee.employeeCode,
        username: user.username,
        email: user.email,
        designation: employee.designation
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 3. EMPLOYEE LOGIN (Strictly Username + Password)
exports.employeeLogin = async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, message: 'Please enter Username and Password' });
    }

    const usernameClean = username.toLowerCase().trim();
    const user = await StoreUser.findOne({ username: usernameClean }) || await StoreUser.findOne({ email: usernameClean });

    if (!user) {
      return res.status(401).json({ success: false, message: 'Invalid Username or Password' });
    }

    if (user.role !== 'Employee') {
      return res.status(403).json({ success: false, message: 'Please use the Admin login page for Admin accounts' });
    }

    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Your employee account is deactivated. Contact Administrator.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid Username or Password' });
    }

    const employee = user.employeeId ? await StoreEmployee.findById(user.employeeId) : null;
    if (employee && employee.employeeStatus === 'Terminated') {
      return res.status(403).json({ success: false, message: 'Account is deactivated. Contact Administrator.' });
    }

    const token = jwt.sign(
      { id: user._id, username: user.username, email: user.email, role: 'Employee', employeeId: user.employeeId },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    await StoreAuditLog.create({
      action: 'EMPLOYEE_LOGIN',
      performedBy: user.username,
      role: 'Employee',
      module: 'Authentication',
      details: `Employee ${user.username} (${user.email}) logged in successfully`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.json({
      success: true,
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: 'Employee',
        employeeId: user.employeeId,
        mustChangePassword: !!user.mustChangePassword,
        employee
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 4. ADMIN PASSWORD RESET / SET TEMPORARY PASSWORD (For Employees and Interns)
exports.adminResetPassword = async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { newPassword, isTemporary } = req.body;

    const employee = await StoreEmployee.findById(employeeId);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const user = await StoreUser.findOne({ employeeId: employee._id }) || await StoreUser.findOne({ email: employee.email });
    if (!user) {
      return res.status(404).json({ success: false, message: 'User account for this employee not found' });
    }

    let passwordToSet = newPassword;
    let generatedTemporary = false;

    // If newPassword is not provided or isTemporary is true, generate a secure temporary password
    if (!passwordToSet || isTemporary) {
      passwordToSet = generateSecureTemporaryPassword();
      generatedTemporary = true;
    } else {
      if (!validatePasswordComplexity(passwordToSet)) {
        return res.status(400).json({
          success: false,
          message: 'Password must be at least 8 characters with 1 uppercase, 1 lowercase, 1 number, and 1 special character'
        });
      }
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(passwordToSet, salt);

    // Update password and set temporary flag if generated
    await StoreUser.findByIdAndUpdate(user._id, {
      password: hashedPassword,
      mustChangePassword: !!generatedTemporary,
      isTemporaryPassword: !!generatedTemporary,
      passwordLastChanged: new Date().toISOString()
    });

    await StoreAuditLog.create({
      action: generatedTemporary ? 'ADMIN_SET_TEMP_PASSWORD' : 'ADMIN_RESET_PASSWORD',
      performedBy: req.user.username || req.user.email,
      role: 'Admin',
      module: 'Password Management',
      details: `Admin reset credentials for ${employee.designation} ${employee.firstName} ${employee.lastName} (${employee.employeeCode})`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.json({
      success: true,
      message: generatedTemporary
        ? `Temporary password generated successfully for ${employee.firstName} ${employee.lastName}`
        : `Password updated successfully for ${employee.firstName} ${employee.lastName}`,
      temporaryPassword: generatedTemporary ? passwordToSet : undefined
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 5. EMPLOYEE CHANGE OWN PASSWORD (Requires Current Password)
exports.employeeChangePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'Current password and new password are required' });
    }

    const user = await StoreUser.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ success: false, message: 'Current password does not match' });
    }

    if (!validatePasswordComplexity(newPassword)) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters with 1 uppercase, 1 lowercase, 1 number, and 1 special character'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    // Update password and clear temporary flags upon employee self-change
    await StoreUser.findByIdAndUpdate(user._id, {
      password: hashedPassword,
      mustChangePassword: false,
      isTemporaryPassword: false,
      passwordLastChanged: new Date().toISOString()
    });

    await StoreAuditLog.create({
      action: 'EMPLOYEE_CHANGE_PASSWORD',
      performedBy: user.username,
      role: user.role,
      module: 'Password Management',
      details: `Employee ${user.username} successfully changed their account password`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.json({ success: true, message: 'Your password has been changed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 6. GET CURRENT AUTHENTICATED USER (/auth/me)
exports.getMe = async (req, res) => {
  try {
    const user = await StoreUser.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const employee = user.employeeId ? await StoreEmployee.findById(user.employeeId) : null;
    res.json({
      success: true,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        employeeId: user.employeeId,
        mustChangePassword: !!user.mustChangePassword,
        employee
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// 7. LOGOUT
exports.logout = async (req, res) => {
  res.json({ success: true, message: 'Logged out successfully' });
};
