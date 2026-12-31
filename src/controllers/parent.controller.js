const parentService =
  require('../services/parent.service');

const Parent =
  require('../models/parent.model');

const Attendance =
  require('../models/attendance.model');

const mongoose =
  require('mongoose');

/**
 * =====================================================
 * SOCKET HELPER
 * =====================================================
 */
const emitDriverChannel = (
  io,
  driverId,
  event,
  payload = {}
) => {
  if (!io || !driverId) {
    return;
  }

  io.to(
    `driver_${driverId}`
  ).emit(
    event,
    payload
  );
};

/**
 * =====================================================
 * DATE HELPERS
 * =====================================================
 */
const normalizeAttendanceDate = (
  value
) => {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }

    return new Date(
      value.getFullYear(),
      value.getMonth(),
      value.getDate(),
      0,
      0,
      0,
      0
    );
  }

  if (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    const [year, month, day] = value
      .split('-')
      .map(Number);

    const date = new Date(
      year,
      month - 1,
      day,
      0,
      0,
      0,
      0
    );

    if (Number.isNaN(date.getTime())) {
      return null;
    }

    return date;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
    0,
    0,
    0,
    0
  );
};

const formatAttendanceDate = (
  date
) => {
  if (!date) {
    return '';
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const getActivePickupDropNote = (parent) => {
  const note = parent?.pickupDropNote;
  if (!note || !note.text || !String(note.text).trim()) {
    return null;
  }

  const now = new Date();
  if (note.expiresAt && new Date(note.expiresAt).getTime() < now.getTime()) {
    return null;
  }

  const todayKey = formatAttendanceDate(now);
  if (note.serviceDate && note.serviceDate < todayKey) {
    return null;
  }

  return {
    text: String(note.text).trim(),
    serviceDate: note.serviceDate || todayKey,
    expiresAt: note.expiresAt || null,
    updatedAt: note.updatedAt || null
  };
};

const buildEndOfDayDate = (dateStr) => {
  const normalized = normalizeAttendanceDate(dateStr || new Date());
  if (!normalized) {
    return null;
  }
  return new Date(
    normalized.getFullYear(),
    normalized.getMonth(),
    normalized.getDate(),
    23,
    59,
    59,
    999
  );
};

/**
 * =====================================================
 * FIND PARENT
 * =====================================================
 */
const findParentByIdentifier = async (
  parentId
) => {
  let parent = null;

  if (mongoose.Types.ObjectId.isValid(parentId)) {
    parent = await Parent.findById(parentId);
  }

  if (!parent) {
    parent = await Parent.findOne({ parentId });
  }

  return parent;
};

/**
 * =====================================================
 * ADD PARENT
 * =====================================================
 */
const addParent = async (req, res) => {
  try {
    const parent = await parentService.addParent(req.body);

    return res.status(201).json({
      success: true,
      message: 'Parent added successfully',
      data: parent
    });
  } catch (error) {
    console.error('ADD PARENT ERROR:', error);

    if (error.message === 'Parent already exists') {
      return res.status(409).json({
        success: false,
        message: error.message
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * GET ALL PARENTS
 * =====================================================
 */
const getAllParents = async (req, res) => {
  try {
    const parents = await parentService.getAllParents();

    return res.status(200).json({
      success: true,
      count: parents.length,
      data: parents
    });
  } catch (error) {
    console.error('GET ALL PARENTS ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * GET SINGLE PARENT
 * =====================================================
 */
const getParent = async (req, res) => {
  try {
    const parent = await parentService.getParent(req.params.id);

    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    return res.status(200).json({
      success: true,
      data: parent
    });
  } catch (error) {
    console.error('GET PARENT ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * UPDATE PARENT
 * =====================================================
 */
const updateParent = async (req, res) => {
  try {
    const parent = await parentService.updateParent(req.params.id, req.body);

    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Parent updated successfully',
      data: parent
    });
  } catch (error) {
    console.error('UPDATE PARENT ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * DELETE PARENT
 * =====================================================
 */
const deleteParent = async (req, res) => {
  try {
    const result = await parentService.deleteParent(req.params.id);

    return res.status(200).json({
      success: true,
      message: 'Parent deleted successfully',
      data: result
    });
  } catch (error) {
    console.error('DELETE PARENT ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * GET DASHBOARD
 * =====================================================
 */
const getDashboard = async (req, res) => {
  try {
    const { parentId } = req.params;

    if (!parentId) {
      return res.status(400).json({
        success: false,
        message: 'parentId is required'
      });
    }

    const data = await parentService.getDashboard(parentId);
    const parentDoc = await findParentByIdentifier(parentId);

    const activeNote = parentDoc ? getActivePickupDropNote(parentDoc) : null;

    return res.status(200).json({
      success: true,
      data: {
        ...data,
        mobileNumber: data?.mobileNumber || parentDoc?.mobileNumber || '',
        pickupDropNote: activeNote
      }
    });
  } catch (error) {
    console.error('GET PARENT DASHBOARD ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * PICKUP / DROP NOTES (SAVE / UPDATE / GET / CLEAR)
 * =====================================================
 */
const savePickupDropNote = async (req, res) => {
  try {
    const { parentId, text, serviceDate } = req.body || {};

    if (!parentId) {
      return res.status(400).json({
        success: false,
        message: 'parentId is required'
      });
    }

    const parent = await findParentByIdentifier(parentId);
    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    const trimmedText = String(text || '').trim();
    if (trimmedText.length > 500) {
      return res.status(400).json({
        success: false,
        message: 'Note must be 500 characters or fewer'
      });
    }

    // Empty text clears the active note
    if (!trimmedText) {
      parent.pickupDropNote = {
        text: '',
        serviceDate: null,
        expiresAt: null,
        updatedAt: new Date()
      };
      await parent.save();

      const io = req.app.get('io');
      const clearedPayload = {
        parentId: parent.parentId,
        driverId: parent.driverId,
        studentName: parent.studentName,
        pickupDropNote: null,
        timestamp: Date.now()
      };

      if (io) {
        io.to(parent.parentId).emit('pickupDropNoteUpdated', clearedPayload);
        emitDriverChannel(io, parent.driverId, 'pickupDropNoteUpdated', clearedPayload);
        emitDriverChannel(io, parent.driverId, 'dashboardUpdated', {
          type: 'pickup_drop_note_updated',
          parentId: parent.parentId,
          timestamp: Date.now()
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Pickup/drop note cleared',
        data: null
      });
    }

    const normalizedDate = normalizeAttendanceDate(serviceDate || new Date());
    if (!normalizedDate) {
      return res.status(400).json({
        success: false,
        message: 'Invalid serviceDate. Expected YYYY-MM-DD'
      });
    }

    const dateString = formatAttendanceDate(normalizedDate);
    const expiresAt = buildEndOfDayDate(dateString);
    const now = new Date();

    parent.pickupDropNote = {
      text: trimmedText,
      serviceDate: dateString,
      expiresAt,
      updatedAt: now
    };

    if (!Array.isArray(parent.noteHistory)) {
      parent.noteHistory = [];
    }
    parent.noteHistory.unshift({
      text: trimmedText,
      serviceDate: dateString,
      expiresAt,
      createdAt: now
    });
    if (parent.noteHistory.length > 20) {
      parent.noteHistory = parent.noteHistory.slice(0, 20);
    }

    await parent.save();

    const activeNote = getActivePickupDropNote(parent);
    const io = req.app.get('io');
    const socketPayload = {
      parentId: parent.parentId,
      driverId: parent.driverId,
      studentName: parent.studentName,
      pickupDropNote: activeNote,
      timestamp: Date.now()
    };

    if (io) {
      io.to(parent.parentId).emit('pickupDropNoteUpdated', socketPayload);
      emitDriverChannel(io, parent.driverId, 'pickupDropNoteUpdated', socketPayload);
      emitDriverChannel(io, parent.driverId, 'dashboardUpdated', {
        type: 'pickup_drop_note_updated',
        parentId: parent.parentId,
        timestamp: Date.now()
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Pickup/drop note saved successfully',
      data: activeNote
    });
  } catch (error) {
    console.error('SAVE PICKUP/DROP NOTE ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to save pickup/drop note'
    });
  }
};

const getPickupDropNote = async (req, res) => {
  try {
    const { parentId } = req.params;
    const parent = await findParentByIdentifier(parentId);

    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    return res.status(200).json({
      success: true,
      data: getActivePickupDropNote(parent)
    });
  } catch (error) {
    console.error('GET PICKUP/DROP NOTE ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to fetch pickup/drop note'
    });
  }
};

const deletePickupDropNote = async (req, res) => {
  try {
    const { parentId } = req.params;
    const parent = await findParentByIdentifier(parentId);

    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    parent.pickupDropNote = {
      text: '',
      serviceDate: null,
      expiresAt: null,
      updatedAt: new Date()
    };
    await parent.save();

    const io = req.app.get('io');
    const socketPayload = {
      parentId: parent.parentId,
      driverId: parent.driverId,
      studentName: parent.studentName,
      pickupDropNote: null,
      timestamp: Date.now()
    };

    if (io) {
      io.to(parent.parentId).emit('pickupDropNoteUpdated', socketPayload);
      emitDriverChannel(io, parent.driverId, 'pickupDropNoteUpdated', socketPayload);
      emitDriverChannel(io, parent.driverId, 'dashboardUpdated', {
        type: 'pickup_drop_note_updated',
        parentId: parent.parentId,
        timestamp: Date.now()
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Pickup/drop note cleared successfully',
      data: null
    });
  } catch (error) {
    console.error('DELETE PICKUP/DROP NOTE ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to clear pickup/drop note'
    });
  }
};

/**
 * =====================================================
 * TODAY ATTENDANCE
 * =====================================================
 */
const updateAttendance = async (req, res) => {
  try {
    const { parentId, attendance } = req.body;

    if (!parentId) {
      return res.status(400).json({
        success: false,
        message: 'parentId is required'
      });
    }

    const parent = await parentService.updateAttendance(
      parentId,
      Boolean(attendance)
    );

    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    const io = req.app.get('io');
    if (io) {
      io.to(parentId).emit('attendanceUpdated', {
        parentId,
        attendance: Boolean(attendance)
      });

      emitDriverChannel(io, parent.driverId, 'attendanceUpdated', {
        parentId,
        attendance: Boolean(attendance),
        driverId: parent.driverId
      });

      emitDriverChannel(io, parent.driverId, 'dashboardUpdated', {
        type: 'attendance_updated',
        parentId,
        timestamp: Date.now()
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Attendance updated',
      data: parent
    });
  } catch (error) {
    console.error('UPDATE ATTENDANCE ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * TOMORROW ATTENDANCE
 * =====================================================
 */
const updateTomorrowAttendance = async (req, res) => {
  try {
    const { parentId, status, date } = req.body;

    if (!parentId) {
      return res.status(400).json({
        success: false,
        message: 'parentId is required'
      });
    }

    if (!['present', 'absent'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'status must be present or absent'
      });
    }

    const result = await parentService.updateTomorrowAttendance(
      parentId,
      status,
      date || null
    );

    const persistedDate = result.date;
    const persistedStatus = result.status;
    const parent = result.parent;

    const io = req.app.get('io');
    const payload = {
      parentId: parent.parentId,
      driverId: parent.driverId,
      studentName: parent.studentName,
      status: persistedStatus,
      attendanceStatus: persistedStatus,
      date: persistedDate,
      dateString: formatAttendanceDate(persistedDate),
      timestamp: Date.now()
    };

    if (io) {
      io.to(parent.parentId).emit('tomorrowAttendanceUpdated', payload);

      io.to(`parent_attendance_${parent.parentId}`).emit('attendanceUpdated', {
        ...payload,
        year: persistedDate.getFullYear(),
        month: persistedDate.getMonth() + 1
      });

      emitDriverChannel(io, parent.driverId, 'tomorrowAttendanceUpdated', payload);

      io.to(parent.parentId).emit('dashboardUpdated', {
        type: 'tomorrow_attendance_updated',
        parentId: parent.parentId,
        tomorrowAttendanceStatus: persistedStatus,
        tomorrowAttendanceDate: formatAttendanceDate(persistedDate),
        timestamp: Date.now()
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Tomorrow attendance updated successfully',
      data: {
        parentId: parent.parentId,
        status: persistedStatus,
        date: persistedDate,
        dateString: formatAttendanceDate(persistedDate)
      }
    });
  } catch (error) {
    console.error('UPDATE TOMORROW ATTENDANCE ERROR:', error);

    const message = error?.message || 'Failed to update tomorrow attendance';
    if (
      message.includes('attendance date') ||
      message.includes('Attendance date') ||
      message.includes('must be tomorrow')
    ) {
      return res.status(400).json({
        success: false,
        message
      });
    }

    return res.status(500).json({
      success: false,
      message
    });
  }
};

/**
 * =====================================================
 * STUDENT STATUS
 * =====================================================
 */
const updateStudentStatus = async (req, res) => {
  try {
    const { parentId, rideType, status } = req.body;

    if (!parentId || !rideType || !status) {
      return res.status(400).json({
        success: false,
        message: 'parentId, rideType and status are required'
      });
    }

    if (!['morning', 'evening'].includes(rideType)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid rideType'
      });
    }

    const result = await parentService.updateStudentStatus(
      parentId,
      rideType,
      status
    );

    const parent = result.parent;
    const eventTime = result.eventTime;

    const journeyTimes = {
      morningPickedUpAt: parent.morningPickedUpAt || null,
      morningDroppedAtSchoolAt: parent.morningDroppedAtSchoolAt || null,
      eveningPickedFromSchoolAt: parent.eveningPickedFromSchoolAt || null,
      eveningDroppedAtHomeAt: parent.eveningDroppedAtHomeAt || null
    };

    const finalStatus =
      rideType === 'morning' ? parent.morningStatus : parent.eveningStatus;

    const io = req.app.get('io');
    const socketPayload = {
      parentId: parent.parentId,
      driverId: parent.driverId,
      studentName: parent.studentName,
      rideType,
      status,
      finalStatus,
      eventTime,
      timestamp: eventTime,
      journeyTimes
    };

    if (io) {
      io.to(parent.parentId).emit('studentStatusUpdated', socketPayload);
      emitDriverChannel(io, parent.driverId, 'studentStatusUpdated', socketPayload);
      emitDriverChannel(io, parent.driverId, 'dashboardUpdated', {
        type: 'student_status_updated',
        parentId: parent.parentId,
        rideType,
        status: finalStatus,
        timestamp: eventTime
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Student status updated successfully',
      data: {
        parent,
        status,
        finalStatus,
        eventTime,
        journeyTimes
      }
    });
  } catch (error) {
    console.error('UPDATE STUDENT STATUS ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update student status'
    });
  }
};

/**
 * =====================================================
 * FCM TOKEN
 * =====================================================
 */
const updateFcmToken = async (req, res) => {
  try {
    const { parentId, fcmToken } = req.body;

    if (!parentId || !fcmToken) {
      return res.status(400).json({
        success: false,
        message: 'parentId and fcmToken are required'
      });
    }

    const parent = await Parent.findOneAndUpdate(
      { parentId },
      { fcmToken },
      { new: true }
    );

    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'FCM token updated successfully'
    });
  } catch (error) {
    console.error('UPDATE FCM TOKEN ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message
    });
  }
};

/**
 * =====================================================
 * SAVE MONTHLY ATTENDANCE
 * =====================================================
 */
const saveMonthlyAttendance = async (req, res) => {
  try {
    const { parentId, date, status, records = [] } = req.body;

    if (!parentId) {
      return res.status(400).json({
        success: false,
        message: 'parentId is required'
      });
    }

    let attendanceRecords = Array.isArray(records) ? [...records] : [];
    if (date && status) {
      attendanceRecords.push({ date, status });
    }

    if (attendanceRecords.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one attendance record is required'
      });
    }

    const parent = await findParentByIdentifier(parentId);
    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    const normalizedRecords = attendanceRecords.map((record) => {
      const recordDate = normalizeAttendanceDate(record.date);
      if (!recordDate) {
        throw new Error(`Invalid attendance date: ${record.date}`);
      }
      if (!['present', 'absent'].includes(record.status)) {
        throw new Error(`Invalid attendance status for ${record.date}`);
      }
      return {
        parentId: parent.parentId,
        date: recordDate,
        status: record.status
      };
    });

    const uniqueRecords = new Map();
    normalizedRecords.forEach((record) => {
      uniqueRecords.set(formatAttendanceDate(record.date), record);
    });

    const finalRecords = Array.from(uniqueRecords.values());
    const bulkOperations = finalRecords.map((record) => ({
      updateOne: {
        filter: { parentId: record.parentId, date: record.date },
        update: {
          $set: {
            status: record.status,
            date: record.date,
            parentId: record.parentId
          }
        },
        upsert: true
      }
    }));

    await Attendance.bulkWrite(bulkOperations, { ordered: true });

    const today = normalizeAttendanceDate(new Date());
    const todayRecord = finalRecords.find(
      (record) => record.date.getTime() === today.getTime()
    );

    if (todayRecord) {
      parent.attendance = todayRecord.status === 'present';
      await parent.save();
    }

    const io = req.app.get('io');
    if (io) {
      for (const record of finalRecords) {
        const attendanceData = {
          parentId: parent.parentId,
          driverId: parent.driverId,
          studentName: parent.studentName,
          date: record.date,
          dateString: formatAttendanceDate(record.date),
          status: record.status,
          year: record.date.getFullYear(),
          month: record.date.getMonth() + 1,
          timestamp: Date.now()
        };

        io.to(parent.parentId).emit('attendanceUpdated', attendanceData);
        io.to(`parent_attendance_${parent.parentId}`).emit(
          'attendanceUpdated',
          attendanceData
        );
        emitDriverChannel(
          io,
          parent.driverId,
          'attendanceUpdated',
          attendanceData
        );
      }

      emitDriverChannel(io, parent.driverId, 'dashboardUpdated', {
        type: 'attendance_updated',
        parentId: parent.parentId,
        timestamp: Date.now()
      });
    }

    const savedRecords = await Attendance.find({
      parentId: parent.parentId,
      date: { $in: finalRecords.map((record) => record.date) }
    }).sort({ date: 1 });

    return res.status(200).json({
      success: true,
      message: 'Attendance saved successfully',
      data: {
        parentId: parent.parentId,
        records: savedRecords
      }
    });
  } catch (error) {
    console.error('SAVE MONTHLY ATTENDANCE ERROR:', error);

    if (error.message && error.message.startsWith('Invalid attendance')) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'Duplicate attendance record detected'
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to save attendance'
    });
  }
};

/**
 * =====================================================
 * GET MONTHLY ATTENDANCE
 * =====================================================
 */
const getMonthlyAttendance = async (req, res) => {
  try {
    const { parentId } = req.params;
    const { year, month } = req.query;

    if (!parentId) {
      return res.status(400).json({
        success: false,
        message: 'parentId is required'
      });
    }

    if (!year || !month) {
      return res.status(400).json({
        success: false,
        message: 'year and month are required'
      });
    }

    const numericYear = Number(year);
    const numericMonth = Number(month);

    if (
      !Number.isInteger(numericYear) ||
      !Number.isInteger(numericMonth) ||
      numericMonth < 1 ||
      numericMonth > 12
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid year or month'
      });
    }

    const parent = await findParentByIdentifier(parentId);
    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found',
        receivedParentId: parentId
      });
    }

    const startDate = new Date(numericYear, numericMonth - 1, 1, 0, 0, 0, 0);
    const endDate = new Date(numericYear, numericMonth, 1, 0, 0, 0, 0);

    const rawRecords = await Attendance.find({
      parentId: parent.parentId,
      date: { $gte: startDate, $lt: endDate }
    })
      .sort({ updatedAt: -1, createdAt: -1, _id: -1 })
      .lean();

    const recordsByCalendarDate = new Map();
    for (const record of rawRecords) {
      const normalizedDate = normalizeAttendanceDate(record.date);
      if (!normalizedDate) continue;

      const calendarDate = formatAttendanceDate(normalizedDate);
      if (!recordsByCalendarDate.has(calendarDate)) {
        recordsByCalendarDate.set(calendarDate, record);
      }
    }

    const records = Array.from(recordsByCalendarDate.values()).sort((a, b) => {
      const aDate = normalizeAttendanceDate(a.date);
      const bDate = normalizeAttendanceDate(b.date);
      return aDate.getTime() - bDate.getTime();
    });

    return res.status(200).json({
      success: true,
      data: {
        parentId: parent.parentId,
        year: numericYear,
        month: numericMonth,
        records
      }
    });
  } catch (error) {
    console.error('GET MONTHLY ATTENDANCE ERROR:', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to get monthly attendance'
    });
  }
};

module.exports = {
  addParent,
  getAllParents,
  getParent,
  updateParent,
  deleteParent,
  getDashboard,
  savePickupDropNote,
  getPickupDropNote,
  deletePickupDropNote,
  updateAttendance,
  updateTomorrowAttendance,
  updateStudentStatus,
  updateFcmToken,
  saveMonthlyAttendance,
  getMonthlyAttendance
};