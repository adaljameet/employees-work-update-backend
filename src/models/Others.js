const mongoose = require('mongoose');
const { getCollection } = require('../utils/dbStore');

const NotificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  recipientRole: { type: String },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, enum: ['Info', 'Success', 'Warning', 'Alert'], default: 'Info' },
  isRead: { type: Boolean, default: false },
  link: { type: String }
}, { timestamps: true });

const HolidaySchema = new mongoose.Schema({
  title: { type: String, required: true },
  date: { type: String, required: true }, // YYYY-MM-DD
  dayOfWeek: { type: String },
  type: { type: String, enum: ['National', 'Public', 'Optional', 'Company'], default: 'Public' },
  description: { type: String }
}, { timestamps: true });

const MeetingSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  meetingDate: { type: String, required: true },
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  location: { type: String, default: 'Conference Room A' },
  meetingLink: { type: String },
  organizer: { type: String, required: true },
  participants: [{ type: String }],
  status: { type: String, enum: ['Scheduled', 'In Progress', 'Completed', 'Cancelled'], default: 'Scheduled' }
}, { timestamps: true });

const DocumentSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
  employeeName: { type: String },
  title: { type: String, required: true },
  documentType: { type: String, enum: ['Offer Letter', 'Contract', 'ID Proof', 'Certificate', 'Appraisal', 'Other'], default: 'Other' },
  fileUrl: { type: String, required: true },
  fileSize: { type: String },
  uploadedBy: { type: String },
  isConfidential: { type: Boolean, default: false }
}, { timestamps: true });

const SalaryRecordSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeName: { type: String },
  month: { type: String, required: true }, // YYYY-MM
  basicSalary: { type: Number, default: 0 },
  allowances: { type: Number, default: 0 },
  overtimePay: { type: Number, default: 0 },
  deductions: { type: Number, default: 0 },
  netSalary: { type: Number, default: 0 },
  paymentStatus: { type: String, enum: ['Pending', 'Processed', 'Paid'], default: 'Pending' },
  paymentDate: { type: String },
  remarks: { type: String }
}, { timestamps: true });

const OvertimeSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeName: { type: String },
  date: { type: String, required: true },
  hours: { type: Number, required: true },
  reason: { type: String, required: true },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected'], default: 'Pending' },
  approvedBy: { type: String },
  ratePerHour: { type: Number, default: 0 }
}, { timestamps: true });

const ResignationSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeName: { type: String },
  resignationDate: { type: String, required: true },
  lastWorkingDay: { type: String, required: true },
  reason: { type: String, required: true },
  status: { type: String, enum: ['Submitted', 'Under Review', 'Accepted', 'Rejected', 'Withdrawn'], default: 'Submitted' },
  reviewedBy: { type: String },
  comments: { type: String }
}, { timestamps: true });

const AuditLogSchema = new mongoose.Schema({
  action: { type: String, required: true },
  performedBy: { type: String, required: true },
  role: { type: String },
  module: { type: String, required: true },
  details: { type: String },
  ipAddress: { type: String }
}, { timestamps: true });

const SettingSchema = new mongoose.Schema({
  companyName: { type: String, default: 'Enterprise EMS Inc.' },
  companyEmail: { type: String, default: 'contact@enterprise-ems.com' },
  companyPhone: { type: String, default: '+1 (555) 019-2834' },
  address: { type: String, default: '100 Enterprise Way, Suite 400, Silicon Valley, CA' },
  timezone: { type: String, default: 'UTC+05:30' },
  currency: { type: String, default: 'USD ($)' },
  workHoursPerDay: { type: Number, default: 8.5 },
  gracePeriodMinutes: { type: Number, default: 15 }
}, { timestamps: true });

module.exports = {
  MongoNotification: mongoose.model('Notification', NotificationSchema),
  StoreNotification: getCollection('notifications'),
  MongoHoliday: mongoose.model('Holiday', HolidaySchema),
  StoreHoliday: getCollection('holidays'),
  MongoMeeting: mongoose.model('Meeting', MeetingSchema),
  StoreMeeting: getCollection('meetings'),
  MongoDocument: mongoose.model('Document', DocumentSchema),
  StoreDocument: getCollection('documents'),
  MongoSalaryRecord: mongoose.model('SalaryRecord', SalaryRecordSchema),
  StoreSalaryRecord: getCollection('salaryRecords'),
  MongoOvertime: mongoose.model('Overtime', OvertimeSchema),
  StoreOvertime: getCollection('overtimes'),
  MongoResignation: mongoose.model('Resignation', ResignationSchema),
  StoreResignation: getCollection('resignations'),
  MongoAuditLog: mongoose.model('AuditLog', AuditLogSchema),
  StoreAuditLog: getCollection('auditLogs'),
  MongoSetting: mongoose.model('Setting', SettingSchema),
  StoreSetting: getCollection('settings')
};
