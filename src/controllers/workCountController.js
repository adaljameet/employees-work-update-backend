const { StoreWorkCount, StoreWorkCategory } = require('../models/WorkCount');
const { StoreEmployee } = require('../models/Employee');
const { validateDateParams, isDateInRange, extractLocalDateStr } = require('../utils/dateUtils');

exports.getWorkCounts = async (req, res) => {
  try {
    const { fromDate, toDate, dateFrom, dateTo, date, employeeId } = req.query;
    let counts = await StoreWorkCount.find();

    const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
    if (!dateValidation.valid) {
      return res.status(400).json({ success: false, message: dateValidation.error });
    }
    const { from, to } = dateValidation;

    if (date) {
      counts = counts.filter(c => {
        const d = c.date || extractLocalDateStr(c.createdAt);
        return d === date;
      });
    }

    if (from || to) {
      counts = counts.filter(c => {
        const d = c.date || c.createdAt;
        return isDateInRange(d, from, to);
      });
    }

    if (req.user.role === 'Employee') {
      counts = counts.filter(c => c.employee === req.user.employeeId);
    } else if (employeeId) {
      counts = counts.filter(c => c.employee === employeeId);
    }
    res.json({ success: true, count: counts.length, data: counts });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.submitWorkCount = async (req, res) => {
  try {
    const { category, target, actualCompleted, description, date } = req.body;
    const employee = await StoreEmployee.findById(req.user.employeeId);

    const t = Number(target) || 0;
    const a = Number(actualCompleted) || 0;
    const achievementPercentage = t > 0 ? parseFloat(((a / t) * 100).toFixed(1)) : (a > 0 ? 100 : 0);

    const count = await StoreWorkCount.create({
      employee: req.user.employeeId,
      employeeName: employee ? `${employee.firstName} ${employee.lastName}` : '',
      date: date || new Date().toISOString().split('T')[0],
      category,
      target: t,
      actualCompleted: a,
      achievementPercentage,
      description,
      verificationStatus: 'Pending'
    });

    res.status(201).json({ success: true, message: 'Work count logged successfully', data: count });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.verifyWorkCount = async (req, res) => {
  try {
    const { status } = req.body;
    const count = await StoreWorkCount.findByIdAndUpdate(req.params.id, {
      verificationStatus: status,
      verifiedBy: req.user.email
    });
    res.json({ success: true, message: `Work count marked as ${status}`, data: count });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getCategories = async (req, res) => {
  try {
    const categories = await StoreWorkCategory.find();
    res.json({ success: true, count: categories.length, data: categories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
