const { 
  StoreDepartment, StoreDesignation, StoreShift 
} = require('../models/Organization');
const { 
  StoreNotification, StoreHoliday, StoreMeeting, StoreDocument, 
  StoreSalaryRecord, StoreOvertime, StoreResignation, StoreAuditLog, StoreSetting 
} = require('../models/Others');
const { validateDateParams, isDateInRange } = require('../utils/dateUtils');

// Generic handler creator for simple collections
const createCrudHandler = (store) => ({
  getAll: async (req, res) => {
    try {
      const data = await store.find();
      res.json({ success: true, count: data.length, data });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },
  create: async (req, res) => {
    try {
      const item = await store.create(req.body);
      res.status(201).json({ success: true, data: item });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },
  update: async (req, res) => {
    try {
      const item = await store.findByIdAndUpdate(req.params.id, req.body);
      res.json({ success: true, data: item });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  },
  delete: async (req, res) => {
    try {
      const item = await store.findByIdAndDelete(req.params.id);
      res.json({ success: true, data: item });
    } catch (e) {
      res.status(500).json({ success: false, message: e.message });
    }
  }
});

module.exports = {
  departmentCtrl: createCrudHandler(StoreDepartment),
  designationCtrl: createCrudHandler(StoreDesignation),
  shiftCtrl: createCrudHandler(StoreShift),
  holidayCtrl: createCrudHandler(StoreHoliday),
  meetingCtrl: createCrudHandler(StoreMeeting),
  documentCtrl: createCrudHandler(StoreDocument),
  salaryCtrl: createCrudHandler(StoreSalaryRecord),
  overtimeCtrl: createCrudHandler(StoreOvertime),
  resignationCtrl: createCrudHandler(StoreResignation),
  auditLogCtrl: {
    getAll: async (req, res) => {
      try {
        const { fromDate, toDate, dateFrom, dateTo, search, module: mod } = req.query;
        let logs = await StoreAuditLog.find();

        const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
        if (!dateValidation.valid) {
          return res.status(400).json({ success: false, message: dateValidation.error });
        }
        const { from, to } = dateValidation;

        if (from || to) {
          logs = logs.filter(l => isDateInRange(l.createdAt, from, to));
        }

        if (mod) {
          logs = logs.filter(l => l.module === mod);
        }

        if (search) {
          const q = search.toLowerCase();
          logs = logs.filter(l =>
            (l.action && l.action.toLowerCase().includes(q)) ||
            (l.performedBy && l.performedBy.toLowerCase().includes(q)) ||
            (l.details && l.details.toLowerCase().includes(q)) ||
            (l.module && l.module.toLowerCase().includes(q))
          );
        }

        // Sort descending by timestamp
        logs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

        res.json({ success: true, count: logs.length, data: logs });
      } catch (err) {
        res.status(500).json({ success: false, message: err.message });
      }
    }
  },
  settingCtrl: {
    get: async (req, res) => {
      const settings = await StoreSetting.findOne() || {};
      res.json({ success: true, data: settings });
    },
    update: async (req, res) => {
      const existing = await StoreSetting.findOne();
      const updated = existing ?
        await StoreSetting.findByIdAndUpdate(existing._id, req.body) :
        await StoreSetting.create(req.body);
      res.json({ success: true, data: updated });
    }
  },
  notificationCtrl: {
    getAll: async (req, res) => {
      const notifs = await StoreNotification.find();
      res.json({ success: true, count: notifs.length, data: notifs });
    },
    markRead: async (req, res) => {
      const notif = await StoreNotification.findByIdAndUpdate(req.params.id, { isRead: true });
      res.json({ success: true, data: notif });
    }
  }
};
