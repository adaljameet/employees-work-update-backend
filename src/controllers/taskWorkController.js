const { StoreTask, StoreWorkUpdate } = require('../models/TaskWork');
const { StoreSchedule } = require('../models/AttendanceSchedule');
const { StoreEmployee } = require('../models/Employee');
const { StoreAuditLog } = require('../models/Others');
const { validateDateParams, isDateInRange, extractLocalDateStr } = require('../utils/dateUtils');

// Tasks
exports.getTasks = async (req, res) => {
  try {
    const { status, priority, date, search, category, employeeId, fromDate, toDate, dateFrom, dateTo } = req.query;
    let tasks = await StoreTask.find();

    const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
    if (!dateValidation.valid) {
      return res.status(400).json({ success: false, message: dateValidation.error });
    }
    const { from, to } = dateValidation;

    // Security Authorization: Employees can ONLY view tasks assigned to them
    if (req.user.role === 'Employee') {
      tasks = tasks.filter(t => t.assignedEmployees && t.assignedEmployees.includes(req.user.employeeId));
    } else if (employeeId) {
      tasks = tasks.filter(t => t.assignedEmployees && t.assignedEmployees.includes(employeeId));
    }

    if (status) {
      tasks = tasks.filter(t => t.status === status);
    }
    if (priority) {
      tasks = tasks.filter(t => t.priority === priority);
    }
    if (category) {
      tasks = tasks.filter(t => t.category === category);
    }
    if (date) {
      tasks = tasks.filter(t =>
        (t.startDate && t.startDate.startsWith(date)) ||
        (t.dueDate && t.dueDate.startsWith(date)) ||
        (t.createdAt && t.createdAt.startsWith(date))
      );
    }
    if (from || to) {
      tasks = tasks.filter(t => {
        const start = t.startDate ? extractLocalDateStr(t.startDate) : '';
        const due = t.dueDate ? extractLocalDateStr(t.dueDate) : '';
        const created = t.createdAt ? extractLocalDateStr(t.createdAt) : '';

        // Check if created, start, or due falls in range
        if (created && isDateInRange(created, from, to)) return true;
        if (start && isDateInRange(start, from, to)) return true;
        if (due && isDateInRange(due, from, to)) return true;

        // If both start and due are set, check if task duration overlaps [from, to]
        if (start && due) {
          if (from && to) {
            return start <= to && due >= from;
          }
          if (from) return due >= from;
          if (to) return start <= to;
        }

        return false;
      });
    }
    if (search) {
      const q = search.toLowerCase();
      tasks = tasks.filter(t =>
        (t.title && t.title.toLowerCase().includes(q)) ||
        (t.description && t.description.toLowerCase().includes(q)) ||
        (t.taskId && t.taskId.toLowerCase().includes(q)) ||
        (t.assignedEmployeeNames && t.assignedEmployeeNames.some(n => n.toLowerCase().includes(q)))
      );
    }

    // Sort by createdAt descending
    tasks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    res.json({ success: true, count: tasks.length, data: tasks });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createTask = async (req, res) => {
  try {
    const {
      title,
      description,
      priority,
      startDate,
      dueDate,
      category,
      additionalNotes,
      estimatedHours
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Task Title is required' });
    }
    if (!description || !description.trim()) {
      return res.status(400).json({ success: false, message: 'Task Description is required' });
    }

    let assignedEmployees = [];
    let assignedEmployeeNames = [];
    let department = req.body.department || 'General';

    if (req.user.role === 'Employee') {
      // Security Enforcement: Employee MUST be assigned only to themselves
      const empId = req.user.employeeId;
      if (!empId) {
        return res.status(400).json({ success: false, message: 'User does not have an associated employee profile' });
      }
      const emp = await StoreEmployee.findById(empId);
      assignedEmployees = [empId];
      const fullName = emp ? `${emp.firstName} ${emp.lastName}`.trim() : (req.user.username || 'Self');
      assignedEmployeeNames = [fullName];
      department = emp?.departmentName || 'General';
    } else {
      // Admin task assignment
      if (req.body.assignedEmployees) {
        assignedEmployees = Array.isArray(req.body.assignedEmployees)
          ? req.body.assignedEmployees
          : [req.body.assignedEmployees];
      }
      if (req.body.assignedEmployeeNames) {
        assignedEmployeeNames = Array.isArray(req.body.assignedEmployeeNames)
          ? req.body.assignedEmployeeNames
          : [req.body.assignedEmployeeNames];
      } else if (assignedEmployees.length > 0) {
        assignedEmployeeNames = await Promise.all(assignedEmployees.map(async id => {
          const emp = await StoreEmployee.findById(id);
          return emp ? `${emp.firstName} ${emp.lastName}`.trim() : 'Employee';
        }));
      }
    }

    // Attachments handling
    let attachments = [];
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      attachments = req.files.map(f => `/uploads/${f.filename}`);
    } else if (req.body.attachments) {
      attachments = Array.isArray(req.body.attachments) ? req.body.attachments : [req.body.attachments];
    }

    const taskId = 'TSK-' + Math.floor(1000 + Math.random() * 9000);
    const nowIso = new Date().toISOString();

    const task = await StoreTask.create({
      taskId,
      title: title.trim(),
      description: additionalNotes && additionalNotes.trim()
        ? `${description.trim()}\n\nAdditional Notes: ${additionalNotes.trim()}`
        : description.trim(),
      additionalNotes: additionalNotes ? additionalNotes.trim() : '',
      assignedEmployees,
      assignedEmployeeNames,
      assignedBy: req.user.username || req.user.email,
      department,
      category: category || 'Development Tasks',
      priority: priority || 'Medium',
      startDate: startDate || nowIso.split('T')[0],
      dueDate: dueDate || '',
      estimatedHours: Number(estimatedHours) || 8,
      attachments,
      status: req.body.status || 'To Do',
      progressPercentage: 0,
      createdAt: nowIso,
      updatedAt: nowIso
    });

    await StoreAuditLog.create({
      action: 'CREATE_TASK',
      performedBy: req.user.username || req.user.email,
      role: req.user.role,
      module: 'Task Management',
      details: `${req.user.role} ${req.user.username || req.user.email} created task ${taskId}: "${title.trim()}"`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.status(201).json({ success: true, message: 'Task created successfully', data: task });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateTask = async (req, res) => {
  try {
    const task = await StoreTask.findByIdAndUpdate(req.params.id, req.body);
    res.json({ success: true, data: task });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Work Updates
exports.getWorkUpdates = async (req, res) => {
  try {
    const { fromDate, toDate, dateFrom, dateTo, date } = req.query;
    let updates = await StoreWorkUpdate.find();

    const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
    if (!dateValidation.valid) {
      return res.status(400).json({ success: false, message: dateValidation.error });
    }
    const { from, to } = dateValidation;

    if (from || to) {
      updates = updates.filter(u => {
        const d = u.date || u.createdAt;
        return isDateInRange(d, from, to);
      });
    }

    if (date) {
      updates = updates.filter(u => u.date === date);
    }

    // Role security: Employees only access their own records
    if (req.user.role === 'Employee') {
      updates = updates.filter(u => u.employee === req.user.employeeId);
    } else if (req.query.employeeId) {
      updates = updates.filter(u => u.employee === req.query.employeeId);
    }

    // Dynamic resolution of registered employee names from StoreEmployee
    const employees = await StoreEmployee.find();
    const empMap = new Map();
    employees.forEach(e => {
      empMap.set(e._id.toString(), e);
    });

    const populatedUpdates = updates.map(u => {
      const emp = u.employee ? empMap.get(u.employee.toString()) : null;
      const employeeName = emp
        ? `${emp.firstName} ${emp.lastName}`.trim()
        : (u.employeeName || 'Unknown Employee');
      const employeeCode = emp ? emp.employeeCode : (u.employeeCode || 'N/A');
      return {
        ...u,
        employeeName,
        employeeCode,
        employeeDetails: emp ? {
          _id: emp._id,
          firstName: emp.firstName,
          lastName: emp.lastName,
          employeeCode: emp.employeeCode,
          designation: emp.designation || emp.designationName,
          department: emp.departmentName
        } : null
      };
    });

    res.json({ success: true, count: populatedUpdates.length, data: populatedUpdates });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.submitWorkUpdate = async (req, res) => {
  try {
    let employeeId = req.user.employeeId;
    let employeeName = '';
    if (employeeId) {
      const emp = await StoreEmployee.findById(employeeId);
      if (emp) {
        employeeName = `${emp.firstName} ${emp.lastName}`;
      }
    } else if (req.body.employee) {
      employeeId = req.body.employee;
      const emp = await StoreEmployee.findById(employeeId);
      if (emp) employeeName = `${emp.firstName} ${emp.lastName}`;
    }

    const {
      date,
      workTitle,
      workDescription,
      completedTasks,
      pendingTasks,
      challenges,
      notes,
      timeSpent,
      progressPercentage = 100,
      relatedTask,
      taskTitle,
      attendanceId
    } = req.body;

    const finalTitle = workTitle || (completedTasks ? (completedTasks.length > 50 ? completedTasks.substring(0, 47) + '...' : completedTasks) : 'Daily Work Activity');
    const finalDesc = workDescription || (completedTasks ? `Completed: ${completedTasks}` : 'Daily work log completed.');

    const update = await StoreWorkUpdate.create({
      employee: employeeId,
      employeeName: employeeName || req.body.employeeName || req.user.username || 'Employee',
      date: date || new Date().toISOString().split('T')[0],
      workTitle: finalTitle,
      workDescription: finalDesc,
      completedTasks: completedTasks || '',
      pendingTasks: pendingTasks || '',
      challenges: challenges || '',
      notes: notes || '',
      timeSpent: Number(timeSpent) || 0,
      progressPercentage: Number(progressPercentage) || 100,
      relatedTask: relatedTask || null,
      taskTitle: taskTitle || '',
      attendanceId: attendanceId || null,
      workStatus: 'Pending Review'
    });

    await StoreAuditLog.create({
      action: 'WORK_UPDATE_SUBMITTED',
      performedBy: req.user.username || req.user.email,
      role: req.user.role,
      module: 'Daily Work Update',
      details: `Work update "${finalTitle}" submitted by ${employeeName || req.user.username} (${timeSpent || 0} hrs)`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.status(201).json({ success: true, message: 'Work update submitted successfully', data: update });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.reviewWorkUpdate = async (req, res) => {
  try {
    const { status, remarks } = req.body;
    const update = await StoreWorkUpdate.findByIdAndUpdate(req.params.id, {
      workStatus: status,
      remarks,
      reviewedBy: req.user.username || req.user.email
    });
    res.json({ success: true, message: `Work update ${status.toLowerCase()}`, data: update });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateWorkUpdate = async (req, res) => {
  try {
    const existing = await StoreWorkUpdate.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Work update not found' });
    }

    if (req.user.role === 'Employee' && existing.employee !== req.user.employeeId) {
      return res.status(403).json({ success: false, message: 'Not authorized to edit this work update' });
    }

    const { workTitle, workDescription, completedTasks, pendingTasks, challenges, notes, timeSpent, relatedTask, taskTitle } = req.body;

    const updated = await StoreWorkUpdate.findByIdAndUpdate(req.params.id, {
      ...(workTitle && { workTitle: workTitle.trim() }),
      ...(workDescription && { workDescription: workDescription.trim() }),
      ...(completedTasks !== undefined && { completedTasks }),
      ...(pendingTasks !== undefined && { pendingTasks }),
      ...(challenges !== undefined && { challenges }),
      ...(notes !== undefined && { notes }),
      ...(timeSpent !== undefined && { timeSpent: Number(timeSpent) || 0 }),
      ...(relatedTask !== undefined && { relatedTask }),
      ...(taskTitle !== undefined && { taskTitle })
    });

    res.json({ success: true, message: 'Work update updated successfully', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.deleteWorkUpdate = async (req, res) => {
  try {
    const existing = await StoreWorkUpdate.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Work update not found' });
    }

    if (req.user.role === 'Employee' && existing.employee !== req.user.employeeId) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this work update' });
    }

    await StoreWorkUpdate.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Work update deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Schedules
exports.getSchedules = async (req, res) => {
  try {
    const { fromDate, toDate, dateFrom, dateTo, date } = req.query;
    let schedules = await StoreSchedule.find();

    const dateValidation = validateDateParams(fromDate || dateFrom, toDate || dateTo);
    if (!dateValidation.valid) {
      return res.status(400).json({ success: false, message: dateValidation.error });
    }
    const { from, to } = dateValidation;

    if (from || to) {
      schedules = schedules.filter(s => {
        const d = s.date || s.workDate || s.createdAt;
        return isDateInRange(d, from, to);
      });
    }

    if (date) {
      schedules = schedules.filter(s => s.date === date || s.workDate === date);
    }

    // Role security: Employees only access their own records
    if (req.user.role === 'Employee') {
      schedules = schedules.filter(s => s.employee === req.user.employeeId);
    } else if (req.query.employeeId) {
      schedules = schedules.filter(s => s.employee === req.query.employeeId);
    }
    res.json({ success: true, count: schedules.length, data: schedules });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createSchedule = async (req, res) => {
  try {
    const { title, description, date, startTime, endTime, priority = 'Medium', status = 'Planned', reminder = false } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Schedule title is required' });
    }
    if (!description || !description.trim()) {
      return res.status(400).json({ success: false, message: 'Description is required' });
    }
    if (!date || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: 'Date, Start Time, and End Time are required fields'
      });
    }

    let targetEmployeeId = req.body.employee;
    let employeeName = '';

    if (req.user.role === 'Employee') {
      // Security: For Employee requests, always lock to the authenticated Employee ID
      targetEmployeeId = req.user.employeeId;
      const emp = await StoreEmployee.findById(targetEmployeeId);
      if (!emp) {
        return res.status(400).json({ success: false, message: 'Authenticated employee profile not found' });
      }
      employeeName = `${emp.firstName} ${emp.lastName}`;
    } else {
      // Admin request: require or use provided employee ID
      if (!targetEmployeeId) {
        return res.status(400).json({ success: false, message: 'Please select an employee to assign this schedule' });
      }
      const emp = await StoreEmployee.findById(targetEmployeeId);
      if (!emp) {
        return res.status(404).json({ success: false, message: 'Selected employee not found' });
      }
      employeeName = `${emp.firstName} ${emp.lastName}`;
    }

    const schedule = await StoreSchedule.create({
      title,
      description: description || '',
      employee: targetEmployeeId,
      employeeName,
      department: req.body.department || 'General',
      assignedBy: req.user.username || req.user.email,
      date,
      startTime,
      endTime,
      priority,
      status,
      reminder: !!reminder
    });

    await StoreAuditLog.create({
      action: 'SCHEDULE_PUBLISHED',
      performedBy: req.user.username || req.user.email,
      role: req.user.role,
      module: 'Schedule Management',
      details: `Schedule "${title}" on ${date} (${startTime}-${endTime}) assigned to ${employeeName}`,
      ipAddress: req.ip || '127.0.0.1'
    });

    res.status(201).json({
      success: true,
      message: 'Schedule published successfully',
      data: schedule
    });
  } catch (err) {
    console.error('Schedule creation error:', err);
    res.status(500).json({ success: false, message: err.message || 'Failed to publish schedule' });
  }
};

exports.updateSchedule = async (req, res) => {
  try {
    const existing = await StoreSchedule.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Schedule not found' });
    }

    // Role check: Employee can only edit their own schedule
    if (req.user.role === 'Employee' && existing.employee !== req.user.employeeId) {
      return res.status(403).json({ success: false, message: 'Not authorized to edit this schedule' });
    }

    const { title, description, date, startTime, endTime, priority, status } = req.body;
    if (description !== undefined && !description.trim()) {
      return res.status(400).json({ success: false, message: 'Description is required' });
    }

    const updated = await StoreSchedule.findByIdAndUpdate(req.params.id, {
      ...(title && { title: title.trim() }),
      ...(description !== undefined && { description: description.trim() }),
      ...(date && { date }),
      ...(startTime && { startTime }),
      ...(endTime && { endTime }),
      ...(priority && { priority }),
      ...(status && { status })
    });

    res.json({ success: true, message: 'Schedule updated successfully', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.deleteSchedule = async (req, res) => {
  try {
    const existing = await StoreSchedule.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Schedule not found' });
    }

    if (req.user.role === 'Employee' && existing.employee !== req.user.employeeId) {
      return res.status(403).json({ success: false, message: 'Not authorized to delete this schedule' });
    }

    await StoreSchedule.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Schedule deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};
