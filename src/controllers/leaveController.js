const { StoreLeaveRequest, StoreLeaveBalance, StoreLeavePolicy, ALLOWED_LEAVE_TYPES } = require('../models/Leave');
const { StoreEmployee } = require('../models/Employee');
const { StoreAuditLog } = require('../models/Others');
const { validateDateParams, isDateInRange, extractLocalDateStr } = require('../utils/dateUtils');

const DEFAULT_POLICIES = [
  { leaveType: 'Sick Leave', daysPerYear: 10, carryForwardMax: 5, requiresApproval: true, description: 'Medical and health recuperation quota' },
  { leaveType: 'Unpaid Leave', daysPerYear: 30, carryForwardMax: 0, requiresApproval: true, description: 'Leave without pay (does not deduct from paid leave balances)' },
  { leaveType: 'Emergency Leave', daysPerYear: 5, carryForwardMax: 0, requiresApproval: true, description: 'Urgent emergency allowance quota' }
];

exports.getLeaveRequests = async (req, res) => {
  try {
    const { fromDate, toDate, dateFrom, dateTo, status, employeeId } = req.query;
    let leaves = await StoreLeaveRequest.find();

    const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
    if (!dateValidation.valid) {
      return res.status(400).json({ success: false, message: dateValidation.error });
    }
    const { from, to } = dateValidation;

    if (from || to) {
      leaves = leaves.filter(l => {
        const start = l.startDate ? extractLocalDateStr(l.startDate) : '';
        const end = l.endDate ? extractLocalDateStr(l.endDate) : start;

        if (start && end) {
          if (from && to) {
            return start <= to && end >= from;
          }
          if (from) return end >= from;
          if (to) return start <= to;
        } else if (start) {
          return isDateInRange(start, from, to);
        }

        return false;
      });
    }

    if (status) {
      leaves = leaves.filter(l => l.status === status);
    }
    if (req.user.role === 'Employee') {
      leaves = leaves.filter(l => l.employee === req.user.employeeId);
    } else if (employeeId) {
      leaves = leaves.filter(l => l.employee === employeeId);
    }
    res.json({ success: true, count: leaves.length, data: leaves });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.applyLeave = async (req, res) => {
  try {
    const { leaveType, startDate, endDate, totalDays, reason } = req.body;

    // Strict validation: Only the 3 allowed leave types for new requests
    if (!ALLOWED_LEAVE_TYPES.includes(leaveType)) {
      return res.status(400).json({
        success: false,
        message: `Invalid leave type. Only ${ALLOWED_LEAVE_TYPES.join(', ')} are supported.`
      });
    }

    const employee = await StoreEmployee.findById(req.user.employeeId);

    // Validate balance: Sick Leave and Emergency Leave follow quota limits; Unpaid Leave does not deduct from paid balances
    if (leaveType !== 'Unpaid Leave') {
      const balanceRecord = await StoreLeaveBalance.findOne({ employee: req.user.employeeId });
      if (balanceRecord) {
        const typeBal = (balanceRecord.balances || []).find(b => b.leaveType === leaveType);
        if (typeBal && typeBal.available < Number(totalDays)) {
          return res.status(400).json({
            success: false,
            message: `Insufficient leave balance for ${leaveType}. Available: ${typeBal.available} day(s), Requested: ${totalDays} day(s)`
          });
        }
      }
    }

    const leave = await StoreLeaveRequest.create({
      employee: req.user.employeeId,
      employeeCode: employee ? employee.employeeCode : '',
      employeeName: employee ? `${employee.firstName} ${employee.lastName}` : (req.user.username || 'Employee'),
      leaveType,
      startDate,
      endDate,
      totalDays: Number(totalDays),
      reason,
      status: 'Pending'
    });

    res.status(201).json({ success: true, message: 'Leave application submitted successfully', data: leave });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateLeave = async (req, res) => {
  try {
    const existing = await StoreLeaveRequest.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
    }

    if (req.user.role === 'Employee' && existing.employee !== req.user.employeeId) {
      return res.status(403).json({ success: false, message: 'Not authorized to edit this leave request' });
    }

    const { leaveType, startDate, endDate, totalDays, reason } = req.body;
    if (leaveType && !ALLOWED_LEAVE_TYPES.includes(leaveType)) {
      return res.status(400).json({ success: false, message: `Invalid leave type. Only ${ALLOWED_LEAVE_TYPES.join(', ')} are supported.` });
    }

    const updated = await StoreLeaveRequest.findByIdAndUpdate(req.params.id, {
      ...(leaveType && { leaveType }),
      ...(startDate && { startDate }),
      ...(endDate && { endDate }),
      ...(totalDays !== undefined && { totalDays: Number(totalDays) }),
      ...(reason && { reason: reason.trim() })
    });

    res.json({ success: true, message: 'Leave request updated successfully', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.deleteLeave = async (req, res) => {
  try {
    const existing = await StoreLeaveRequest.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
    }

    if (req.user.role === 'Employee' && existing.employee !== req.user.employeeId) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this leave request' });
    }

    // If leave was Approved, revert balance if needed
    if (existing.status === 'Approved' && existing.leaveType !== 'Unpaid Leave') {
      const balanceRecord = await StoreLeaveBalance.findOne({ employee: existing.employee });
      if (balanceRecord) {
        let balances = balanceRecord.balances || [];
        balances = balances.map(b => {
          if (b.leaveType === existing.leaveType) {
            const used = Math.max(0, (b.used || 0) - Number(existing.totalDays));
            const available = Math.max(0, (b.total || 0) - used);
            return { ...b, used, available };
          }
          return b;
        });
        await StoreLeaveBalance.findByIdAndUpdate(balanceRecord._id, { balances });
      }
    }

    await StoreLeaveRequest.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Leave request deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateLeaveStatus = async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;
    const leave = await StoreLeaveRequest.findById(req.params.id);
    if (!leave) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
    }

    const updated = await StoreLeaveRequest.findByIdAndUpdate(req.params.id, {
      status,
      rejectionReason,
      approvedBy: req.user.email || req.user.username
    });

    // Deduct leave balance if approved
    if (status === 'Approved') {
      const balanceRecord = await StoreLeaveBalance.findOne({ employee: leave.employee });
      if (balanceRecord) {
        let balances = balanceRecord.balances || [];
        let found = false;

        balances = balances.map(b => {
          if (b.leaveType === leave.leaveType) {
            found = true;
            const used = (b.used || 0) + Number(leave.totalDays);
            // Unpaid Leave tracks used count without deducting from paid quotas
            const available = Math.max(0, (b.total || 0) - used);
            return { ...b, used, available };
          }
          return b;
        });

        // If this leave type entry wasn't initialized yet, add it
        if (!found) {
          const defaultPolicy = DEFAULT_POLICIES.find(p => p.leaveType === leave.leaveType);
          const totalDays = defaultPolicy ? defaultPolicy.daysPerYear : 10;
          const used = Number(leave.totalDays);
          balances.push({
            leaveType: leave.leaveType,
            total: totalDays,
            used,
            available: Math.max(0, totalDays - used)
          });
        }

        await StoreLeaveBalance.findByIdAndUpdate(balanceRecord._id, { balances });
      }
    }

    await StoreAuditLog.create({
      action: 'LEAVE_DECISION',
      performedBy: req.user.email || req.user.username,
      role: req.user.role,
      module: 'Leave Management',
      details: `${status} leave for ${leave.employeeName} (${leave.leaveType}: ${leave.startDate} to ${leave.endDate}, ${leave.totalDays} day(s))`
    });

    res.json({ success: true, message: `Leave request ${status.toLowerCase()}`, data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getLeaveBalances = async (req, res) => {
  try {
    let balances = await StoreLeaveBalance.find();
    if (req.user.role === 'Employee') {
      balances = balances.filter(b => b.employee === req.user.employeeId);
    }

    const policies = (await StoreLeavePolicy.find()).filter(p => ALLOWED_LEAVE_TYPES.includes(p.leaveType));
    const policyMap = {};
    DEFAULT_POLICIES.forEach(dp => { policyMap[dp.leaveType] = dp.daysPerYear; });
    policies.forEach(p => { policyMap[p.leaveType] = p.daysPerYear; });

    // Filter balances to exclusively surface the 3 allowed categories (Sick, Unpaid, Emergency)
    const sanitized = balances.map(rec => {
      const subBalances = rec.balances || [];
      const filtered = subBalances.filter(b => ALLOWED_LEAVE_TYPES.includes(b.leaveType));

      // Ensure all 3 allowed types exist in each employee's record and reflect Admin-configured quota
      const existingTypes = new Set(filtered.map(b => b.leaveType));
      ALLOWED_LEAVE_TYPES.forEach(type => {
        const policyDays = policyMap[type] !== undefined ? policyMap[type] : 10;
        if (!existingTypes.has(type)) {
          filtered.push({
            leaveType: type,
            total: policyDays,
            used: 0,
            available: policyDays
          });
        } else {
          const item = filtered.find(b => b.leaveType === type);
          if (item) {
            item.total = policyDays;
            item.available = Math.max(0, policyDays - (item.used || 0));
          }
        }
      });

      return {
        ...rec,
        balances: filtered
      };
    });

    res.json({ success: true, count: sanitized.length, data: sanitized });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.getLeavePolicies = async (req, res) => {
  try {
    let policies = await StoreLeavePolicy.find();

    // Filter to only the 3 allowed leave policies
    policies = policies.filter(p => ALLOWED_LEAVE_TYPES.includes(p.leaveType));

    // Ensure defaults exist for all 3 categories
    const existingTypes = new Set(policies.map(p => p.leaveType));
    for (const dp of DEFAULT_POLICIES) {
      if (!existingTypes.has(dp.leaveType)) {
        const created = await StoreLeavePolicy.create(dp);
        policies.push(created);
      }
    }

    res.json({ success: true, count: policies.length, data: policies });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateLeaveQuotas = async (req, res) => {
  try {
    const { quotas } = req.body;
    if (!quotas || typeof quotas !== 'object') {
      return res.status(400).json({ success: false, message: 'Invalid quotas configuration payload' });
    }

    for (const [leaveType, days] of Object.entries(quotas)) {
      if (!ALLOWED_LEAVE_TYPES.includes(leaveType)) continue;
      const daysNum = Math.max(0, Number(days) || 0);

      let policy = await StoreLeavePolicy.findOne({ leaveType });
      if (policy) {
        await StoreLeavePolicy.findByIdAndUpdate(policy._id, { daysPerYear: daysNum });
      } else {
        const def = DEFAULT_POLICIES.find(p => p.leaveType === leaveType);
        await StoreLeavePolicy.create({
          leaveType,
          daysPerYear: daysNum,
          carryForwardMax: def ? def.carryForwardMax : 0,
          requiresApproval: true,
          description: def ? def.description : `${leaveType} quota`
        });
      }

      // Sync updated quota across all employees in StoreLeaveBalance
      const allBalances = await StoreLeaveBalance.find();
      for (const bRecord of allBalances) {
        let found = false;
        const updatedSubBalances = (bRecord.balances || [])
          .filter(b => ALLOWED_LEAVE_TYPES.includes(b.leaveType))
          .map(b => {
            if (b.leaveType === leaveType) {
              found = true;
              const used = b.used || 0;
              const available = Math.max(0, daysNum - used);
              return { ...b, total: daysNum, available };
            }
            return b;
          });

        if (!found) {
          updatedSubBalances.push({
            leaveType,
            total: daysNum,
            used: 0,
            available: daysNum
          });
        }

        await StoreLeaveBalance.findByIdAndUpdate(bRecord._id, { balances: updatedSubBalances });
      }
    }

    await StoreAuditLog.create({
      action: 'UPDATE_LEAVE_QUOTAS',
      performedBy: req.user.username || req.user.email,
      role: 'Admin',
      module: 'Leave Management',
      details: `Admin configured annual leave quotas: ${JSON.stringify(quotas)}`
    });

    const updatedPolicies = (await StoreLeavePolicy.find()).filter(p => ALLOWED_LEAVE_TYPES.includes(p.leaveType));
    res.json({ success: true, message: 'Leave quotas updated and synced successfully across all employees', data: updatedPolicies });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
