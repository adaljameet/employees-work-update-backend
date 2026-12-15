const express = require('express');
const router = express.Router();
const { authenticate, authorize } = require('../middleware/auth');
const upload = require('../middleware/upload');

// Controllers
const authCtrl = require('../controllers/authController');
const empCtrl = require('../controllers/employeeController');
const attCtrl = require('../controllers/attendanceController');
const taskCtrl = require('../controllers/taskWorkController');
const leaveCtrl = require('../controllers/leaveController');
const workCtrl = require('../controllers/workCountController');
const reportCtrl = require('../controllers/reportController');
const {
  departmentCtrl, designationCtrl, shiftCtrl, holidayCtrl,
  meetingCtrl, documentCtrl, salaryCtrl, overtimeCtrl,
  resignationCtrl, auditLogCtrl, settingCtrl, notificationCtrl
} = require('../controllers/generalControllers');

// ==========================================
// 1. AUTHENTICATION & PASSWORD MANAGEMENT
// ==========================================
router.post('/auth/admin/login', authCtrl.adminLogin);
router.post('/auth/employee/register', authCtrl.employeeRegister);
router.post('/auth/employee/login', authCtrl.employeeLogin);
router.post('/auth/logout', authCtrl.logout);
router.get('/auth/me', authenticate, authCtrl.getMe);

// Admin Password Management (Reset / Set Temporary Password for Employee & Intern)
router.post('/auth/admin/reset-password/:employeeId', authenticate, authorize('Admin'), authCtrl.adminResetPassword);

// Employee Change Own Password (Requires Current Password)
router.post('/auth/employee/change-password', authenticate, authCtrl.employeeChangePassword);

// Backward-compatible generic login endpoint
router.post('/auth/login', (req, res) => {
  const identifier = req.body.email || req.body.username || req.body.identifier || '';
  if (identifier.toLowerCase().includes('admin')) {
    return authCtrl.adminLogin(req, res);
  }
  return authCtrl.employeeLogin(req, res);
});

// ==========================================
// 2. EMPLOYEE MANAGEMENT (Admin Only)
// ==========================================
router.get('/employees', authenticate, empCtrl.getEmployees);
router.get('/employees/:id', authenticate, empCtrl.getEmployeeById);
router.post('/employees', authenticate, authorize('Admin'), empCtrl.createEmployee);
router.put('/employees/:id', authenticate, empCtrl.updateEmployee);
router.patch('/employees/:id/status', authenticate, authorize('Admin'), empCtrl.toggleEmployeeStatus);
router.delete('/employees/:id', authenticate, authorize('Admin'), empCtrl.deleteEmployee);

// ==========================================
// 3. DEPARTMENTS & DESIGNATIONS & SHIFTS
// ==========================================
router.get('/departments', authenticate, departmentCtrl.getAll);
router.post('/departments', authenticate, authorize('Admin'), departmentCtrl.create);
router.put('/departments/:id', authenticate, authorize('Admin'), departmentCtrl.update);
router.delete('/departments/:id', authenticate, authorize('Admin'), departmentCtrl.delete);

router.get('/designations', authenticate, designationCtrl.getAll);
router.post('/designations', authenticate, authorize('Admin'), designationCtrl.create);
router.put('/designations/:id', authenticate, authorize('Admin'), designationCtrl.update);
router.delete('/designations/:id', authenticate, authorize('Admin'), designationCtrl.delete);

router.get('/shifts', authenticate, shiftCtrl.getAll);
router.post('/shifts', authenticate, authorize('Admin'), shiftCtrl.create);

// ==========================================
// 4. ATTENDANCE (Check-in/out & Admin Corrections)
// ==========================================
router.get('/attendance', authenticate, attCtrl.getAttendance);
router.post('/attendance/check-in', authenticate, attCtrl.checkIn);
router.post('/attendance/check-out', authenticate, attCtrl.checkOut);
router.post('/attendance/correct', authenticate, authorize('Admin'), attCtrl.correctAttendance);

// ==========================================
// 5. SCHEDULES (Admin and Employee)
// ==========================================
router.get('/schedules', authenticate, taskCtrl.getSchedules);
router.post('/schedules', authenticate, taskCtrl.createSchedule);
router.put('/schedules/:id', authenticate, taskCtrl.updateSchedule);
router.delete('/schedules/:id', authenticate, taskCtrl.deleteSchedule);

