const mongoose = require('mongoose');
const { getCollection } = require('../utils/dbStore');

const TaskSchema = new mongoose.Schema({
  taskId: { type: String, required: true, unique: true },
  title: { type: String, required: true },
  description: { type: String },
  assignedEmployees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Employee' }],
  assignedEmployeeNames: [{ type: String }],
  assignedBy: { type: String },
  department: { type: String },
  category: { type: String, default: 'General' },
  priority: { type: String, enum: ['Low', 'Medium', 'High', 'Urgent', 'Critical'], default: 'Medium' },
  startDate: { type: String },
  dueDate: { type: String },
  estimatedHours: { type: Number, default: 0 },
  attachments: [{ type: String }],
  additionalNotes: { type: String },
  status: { 
    type: String, 
    enum: ['To Do', 'In Progress', 'Submitted for Review', 'Approved / Completed', 'Rework Required'], 
    default: 'To Do' 
  },
  progressPercentage: { type: Number, default: 0 },
  reviewComments: { type: String }
}, { timestamps: true });

const WorkUpdateSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeName: { type: String },
  date: { type: String, required: true }, // YYYY-MM-DD
  relatedTask: { type: mongoose.Schema.Types.ObjectId, ref: 'Task' },
  taskTitle: { type: String },
  workTitle: { type: String, required: true },
  workDescription: { type: String, required: true },
  startTime: { type: String },
  endTime: { type: String },
  timeSpent: { type: Number, default: 0 }, // in hours or minutes
  progressPercentage: { type: Number, default: 0 },
  workStatus: { type: String, enum: ['Pending Review', 'Approved', 'Rejected', 'Revision Requested'], default: 'Pending Review' },
  attachments: [{ type: String }],
  remarks: { type: String },
  reviewedBy: { type: String }
}, { timestamps: true });

module.exports = {
  MongoTask: mongoose.model('Task', TaskSchema),
  StoreTask: getCollection('tasks'),
  MongoWorkUpdate: mongoose.model('WorkUpdate', WorkUpdateSchema),
  StoreWorkUpdate: getCollection('workUpdates')
};
