const mongoose = require('mongoose');
const { getCollection } = require('../utils/dbStore');

const EmployeeSchema = new mongoose.Schema({
  employeeCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, required: true, trim: true },
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  gender: { type: String, enum: ['Male', 'Female', 'Other'], default: 'Male' },
  dateOfBirth: { type: Date },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, required: true, trim: true },
  address: { type: String, default: '' },
  profilePhoto: { type: String, default: '' },
  department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department' },
  departmentName: { type: String, default: 'General' },
  designation: { type: String, enum: ['Intern', 'Employee'], default: 'Employee', required: true },
  designationName: { type: String, default: 'Employee' },
  joiningDate: { type: Date, default: Date.now },
  employmentType: { type: String, enum: ['Full-Time', 'Part-Time', 'Contract', 'Intern'], default: 'Full-Time' },
  workLocation: { type: String, default: 'Headquarters' },
  employeeStatus: { type: String, enum: ['Active', 'Probation', 'Notice Period', 'Terminated', 'Resigned', 'Inactive'], default: 'Active' },
  emergencyContact: {
    name: { type: String, default: '' },
    relationship: { type: String, default: '' },
    phone: { type: String, default: '' }
  },
  salaryInformation: {
    basicSalary: { type: Number, default: 5000 },
    allowances: { type: Number, default: 1000 },
    deductions: { type: Number, default: 200 },
    netSalary: { type: Number, default: 5800 }
  },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

EmployeeSchema.index({ employeeCode: 1 }, { unique: true });
EmployeeSchema.index({ username: 1 }, { unique: true });
EmployeeSchema.index({ email: 1 }, { unique: true });
EmployeeSchema.index({ department: 1 });

module.exports = {
  MongoEmployee: mongoose.model('Employee', EmployeeSchema),
  StoreEmployee: getCollection('employees')
};
