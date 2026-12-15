const mongoose = require('mongoose');
const { getCollection } = require('../utils/dbStore');

const ALLOWED_LEAVE_TYPES = ['Sick Leave', 'Unpaid Leave', 'Emergency Leave'];

const LeavePolicySchema = new mongoose.Schema({
  leaveType: { 
    type: String, 
    required: true, 
    unique: true
  },
  daysPerYear: { type: Number, required: true },
  carryForwardMax: { type: Number, default: 0 },
  requiresApproval: { type: Boolean, default: true },
  description: { type: String }
}, { timestamps: true });

const LeaveBalanceSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeName: { type: String },
  year: { type: Number, required: true },
  balances: [{
    leaveType: { type: String, required: true },
    total: { type: Number, default: 0 },
    used: { type: Number, default: 0 },
    available: { type: Number, default: 0 }
  }]
}, { timestamps: true });

const LeaveRequestSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeCode: { type: String },
  employeeName: { type: String },
  leaveType: { 
    type: String, 
    required: true
  },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  totalDays: { type: Number, required: true },
  reason: { type: String, required: true },
  status: { type: String, enum: ['Pending', 'Approved', 'Rejected', 'Cancelled'], default: 'Pending' },
  approvedBy: { type: String },
  rejectionReason: { type: String },
  attachment: { type: String }
}, { timestamps: true });

module.exports = {
  ALLOWED_LEAVE_TYPES,
  MongoLeavePolicy: mongoose.model('LeavePolicy', LeavePolicySchema),
  StoreLeavePolicy: getCollection('leavePolicies'),
  MongoLeaveBalance: mongoose.model('LeaveBalance', LeaveBalanceSchema),
  StoreLeaveBalance: getCollection('leaveBalances'),
  MongoLeaveRequest: mongoose.model('LeaveRequest', LeaveRequestSchema),
  StoreLeaveRequest: getCollection('leaveRequests')
};
