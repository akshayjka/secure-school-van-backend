const mongoose = require('mongoose');

const issueReportSchema = new mongoose.Schema(
  {
    reportId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    parentId: {
      type: String,
      required: true,
      index: true
    },
    driverId: {
      type: String,
      default: null,
      index: true
    },
    studentName: {
      type: String,
      default: ''
    },
    rideId: {
      type: String,
      default: null,
      index: true
    },
    rideType: {
      type: String,
      enum: ['morning', 'evening', 'unknown'],
      default: 'unknown'
    },
    eventType: {
      type: String,
      enum: [
        'morning_pickup',
        'morning_drop',
        'evening_pickup',
        'evening_drop',
        'ride_update'
      ],
      default: 'ride_update'
    },
    eventTimestamp: {
      type: Date,
      default: null
    },
    issueType: {
      type: String,
      enum: [
        'incorrect_pickup',
        'incorrect_drop',
        'wrong_location',
        'other'
      ],
      required: true,
      index: true
    },
    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: ''
    },
    locationSnapshot: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      address: { type: String, default: '' }
    },
    status: {
      type: String,
      enum: ['open', 'investigating', 'resolved', 'dismissed'],
      default: 'open',
      index: true
    },
    adminNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: ''
    },
    reviewedBy: {
      type: String,
      default: null
    },
    reviewedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

issueReportSchema.index({ status: 1, createdAt: -1 });
issueReportSchema.index({ parentId: 1, createdAt: -1 });

module.exports = mongoose.model('IssueReport', issueReportSchema);