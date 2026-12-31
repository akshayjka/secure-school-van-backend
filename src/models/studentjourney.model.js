
const mongoose = require('mongoose');

const studentJourneySchema = new mongoose.Schema(
  {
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
      required: true
    },
    // School-local business date in YYYY-MM-DD format.
    date: {
      type: String,
      required: true,
      index: true
    },
    cycleNumber: {
      type: Number,
      required: true,
      default: 1,
      min: 1
    },
    morning: {
      pickedUpAt: {
        type: Date,
        default: null
      },
      droppedAtSchoolAt: {
        type: Date,
        default: null
      }
    },
    evening: {
      pickedFromSchoolAt: {
        type: Date,
        default: null
      },
      droppedAtHomeAt: {
        type: Date,
        default: null
      }
    },
    processedEventIds: {
      type: [String],
      default: []
    },
    eventHistory: {
      type: [
        {
          eventId: { type: String, default: null },
          eventType: { type: String, required: true },
          status: { type: String, required: true },
          clientTimestamp: { type: Date, default: null },
          serverTimestamp: { type: Date, default: Date.now },
          latitude: { type: Number, default: null },
          longitude: { type: Number, default: null },
          accuracy: { type: Number, default: null },
          locationException: { type: Boolean, default: false },
          exceptionReason: { type: String, default: '' },
          undone: { type: Boolean, default: false },
          undoneAt: { type: Date, default: null },
          undoReason: { type: String, default: '' }
        }
      ],
      default: []
    }
  },
  {
    timestamps: true
  }
);

studentJourneySchema.index(
  {
    parentId: 1,
    date: 1,
    cycleNumber: 1
  },
  {
    unique: true,
    name: 'uniq_parent_date_cycle'
  }
);

module.exports = mongoose.model(
  'StudentJourney',
  studentJourneySchema
);
