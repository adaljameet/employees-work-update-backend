const mongoose = require('mongoose');
const { getCollection } = require('../utils/dbStore');

const AttendanceSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeCode: { type: String },
  employeeName: { type: String },
  date: { type: String, required: true }, // YYYY-MM-DD
  checkIn: { type: Date },
  checkOut: { type: Date },
  status: { 
    type: String, 
    enum: ['Present', 'Absent', 'Half Day', 'Late Arrival', 'Early Departure', 'Approved Leave', 'Holiday', 'Weekly Off'], 
    default: 'Present' 
  },
  workingHours: { type: Number, default: 0 },
  breakMinutes: { type: Number, default: 0 },
  isLate: { type: Boolean, default: false },
  isEarlyDeparture: { type: Boolean, default: false },
  isManualCorrection: { type: Boolean, default: false },
  correctionReason: { type: String },
  correctedBy: { type: String },
  location: {
    latitude: { type: Number },
    longitude: { type: Number },
    accuracy: { type: Number },
    address: { type: String }
  },
  checkOutLocation: {
    latitude: { type: Number },
    longitude: { type: Number },
    accuracy: { type: Number },
    address: { type: String }
  },
  breaks: [{
    startTime: { type: Date },
    endTime: { type: Date },
    durationMinutes: { type: Number, default: 0 },
    type: { type: String, default: 'Lunch' }
  }]
}, { timestamps: true });

AttendanceSchema.index({ employee: 1, date: 1 });

const ScheduleSchema = new mongoose.Schema({
  title: { type: String, required: true },
  description: { type: String },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeName: { type: String },
  department: { type: String },
  assignedBy: { type: String },
  date: { type: String, required: true }, // YYYY-MM-DD
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  priority: { type: String, enum: ['Low', 'Medium', 'High', 'Urgent'], default: 'Medium' },
  status: { type: String, enum: ['Planned', 'In Progress', 'Completed', 'Cancelled', 'Skipped'], default: 'Planned' },
  reminder: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = {
  MongoAttendance: mongoose.model('Attendance', AttendanceSchema),
  StoreAttendance: getCollection('attendance'),
  MongoSchedule: mongoose.model('Schedule', ScheduleSchema),
  StoreSchedule: getCollection('schedules')
};
