const bcrypt = require('bcrypt');
const { StoreUser } = require('../models/User');
const { StoreEmployee } = require('../models/Employee');
const { StoreDepartment, StoreDesignation, StoreShift } = require('../models/Organization');
const { StoreAttendance, StoreSchedule } = require('../models/AttendanceSchedule');
const { StoreTask, StoreWorkUpdate } = require('../models/TaskWork');
const { StoreLeavePolicy, StoreLeaveBalance } = require('../models/Leave');
const { StoreWorkCategory, StoreWorkCount } = require('../models/WorkCount');
const { 
  StoreNotification, StoreHoliday, StoreMeeting, StoreDocument, 
  StoreSalaryRecord, StoreAuditLog, StoreSetting 
} = require('../models/Others');

const seedDatabase = async () => {
  try {
    // 1. Settings
    if (StoreSetting.countDocuments() === 0) {
      StoreSetting.create({
        companyName: 'Apex Enterprise Solutions',
        companyEmail: 'admin@apexenterprise.com',
        companyPhone: '+1 (555) 902-1200',
        address: '742 Evergreen Terrace, Tech Park, Suite 500',
        timezone: 'UTC+05:30',
        currency: 'USD ($)',
        workHoursPerDay: 6,
        gracePeriodMinutes: 15
      });
    }

    // 2. Departments
    let depts = StoreDepartment.find();
    if (depts.length === 0) {
      depts = [
        StoreDepartment.create({ name: 'Engineering', description: 'Software Architecture & Development', isActive: true }),
        StoreDepartment.create({ name: 'Human Resources', description: 'Talent Acquisition & Engagement', isActive: true }),
        StoreDepartment.create({ name: 'Marketing & Sales', description: 'Brand Growth, Client Relations & Outreach', isActive: true }),
        StoreDepartment.create({ name: 'Operations', description: 'General Business Operations', isActive: true })
      ];
    }

    // 3. Designations (Strictly Intern & Employee as primary registration categories)
    let designations = StoreDesignation.find();
    if (designations.length === 0) {
      designations = [
        StoreDesignation.create({ title: 'Intern', departmentName: 'General', description: 'Internship Trainee' }),
        StoreDesignation.create({ title: 'Employee', departmentName: 'General', description: 'Full-time Employee' })
      ];
    }

    // 4. Shifts
    if (StoreShift.countDocuments() === 0) {
      StoreShift.create({ name: 'General Morning Shift', startTime: '09:00', endTime: '18:00', gracePeriodMinutes: 15, halfDayHours: 4.5, fullDayHours: 8.5 });
    }

    // 5. Seed Initial Admin & Sample Employee (NO MANAGERS)
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash('Password@123', salt);

    // Initial Admin Account
    let adminUser = StoreUser.findOne({ role: 'Admin' });
    if (!adminUser) {
      const adminEmp = StoreEmployee.create({
        employeeCode: 'ADM-001',
        firstName: 'System',
        lastName: 'Administrator',
        username: 'admin',
        gender: 'Male',
        email: 'admin@ems.com',
        phone: '+919876543210',
        designation: 'Employee',
        designationName: 'Admin',
        departmentName: 'Engineering',
        joiningDate: '2020-01-01',
        employmentType: 'Full-Time',
        workLocation: 'Headquarters',
        employeeStatus: 'Active'
      });

      adminUser = StoreUser.create({
        username: 'admin',
        email: 'admin@ems.com',
        password: hashedPassword,
        role: 'Admin',
        employeeId: adminEmp._id,
        isActive: true
      });
      StoreEmployee.findByIdAndUpdate(adminEmp._id, { userId: adminUser._id });
    } else {
      StoreUser.findByIdAndUpdate(adminUser._id, { password: hashedPassword, username: 'admin' });
    }

    // 6. Leave Policies (Strictly Sick Leave, Unpaid Leave, Emergency Leave)
    if (StoreLeavePolicy.countDocuments() === 0) {
      StoreLeavePolicy.create({ leaveType: 'Sick Leave', daysPerYear: 10, carryForwardMax: 5, requiresApproval: true, description: 'Medical and health recuperation quota' });
      StoreLeavePolicy.create({ leaveType: 'Unpaid Leave', daysPerYear: 30, carryForwardMax: 0, requiresApproval: true, description: 'Leave without pay (does not deduct from paid balances)' });
      StoreLeavePolicy.create({ leaveType: 'Emergency Leave', daysPerYear: 5, carryForwardMax: 0, requiresApproval: true, description: 'Urgent emergency allowance quota' });
    }

    // 7. Work Categories
    if (StoreWorkCategory.countDocuments() === 0) {
      const categories = [
        { name: 'Customer Calls', defaultDailyTarget: 35, unit: 'calls' },
        { name: 'Follow-ups', defaultDailyTarget: 20, unit: 'leads' },
        { name: 'Sales', defaultDailyTarget: 3, unit: 'deals' },
        { name: 'Admissions', defaultDailyTarget: 8, unit: 'enrollments' },
        { name: 'Social Media Posts', defaultDailyTarget: 5, unit: 'posts' },
        { name: 'Designs', defaultDailyTarget: 4, unit: 'designs' },
        { name: 'Data Entry', defaultDailyTarget: 100, unit: 'rows' },
        { name: 'Projects', defaultDailyTarget: 2, unit: 'milestones' },
        { name: 'Teaching Hours', defaultDailyTarget: 3, unit: 'hours' },
        { name: 'Development Tasks', defaultDailyTarget: 6, unit: 'tickets' }
      ];
      categories.forEach(c => StoreWorkCategory.create(c));
    }

    // 8. Holidays
    if (StoreHoliday.countDocuments() === 0) {
      StoreHoliday.create({ title: 'New Year Holiday', date: '2026-01-01', dayOfWeek: 'Thursday', type: 'Public' });
      StoreHoliday.create({ title: 'Republic Day', date: '2026-01-26', dayOfWeek: 'Monday', type: 'National' });
      StoreHoliday.create({ title: 'Labor Day', date: '2026-05-01', dayOfWeek: 'Friday', type: 'Public' });
      StoreHoliday.create({ title: 'Independence Day', date: '2026-08-15', dayOfWeek: 'Saturday', type: 'National' });
      StoreHoliday.create({ title: 'Christmas Day', date: '2026-12-25', dayOfWeek: 'Friday', type: 'Public' });
    }

    console.log('[Database] 2-Role System (Admin & Employee) verified & initialized.');
  } catch (error) {
    console.error('[Database] Seeding error:', error);
  }
};

module.exports = seedDatabase;
