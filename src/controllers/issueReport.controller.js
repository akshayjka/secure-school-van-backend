const crypto = require('crypto');
const mongoose = require('mongoose');
const IssueReport = require('../models/issueReport.model');
const Parent = require('../models/parent.model');
const Ride = require('../models/ride.model');
const StudentJourney = require('../models/studentjourney.model');

const ALLOWED_ISSUE_TYPES = [
  'incorrect_pickup',
  'incorrect_drop',
  'wrong_location',
  'other'
];

const ALLOWED_EVENT_TYPES = [
  'morning_pickup',
  'morning_drop',
  'evening_pickup',
  'evening_drop',
  'ride_update'
];

const ALLOWED_STATUSES = [
  'open',
  'investigating',
  'resolved',
  'dismissed'
];

const findParent = async (parentId) => {
  if (!parentId) return null;
  let parent = null;
  if (mongoose.Types.ObjectId.isValid(parentId)) {
    parent = await Parent.findById(parentId).lean();
  }
  if (!parent) {
    parent = await Parent.findOne({ parentId }).lean();
  }
  return parent;
};

exports.createIssueReport = async (req, res) => {
  try {
    const {
      parentId,
      driverId,
      rideId,
      rideType,
      eventType,
      eventTimestamp,
      issueType,
      description,
      locationSnapshot
    } = req.body || {};

    if (!parentId || !issueType) {
      return res.status(400).json({
        success: false,
        message: 'parentId and issueType are required'
      });
    }

    if (!ALLOWED_ISSUE_TYPES.includes(issueType)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid issueType'
      });
    }

    const parent = await findParent(parentId);
    if (!parent) {
      return res.status(404).json({
        success: false,
        message: 'Parent not found'
      });
    }

    const resolvedRideType = ['morning', 'evening'].includes(rideType)
      ? rideType
      : 'unknown';

    const resolvedEventType = ALLOWED_EVENT_TYPES.includes(eventType)
      ? eventType
      : 'ride_update';

    const parsedTimestamp = eventTimestamp ? new Date(eventTimestamp) : null;
    const validEventTimestamp =
      parsedTimestamp && !Number.isNaN(parsedTimestamp.getTime())
        ? parsedTimestamp
        : null;

    const lat = Number(locationSnapshot?.latitude);
    const lng = Number(locationSnapshot?.longitude);

    const report = await IssueReport.create({
      reportId: `ISS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      parentId: parent.parentId,
      driverId: driverId || parent.driverId || null,
      studentName: parent.studentName || '',
      rideId: rideId || null,
      rideType: resolvedRideType,
      eventType: resolvedEventType,
      eventTimestamp: validEventTimestamp,
      issueType,
      description: String(description || '').trim(),
      locationSnapshot: {
        latitude: Number.isFinite(lat) ? lat : null,
        longitude: Number.isFinite(lng) ? lng : null,
        address: String(locationSnapshot?.address || '').trim()
      },
      status: 'open'
    });

    const io = req.app.get('io');
    if (io) {
      io.to('admins').emit('issueReportCreated', {
        report,
        timestamp: Date.now()
      });
      io.to(parent.parentId).emit('issueReportUpdated', {
        report,
        timestamp: Date.now()
      });
    }

    return res.status(201).json({
      success: true,
      message: 'Issue report submitted for admin investigation',
      data: report
    });
  } catch (error) {
    console.error('CREATE ISSUE REPORT ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to submit issue report'
    });
  }
};

exports.getParentIssueReports = async (req, res) => {
  try {
    const { parentId } = req.params;
    const parent = await findParent(parentId);
    const canonicalParentId = parent?.parentId || parentId;

    const reports = await IssueReport.find({ parentId: canonicalParentId })
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: reports.length,
      data: reports
    });
  } catch (error) {
    console.error('GET PARENT ISSUE REPORTS ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to fetch issue reports'
    });
  }
};

exports.getAdminIssueReports = async (req, res) => {
  try {
    const { status, issueType, driverId, parentId } = req.query || {};
    const filter = {};

    if (status && ALLOWED_STATUSES.includes(status)) {
      filter.status = status;
    }
    if (issueType && ALLOWED_ISSUE_TYPES.includes(issueType)) {
      filter.issueType = issueType;
    }
    if (driverId) {
      filter.driverId = String(driverId).trim();
    }
    if (parentId) {
      filter.parentId = String(parentId).trim();
    }

    const reports = await IssueReport.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    const [openCount, investigatingCount] = await Promise.all([
      IssueReport.countDocuments({ status: 'open' }),
      IssueReport.countDocuments({ status: 'investigating' })
    ]);

    return res.status(200).json({
      success: true,
      count: reports.length,
      openCount,
      investigatingCount,
      data: reports
    });
  } catch (error) {
    console.error('GET ADMIN ISSUE REPORTS ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to load issue reports'
    });
  }
};

exports.getIssueReportAuditDetail = async (req, res) => {
  try {
    const report = await IssueReport.findOne({
      $or: [
        { reportId: req.params.reportId },
        ...(mongoose.Types.ObjectId.isValid(req.params.reportId)
          ? [{ _id: req.params.reportId }]
          : [])
      ]
    }).lean();

    if (!report) {
      return res.status(404).json({
        success: false,
        message: 'Issue report not found'
      });
    }

    const [ride, parent, journeys] = await Promise.all([
      report.rideId
        ? Ride.findOne({ rideId: report.rideId })
            .select('-locations')
            .lean()
        : null,
      Parent.findOne({ parentId: report.parentId })
        .select(
          'parentId studentName schoolName pickupArea dropArea morningStatus eveningStatus morningPickedUpAt morningDroppedAtSchoolAt eveningPickedFromSchoolAt eveningDroppedAtHomeAt'
        )
        .lean(),
      StudentJourney.find({ parentId: report.parentId })
        .sort({ date: -1, cycleNumber: -1 })
        .limit(5)
        .lean()
    ]);

    return res.status(200).json({
      success: true,
      data: {
        report,
        originalRide: ride || null,
        parentSnapshot: parent || null,
        recentJourneys: journeys || []
      }
    });
  } catch (error) {
    console.error('GET ISSUE REPORT AUDIT ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to load audit details'
    });
  }
};

exports.updateIssueReportStatus = async (req, res) => {
  try {
    const { status, adminNotes, reviewedBy } = req.body || {};

    if (!ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status'
      });
    }

    const report = await IssueReport.findOneAndUpdate(
      {
        $or: [
          { reportId: req.params.reportId },
          ...(mongoose.Types.ObjectId.isValid(req.params.reportId)
            ? [{ _id: req.params.reportId }]
            : [])
        ]
      },
      {
        $set: {
          status,
          adminNotes:
            adminNotes !== undefined ? String(adminNotes).trim() : undefined,
          reviewedBy: reviewedBy || req.headers['x-admin-id'] || 'admin',
          reviewedAt: new Date()
        }
      },
      { new: true }
    ).lean();

    if (!report) {
      return res.status(404).json({
        success: false,
        message: 'Issue report not found'
      });
    }

    const io = req.app.get('io');
    if (io) {
      io.to('admins').emit('issueReportUpdated', {
        report,
        timestamp: Date.now()
      });
      io.to(report.parentId).emit('issueReportUpdated', {
        report,
        timestamp: Date.now()
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Issue report status updated',
      data: report
    });
  } catch (error) {
    console.error('UPDATE ISSUE REPORT ERROR:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Unable to update issue report'
    });
  }
};