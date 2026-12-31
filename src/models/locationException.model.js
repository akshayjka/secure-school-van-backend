const mongoose = require('mongoose');

const locationExceptionSchema = new mongoose.Schema(
  {
    exceptionId: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    clientEventId: {
      type: String,
      default: null,
      index: true
    },
    parentId: {
      type: String,
      required: true,
      index: true
    },
    driverId: {
      type: String,
      required: true,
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
      enum: ['morning', 'evening'],
      required: true
    },
    eventType: {
      type: String,
      enum: ['morning_drop', 'evening_drop'],
      required: true
    },
    expectedLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      label: { type: String, default: '' }
    },
    reportedLocation: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      accuracy: { type: Number, default: null }
    },
    distanceMeters: {
      type: Number,
      default: null
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: 'Outside registered drop radius'
    },
    eventLabel: {
      type: String,
      default: 'Drop reported — Location exception'
    },
    status: {
      type: String,
      enum: [
        'pending_review',
        'parent_confirmed',
        'issue_reported',
        'admin_reviewed'
      ],
      default: 'pending_review',
      index: true
    },
    parentDecision: {
      type: String,
      enum: ['pending', 'confirmed', 'issue_reported'],
      default: 'pending'
    },
    parentRespondedAt: {
      type: Date,
      default: null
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
    },
    clientTimestamp: {
      type: Date,
      default: null
    },
    serverTimestamp: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

locationExceptionSchema.index({ status: 1, createdAt: -1 });
locationExceptionSchema.index({ parentId: 1, createdAt: -1 });
locationExceptionSchema.index({ driverId: 1, createdAt: -1 });

module.exports = mongoose.model('LocationException', locationExceptionSchema);
