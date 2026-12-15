const mongoose = require('mongoose');
const { getCollection } = require('../utils/dbStore');

const DepartmentSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  description: { type: String },
  manager: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
  managerName: { type: String },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const DesignationSchema = new mongoose.Schema({
  title: { type: String, required: true, unique: true, trim: true },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  departmentName: { type: String },
  description: { type: String },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const ShiftSchema = new mongoose.Schema({
  name: { type: String, required: true },
  startTime: { type: String, required: true }, // e.g. "09:00"
  endTime: { type: String, required: true },   // e.g. "18:00"
  gracePeriodMinutes: { type: Number, default: 15 },
  halfDayHours: { type: Number, default: 4.5 },
  fullDayHours: { type: Number, default: 8.5 },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = {
  MongoDepartment: mongoose.model('Department', DepartmentSchema),
  StoreDepartment: getCollection('departments'),
  MongoDesignation: mongoose.model('Designation', DesignationSchema),
  StoreDesignation: getCollection('designations'),
  MongoShift: mongoose.model('Shift', ShiftSchema),
  StoreShift: getCollection('shifts')
};