// ==========================================
// 6. TASKS & SPRINTS
// ==========================================
router.get('/tasks', authenticate, taskCtrl.getTasks);
router.post('/tasks', authenticate, upload.array('attachments'), taskCtrl.createTask);
router.put('/tasks/:id', authenticate, taskCtrl.updateTask);

// ==========================================
// 7. DAILY WORK UPDATES
// ==========================================
router.get('/work-updates', authenticate, taskCtrl.getWorkUpdates);
router.post('/work-updates', authenticate, taskCtrl.submitWorkUpdate);
router.put('/work-updates/:id', authenticate, taskCtrl.updateWorkUpdate);
router.delete('/work-updates/:id', authenticate, taskCtrl.deleteWorkUpdate);
router.put('/work-updates/:id/review', authenticate, authorize('Admin'), taskCtrl.reviewWorkUpdate);

// ==========================================
// 8. LEAVES & BALANCES
// ==========================================
router.get('/leaves', authenticate, leaveCtrl.getLeaveRequests);
router.post('/leaves', authenticate, leaveCtrl.applyLeave);
router.put('/leaves/:id', authenticate, leaveCtrl.updateLeave);
router.delete('/leaves/:id', authenticate, leaveCtrl.deleteLeave);
router.put('/leaves/:id/status', authenticate, authorize('Admin'), leaveCtrl.updateLeaveStatus);
router.get('/leave-balances', authenticate, leaveCtrl.getLeaveBalances);
router.get('/leave-policies', authenticate, leaveCtrl.getLeavePolicies);
router.put('/leave-quotas', authenticate, authorize('Admin'), leaveCtrl.updateLeaveQuotas);

// ==========================================
// 9. WORK COUNTS & CATEGORIES
// ==========================================
router.get('/work-counts', authenticate, workCtrl.getWorkCounts);
router.post('/work-counts', authenticate, workCtrl.submitWorkCount);
router.put('/work-counts/:id/verify', authenticate, authorize('Admin'), workCtrl.verifyWorkCount);
router.get('/work-categories', authenticate, workCtrl.getCategories);

// ==========================================
// 10. DASHBOARD STATS & REPORTS
// ==========================================
router.get('/reports/dashboard', authenticate, reportCtrl.getDashboardStats);

// ==========================================
// 11. MEETINGS, DOCUMENTS, SALARY, AUDIT
// ==========================================
router.get('/meetings', authenticate, meetingCtrl.getAll);
router.post('/meetings', authenticate, authorize('Admin'), meetingCtrl.create);

router.get('/holidays', authenticate, holidayCtrl.getAll);
router.post('/holidays', authenticate, authorize('Admin'), holidayCtrl.create);

router.get('/documents', authenticate, documentCtrl.getAll);
router.post('/documents', authenticate, upload.single('file'), (req, res, next) => {
  if (req.file) {
    req.body.fileUrl = `/uploads/${req.file.filename}`;
    req.body.fileSize = `${(req.file.size / 1024).toFixed(1)} KB`;
  }
  documentCtrl.create(req, res);
});

router.get('/salary', authenticate, authorize('Admin'), salaryCtrl.getAll);
router.post('/salary', authenticate, authorize('Admin'), salaryCtrl.create);

router.get('/overtime', authenticate, overtimeCtrl.getAll);
router.post('/overtime', authenticate, overtimeCtrl.create);
router.put('/overtime/:id', authenticate, authorize('Admin'), overtimeCtrl.update);

router.get('/resignations', authenticate, resignationCtrl.getAll);
router.post('/resignations', authenticate, resignationCtrl.create);
router.put('/resignations/:id', authenticate, authorize('Admin'), resignationCtrl.update);

router.get('/settings', authenticate, settingCtrl.get);
router.put('/settings', authenticate, authorize('Admin'), settingCtrl.update);

router.get('/notifications', authenticate, notificationCtrl.getAll);
router.put('/notifications/:id/read', authenticate, notificationCtrl.markRead);

router.get('/audit-logs', authenticate, authorize('Admin'), auditLogCtrl.getAll);

module.exports = router;
