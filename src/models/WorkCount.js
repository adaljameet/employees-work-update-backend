const mongoose = require('mongoose');
const { getCollection } = require('../utils/dbStore');

const WorkCategorySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  description: { type: String },
  defaultDailyTarget: { type: Number, default: 10 },
  unit: { type: String, default: 'units' }, // e.g. calls, tickets, commits
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const WorkCountSchema = new mongoose.Schema({
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
  employeeName: { type: String },
  date: { type: String, required: true }, // YYYY-MM-DD
  category: { type: String, required: true },
  target: { type: Number, required: true, default: 0 },
  actualCompleted: { type: Number, required: true, default: 0 },
  achievementPercentage: { type: Number, default: 0 },
  description: { type: String },
  attachment: { type: String },
  verificationStatus: { type: String, enum: ['Pending', 'Verified', 'Rejected'], default: 'Pending' },
  verifiedBy: { type: String }
}, { timestamps: true });

module.exports = {
  MongoWorkCategory: mongoose.model('WorkCategory', WorkCategorySchema),
  StoreWorkCategory: getCollection('workCategories'),
  MongoWorkCount: mongoose.model('WorkCount', WorkCountSchema),
  StoreWorkCount: getCollection('workCounts')
};
