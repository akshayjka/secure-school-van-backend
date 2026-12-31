const Ride = require('../models/ride.model');

const Parent = require('../models/parent.model');

const StudentJourney = require('../models/studentjourney.model');
const LocationException = require('../models/locationException.model');
const IssueReport = require('../models/issueReport.model');
const crypto = require('crypto');

const parseEventTimestamp = (raw) => {
  if (!raw) return new Date();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
};

const createExceptionId = () =>
  `LEX-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

const findExistingByClientEvent = async (parentId, clientEventId, cycleNumber = 1) => {
  if (!clientEventId) return null;
  const dateStr = getBusinessDate(new Date());
  return StudentJourney.findOne({
    parentId,
    date: dateStr,
    cycleNumber,
    processedEventIds: clientEventId
  });
};

const appendJourneyAudit = async ({
  parent,
  ride,
  eventType,
  status,
  clientEventId,
  eventTimestamp,
  serverTimestamp,
  latitude,
  longitude,
  gpsAccuracy,
  locationException = false,
  exceptionReason = '',
  journeyUpdater
}) => {
  const journey = await getOrCreateStudentJourney(
    parent,
    eventTimestamp,
    ride.cycleNumber || 1
  );

  if (typeof journeyUpdater === 'function') {
    journeyUpdater(journey);
  }

  if (clientEventId && !journey.processedEventIds.includes(clientEventId)) {
    journey.processedEventIds.push(clientEventId);
  }

  journey.eventHistory.push({
    eventId: clientEventId || `EVT-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    eventType,
    status,
    clientTimestamp: eventTimestamp,
    serverTimestamp,
    latitude: Number.isFinite(Number(latitude)) ? Number(latitude) : null,
    longitude: Number.isFinite(Number(longitude)) ? Number(longitude) : null,
    accuracy: Number.isFinite(Number(gpsAccuracy)) ? Number(gpsAccuracy) : null,
    locationException: Boolean(locationException),
    exceptionReason: String(exceptionReason || '').trim()
  });

  await journey.save();
  return journey;
};


/**

 * =========================================================

 * DATE HELPERS

 * =========================================================

 * The application currently uses the Node server's local

 * timezone. For production, set the server timezone explicitly

 * to the school's business timezone (for example Asia/Kolkata).

 */

const getTodayRange = () => {

  const start = new Date();

  start.setHours(0, 0, 0, 0);



  const end = new Date(start);

  end.setDate(end.getDate() + 1);



  return { start, end };

};



const getBusinessDate = (date = new Date()) => {

  const d = new Date(date);

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

};



const getJourneyDate = (date = new Date()) => {

  const d = new Date(date);

  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

};



const validateRideType = rideType => {

  if (!['morning', 'evening'].includes(rideType)) {

    throw new Error('Invalid rideType');

  }

};




const getTodayRide = async (
  driverId,
  rideType,
  status,
  cycleNumber
) => {
  const { start, end } = getTodayRange();

  const query = {
    driverId,
    rideType,
    startTime: { $gte: start, $lt: end }
  };

  if (status) {
    query.status = status;
  }

  if (cycleNumber != null) {
    query.cycleNumber = cycleNumber;
  }

  return Ride.findOne(query).sort({ startTime: -1 });
};



const getLatestTodayRide = async driverId => {
  const { start, end } = getTodayRange();

  return Ride.findOne({
    driverId,
    startTime: { $gte: start, $lt: end }
  }).sort({ startTime: -1 });
};




const getTodayPresentStudents = async driverId => {

  return Parent.find({

    driverId,

    attendance: true

  });

};



const ensureActiveRide = async (driverId, rideType) => {

  if (!driverId) throw new Error('driverId is required');

  validateRideType(rideType);



  const ride = await getTodayRide(driverId, rideType, 'started');



  if (!ride) {

    throw new Error(`${rideType === 'morning' ? 'Morning' : 'Return'} ride must be started before this action`);

  }



  return ride;

};


const getOrCreateStudentJourney = async (
  parent,
  date,
  cycleNumber
) => {
  const journeyDate = getJourneyDate(date);
  const normalizedCycle = Number(cycleNumber || 1);

  return StudentJourney.findOneAndUpdate(
    {
      parentId: parent.parentId,
      date: journeyDate,
      cycleNumber: normalizedCycle
    },
    {
      $setOnInsert: {
        parentId: parent.parentId,
        driverId: parent.driverId,
        studentName: parent.studentName,
        date: journeyDate,
        cycleNumber: normalizedCycle
      }
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true
    }
  );
};


const assertMorningCompletedBeforeReturn = async (
  driverId,
  cycleNumber
) => {
  const morningRide = await getTodayRide(
    driverId,
    'morning',
    undefined,
    cycleNumber
  );

  if (!morningRide || morningRide.status !== 'ended') {
    throw new Error(
      'Morning ride must be completed before starting the return ride'
    );
  }

  const students = await getTodayPresentStudents(driverId);

  if (students.length === 0) {
    throw new Error(
      'No present students are available for the return ride'
    );
  }

  const incomplete = students.filter(
    student => student.morningStatus !== 'dropped_at_school'
  );

  if (incomplete.length > 0) {
    throw new Error(
      `Complete school drop-off for all present students before starting the return ride. ${incomplete.length} student(s) remaining.`
    );
  }

  return { morningRide, students };
};




const assertAllMorningStudentsDropped = async driverId => {

  const students = await getTodayPresentStudents(driverId);



  if (students.length === 0) {

    throw new Error('No present students are available for the morning ride');

  }



  const incomplete = students.filter(

    student => student.morningStatus !== 'dropped_at_school'

  );



  if (incomplete.length > 0) {

    throw new Error(

      `Cannot end morning ride. ${incomplete.length} present student(s) are not dropped at school.`

    );

  }

};



const assertAllReturnStudentsDropped = async driverId => {

  const students = await getTodayPresentStudents(driverId);



  if (students.length === 0) {

    throw new Error('No present students are available for the return ride');

  }



  const incomplete = students.filter(

    student => student.eveningStatus !== 'dropped_at_home'

  );



  if (incomplete.length > 0) {

    throw new Error(

      `Cannot end return ride. ${incomplete.length} present student(s) are not dropped at home.`

    );

  }

};



/**

 * =========================================================

 * START RIDE

 * =========================================================

 */


// const crypto = require('crypto');


exports.startRide = async (driverId, rideType) => {
  if (!driverId) {
    throw new Error('driverId is required');
  }

  validateRideType(rideType);

  const normalizedDriverId = String(driverId).trim();
  const { start, end } = getTodayRange();

  // 1. Never allow overlapping active rides.
  const activeRide = await Ride.findOne({
    driverId: normalizedDriverId,
    status: 'started',
    startTime: { $gte: start, $lt: end }
  }).sort({ startTime: -1 });

  if (activeRide) {
    if (activeRide.rideType === rideType) {
      return {
        ride: activeRide,
        alreadyStarted: true
      };
    }

    throw new Error(
      `Cannot start ${rideType} ride while ${activeRide.rideType} ride is active`
    );
  }

  // 2. Validate ride order and determine the cycle.
  const latestRide = await getLatestTodayRide(normalizedDriverId);
  let cycleNumber = 1;

  if (!latestRide) {
    if (rideType !== 'morning') {
      throw new Error('Start the morning ride before the return ride');
    }
  } else {
    const previousCycle = latestRide.cycleNumber || 1;

    if (latestRide.rideType === 'morning') {
      if (latestRide.status !== 'ended') {
        throw new Error('Complete the morning ride first');
      }

      if (rideType !== 'evening') {
        throw new Error(
          'Complete the return ride before starting another cycle'
        );
      }

      cycleNumber = previousCycle;

      await assertMorningCompletedBeforeReturn(
        normalizedDriverId,
        cycleNumber
      );
    } else {
      if (latestRide.status !== 'ended') {
        throw new Error('Complete the return ride first');
      }

      if (rideType !== 'morning') {
        throw new Error(
          'Start the next cycle with the morning ride'
        );
      }

      // Validate the previous return cycle before resetting.
      await assertAllReturnStudentsDropped(normalizedDriverId);

      cycleNumber = previousCycle + 1;
    }
  }

  // 3. Ensure present students exist before modifying their statuses.
  const students = await getTodayPresentStudents(normalizedDriverId);

  if (students.length === 0) {
    throw new Error('No present students available for this ride');
  }

  const now = new Date();
  const rideDate = getBusinessDate(now);

  // 4. Reset the live operational statuses for the new ride.
  // Historical Ride and StudentJourney records are not deleted.
  if (rideType === 'morning') {
    await Parent.updateMany(
      {
        driverId: normalizedDriverId,
        attendance: true
      },
      {
        $set: {
          morningStatus: 'waiting',
          morningPickedUpAt: null,
          morningDroppedAtSchoolAt: null,
          eveningStatus: 'waiting_school_finish',
          eveningPickedFromSchoolAt: null,
          eveningDroppedAtHomeAt: null
        }
      }
    );
  } else {
    await Parent.updateMany(
      {
        driverId: normalizedDriverId,
        attendance: true
      },
      {
        $set: {
          eveningStatus: 'waiting_school_finish',
          eveningPickedFromSchoolAt: null,
          eveningDroppedAtHomeAt: null
        }
      }
    );
  }

  // 5. Create exactly one ride.
  let ride;

  try {
    ride = await Ride.create({
      rideId: `RIDE-${crypto.randomUUID()}`,
      driverId: normalizedDriverId,
      rideType,
      rideDate,
      cycleNumber,
      status: 'started',
      startTime: now,
      locations: []
    });
  } catch (error) {
    // Do not silently ignore other database errors.
    if (error?.code === 11000) {
      const concurrentRide = await Ride.findOne({
        driverId: normalizedDriverId,
        status: 'started',
        startTime: { $gte: start, $lt: end }
      }).sort({ startTime: -1 });

      if (concurrentRide) {
        return {
          ride: concurrentRide,
          alreadyStarted: true
        };
      }
    }

    throw error;
  }

  return {
    ride,
    alreadyStarted: false
  };
};



/**

 * =========================================================

 * END RIDE

 * =========================================================

 */

exports.endRide = async (driverId, rideType) => {

  const ride = await ensureActiveRide(driverId, rideType);



  if (rideType === 'morning') {

    await assertAllMorningStudentsDropped(driverId);

  } else {

    await assertAllReturnStudentsDropped(driverId);

  }



  ride.status = 'ended';

  ride.endTime = new Date();

  await ride.save();



  return ride;

};



/**

 * =========================================================

 * LOCATION

 * =========================================================

 */

exports.updateLocation = async (

  driverId,

  rideType,

  latitude,

  longitude

) => {

  const ride = await ensureActiveRide(driverId, rideType);



  const lat = Number(latitude);

  const lng = Number(longitude);



  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {

    throw new Error('Valid latitude and longitude are required');

  }



  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {

    throw new Error('Invalid GPS coordinates');

  }



  ride.currentLatitude = lat;

  ride.currentLongitude = lng;



  if (!Array.isArray(ride.locations)) ride.locations = [];



  ride.locations.push({

    latitude: lat,

    longitude: lng,

    timestamp: new Date()

  });



  if (ride.locations.length > 5000) {

    ride.locations = ride.locations.slice(-5000);

  }



  await ride.save();

  return ride;

};



/**

 * =========================================================

 * RIDE STATUS

 * =========================================================

 */

exports.getRideStatus = async (driverId, rideType, parentId = null) => {
  if (!driverId) throw new Error('driverId is required');
  if (rideType) validateRideType(rideType);

  const query = { driverId, status: 'started' };
  if (rideType) query.rideType = rideType;

  const activeRide = rideType
    ? await getTodayRide(driverId, rideType, 'started')
    : await Ride.findOne(query).sort({ startTime: -1 });

  const parent = parentId
    ? await Parent.findOne({ parentId, driverId })
    : null;

  const actualRideType = activeRide?.rideType || rideType || null;

  const studentStatus = parent
    ? actualRideType === 'morning'
      ? parent.morningStatus
      : actualRideType === 'evening'
        ? parent.eveningStatus
        : null
    : null;

  let etaStage = 'waiting';
  let etaDestination = null;

  if (actualRideType === 'morning') {
    if (studentStatus === 'waiting') {
      etaStage = activeRide ? 'to_pickup' : 'waiting';
      etaDestination = 'home';
    } else if (studentStatus === 'picked_up') {
      etaStage = 'home_to_school';
      etaDestination = 'school';
    } else if (studentStatus === 'dropped_at_school') {
      etaStage = 'completed';
    }
  } else if (actualRideType === 'evening') {
    if (studentStatus === 'waiting_school_finish') {
      etaStage = activeRide ? 'to_pickup' : 'waiting';
      etaDestination = 'school';
    } else if (studentStatus === 'picked_from_school') {
      etaStage = 'school_to_home';
      etaDestination = 'home';
    } else if (studentStatus === 'dropped_at_home') {
      etaStage = 'completed';
    }
  }

  const trackingAvailable = Boolean(
    activeRide &&
    parent &&
    parent.attendance === true &&
    etaStage !== 'completed'
  );

  return {
    rideStarted: Boolean(activeRide),
    status: activeRide?.status || 'ended',
    rideId: activeRide?.rideId || null,
    rideType: actualRideType,
    startTime: activeRide?.startTime || null,
    endTime: activeRide?.endTime || null,
    currentLatitude: activeRide?.currentLatitude ?? null,
    currentLongitude: activeRide?.currentLongitude ?? null,
    updatedAt: activeRide?.updatedAt || null,
    studentStatus,
    trackingAvailable,
    etaStage,
    etaDestination,
    route: {
      homeLocation: parent?.pickupLocation?.latitude != null && parent?.pickupLocation?.longitude != null
        ? { latitude: Number(parent.pickupLocation.latitude), longitude: Number(parent.pickupLocation.longitude) }
        : null,
      schoolLocation: parent?.schoolLocation?.latitude != null && parent?.schoolLocation?.longitude != null
        ? { latitude: Number(parent.schoolLocation.latitude), longitude: Number(parent.schoolLocation.longitude) }
        : null,
      schoolName: parent?.schoolName || parent?.school?.name || '',
      schoolAddress: parent?.schoolAddress || parent?.school?.address || '',
      homeAddress: parent?.pickupAddress || ''
    },
    journeyTimes: {
      morningPickedUpAt: parent?.morningPickedUpAt || null,
      morningDroppedAtSchoolAt: parent?.morningDroppedAtSchoolAt || null,
      eveningPickedFromSchoolAt: parent?.eveningPickedFromSchoolAt || null,
      eveningDroppedAtHomeAt: parent?.eveningDroppedAtHomeAt || null
    }
  };
};

/**

 * =========================================================

 * MORNING PICKUP

 * =========================================================

 */

exports.pickStudentMorning = async (driverId, parentId, options = {}) => {
  const ride = await ensureActiveRide(driverId, 'morning');
  const serverNow = new Date();
  const eventTime = parseEventTimestamp(options.eventTimestamp);
  const clientEventId = options.clientEventId ? String(options.clientEventId).trim() : null;

  if (clientEventId) {
    const dup = await findExistingByClientEvent(parentId, clientEventId, ride.cycleNumber || 1);
    if (dup) {
      const existingParent = await Parent.findOne({ parentId, driverId });
      return {
        parent: existingParent,
        timestamp: existingParent?.morningPickedUpAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
  }

  const parent = await Parent.findOneAndUpdate(
    {
      parentId,
      driverId,
      attendance: true,
      morningStatus: 'waiting'
    },
    {
      $set: {
        morningStatus: 'picked_up',
        morningPickedUpAt: eventTime
      }
    },
    {
      new: true,
      runValidators: true
    }
  );

  if (!parent) {
    const already = await Parent.findOne({ parentId, driverId, morningStatus: 'picked_up' });
    if (already) {
      return {
        parent: already,
        timestamp: already.morningPickedUpAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
    throw new Error('Student is not waiting for morning pickup');
  }

  await appendJourneyAudit({
    parent,
    ride,
    eventType: 'morning_pickup',
    status: 'picked_up',
    clientEventId,
    eventTimestamp: eventTime,
    serverTimestamp: serverNow,
    latitude: options.latitude,
    longitude: options.longitude,
    gpsAccuracy: options.gpsAccuracy,
    journeyUpdater: (j) => {
      j.morning.pickedUpAt = eventTime;
    }
  });

  return { parent, timestamp: eventTime, serverTimestamp: serverNow, rideId: ride.rideId };
};

/**
 * =========================================================
 * MORNING SCHOOL DROP
 * =========================================================
 */
exports.dropStudentSchool = async (driverId, parentId, options = {}) => {
  const ride = await ensureActiveRide(driverId, 'morning');
  const serverNow = new Date();
  const eventTime = parseEventTimestamp(options.eventTimestamp);
  const clientEventId = options.clientEventId ? String(options.clientEventId).trim() : null;

  if (clientEventId) {
    const dup = await findExistingByClientEvent(parentId, clientEventId, ride.cycleNumber || 1);
    if (dup) {
      const existingParent = await Parent.findOne({ parentId, driverId });
      return {
        parent: existingParent,
        timestamp: existingParent?.morningDroppedAtSchoolAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
  }

  const parent = await Parent.findOneAndUpdate(
    {
      parentId,
      driverId,
      attendance: true,
      morningStatus: 'picked_up'
    },
    {
      $set: {
        morningStatus: 'dropped_at_school',
        morningDroppedAtSchoolAt: eventTime
      }
    },
    {
      new: true,
      runValidators: true
    }
  );

  if (!parent) {
    const already = await Parent.findOne({ parentId, driverId, morningStatus: 'dropped_at_school' });
    if (already) {
      return {
        parent: already,
        timestamp: already.morningDroppedAtSchoolAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
    throw new Error('Student must be picked up before school drop');
  }

  const isException = Boolean(options.locationException);
  const reason = String(options.exceptionReason || '').trim() || 'Outside registered drop radius';

  await appendJourneyAudit({
    parent,
    ride,
    eventType: 'morning_drop',
    status: isException ? 'Drop reported — Location exception' : 'dropped_at_school',
    clientEventId,
    eventTimestamp: eventTime,
    serverTimestamp: serverNow,
    latitude: options.latitude,
    longitude: options.longitude,
    gpsAccuracy: options.gpsAccuracy,
    locationException: isException,
    exceptionReason: isException ? reason : '',
    journeyUpdater: (j) => {
      j.morning.droppedAtSchoolAt = eventTime;
    }
  });

  let locationExceptionRecord = null;
  if (isException) {
    locationExceptionRecord = await LocationException.create({
      exceptionId: createExceptionId(),
      clientEventId,
      parentId,
      driverId,
      studentName: parent.studentName || '',
      rideId: ride.rideId,
      rideType: 'morning',
      eventType: 'morning_drop',
      expectedLocation: {
        latitude: parent.schoolLocation?.latitude ?? null,
        longitude: parent.schoolLocation?.longitude ?? null,
        label: parent.schoolName || parent.dropArea || 'School'
      },
      reportedLocation: {
        latitude: Number.isFinite(Number(options.latitude)) ? Number(options.latitude) : null,
        longitude: Number.isFinite(Number(options.longitude)) ? Number(options.longitude) : null,
        accuracy: Number.isFinite(Number(options.gpsAccuracy)) ? Number(options.gpsAccuracy) : null
      },
      distanceMeters: Number.isFinite(Number(options.distanceMeters)) ? Number(options.distanceMeters) : null,
      reason,
      eventLabel: 'Drop reported — Location exception',
      status: 'pending_review',
      clientTimestamp: eventTime,
      serverTimestamp: serverNow
    });
  }

  return {
    parent,
    timestamp: eventTime,
    serverTimestamp: serverNow,
    rideId: ride.rideId,
    locationException: locationExceptionRecord
  };
};

/**
 * =========================================================
 * EVENING PICKUP FROM SCHOOL
 * =========================================================
 */
exports.pickStudentFromSchool = async (driverId, parentId, options = {}) => {
  const ride = await ensureActiveRide(driverId, 'evening');
  const serverNow = new Date();
  const eventTime = parseEventTimestamp(options.eventTimestamp);
  const clientEventId = options.clientEventId ? String(options.clientEventId).trim() : null;

  if (clientEventId) {
    const dup = await findExistingByClientEvent(parentId, clientEventId, ride.cycleNumber || 1);
    if (dup) {
      const existingParent = await Parent.findOne({ parentId, driverId });
      return {
        parent: existingParent,
        timestamp: existingParent?.eveningPickedFromSchoolAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
  }

  const parent = await Parent.findOneAndUpdate(
    {
      parentId,
      driverId,
      attendance: true,
      eveningStatus: 'waiting_school_finish'
    },
    {
      $set: {
        eveningStatus: 'picked_from_school',
        eveningPickedFromSchoolAt: eventTime,
        eveningDroppedAtHomeAt: null
      }
    },
    {
      new: true,
      runValidators: true
    }
  );

  if (!parent) {
    const already = await Parent.findOne({ parentId, driverId, eveningStatus: 'picked_from_school' });
    if (already) {
      return {
        parent: already,
        timestamp: already.eveningPickedFromSchoolAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
    throw new Error('Student is not waiting for school pickup');
  }

  await appendJourneyAudit({
    parent,
    ride,
    eventType: 'evening_pickup',
    status: 'picked_from_school',
    clientEventId,
    eventTimestamp: eventTime,
    serverTimestamp: serverNow,
    latitude: options.latitude,
    longitude: options.longitude,
    gpsAccuracy: options.gpsAccuracy,
    journeyUpdater: (j) => {
      j.evening.pickedFromSchoolAt = eventTime;
      j.evening.droppedAtHomeAt = null;
    }
  });

  return { parent, timestamp: eventTime, serverTimestamp: serverNow, rideId: ride.rideId };
};

/**
 * =========================================================
 * EVENING DROP AT HOME
 * =========================================================
 */
exports.dropStudentHome = async (driverId, parentId, options = {}) => {
  const ride = await ensureActiveRide(driverId, 'evening');
  const serverNow = new Date();
  const eventTime = parseEventTimestamp(options.eventTimestamp);
  const clientEventId = options.clientEventId ? String(options.clientEventId).trim() : null;

  if (clientEventId) {
    const dup = await findExistingByClientEvent(parentId, clientEventId, ride.cycleNumber || 1);
    if (dup) {
      const existingParent = await Parent.findOne({ parentId, driverId });
      return {
        parent: existingParent,
        timestamp: existingParent?.eveningDroppedAtHomeAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
  }

  const parent = await Parent.findOneAndUpdate(
    {
      parentId,
      driverId,
      attendance: true,
      eveningStatus: 'picked_from_school'
    },
    {
      $set: {
        eveningStatus: 'dropped_at_home',
        eveningDroppedAtHomeAt: eventTime
      }
    },
    {
      new: true,
      runValidators: true
    }
  );

  if (!parent) {
    const already = await Parent.findOne({ parentId, driverId, eveningStatus: 'dropped_at_home' });
    if (already) {
      return {
        parent: already,
        timestamp: already.eveningDroppedAtHomeAt || eventTime,
        rideId: ride.rideId,
        deduplicated: true
      };
    }
    throw new Error('Student is not currently on the return van');
  }

  const isException = Boolean(options.locationException);
  const reason = String(options.exceptionReason || '').trim() || 'Outside registered drop radius';

  await appendJourneyAudit({
    parent,
    ride,
    eventType: 'evening_drop',
    status: isException ? 'Drop reported — Location exception' : 'dropped_at_home',
    clientEventId,
    eventTimestamp: eventTime,
    serverTimestamp: serverNow,
    latitude: options.latitude,
    longitude: options.longitude,
    gpsAccuracy: options.gpsAccuracy,
    locationException: isException,
    exceptionReason: isException ? reason : '',
    journeyUpdater: (j) => {
      j.evening.droppedAtHomeAt = eventTime;
    }
  });

  let locationExceptionRecord = null;
  if (isException) {
    locationExceptionRecord = await LocationException.create({
      exceptionId: createExceptionId(),
      clientEventId,
      parentId,
      driverId,
      studentName: parent.studentName || '',
      rideId: ride.rideId,
      rideType: 'evening',
      eventType: 'evening_drop',
      expectedLocation: {
        latitude: parent.pickupLocation?.latitude ?? null,
        longitude: parent.pickupLocation?.longitude ?? null,
        label: parent.pickupArea || parent.pickupAddress || 'Home'
      },
      reportedLocation: {
        latitude: Number.isFinite(Number(options.latitude)) ? Number(options.latitude) : null,
        longitude: Number.isFinite(Number(options.longitude)) ? Number(options.longitude) : null,
        accuracy: Number.isFinite(Number(options.gpsAccuracy)) ? Number(options.gpsAccuracy) : null
      },
      distanceMeters: Number.isFinite(Number(options.distanceMeters)) ? Number(options.distanceMeters) : null,
      reason,
      eventLabel: 'Drop reported — Location exception',
      status: 'pending_review',
      clientTimestamp: eventTime,
      serverTimestamp: serverNow
    });
  }

  return {
    parent,
    timestamp: eventTime,
    serverTimestamp: serverNow,
    rideId: ride.rideId,
    locationException: locationExceptionRecord
  };
};

/**
 * =========================================================
 * UNDO / CORRECTION MECHANISM (PRESERVES ORIGINAL HISTORY)
 * =========================================================
 */
exports.undoStudentAction = async (driverId, parentId, rideType, reason = 'Accidental tap') => {
  const ride = await ensureActiveRide(driverId, rideType);
  const now = new Date();
  const parent = await Parent.findOne({ parentId, driverId });
  if (!parent) throw new Error('Student not found for this driver');

  let revertedToStatus = null;
  let revertedEventType = null;

  if (rideType === 'morning') {
    if (parent.morningStatus === 'dropped_at_school') {
      parent.morningStatus = 'picked_up';
      parent.morningDroppedAtSchoolAt = null;
      revertedToStatus = 'picked_up';
      revertedEventType = 'morning_drop';
    } else if (parent.morningStatus === 'picked_up') {
      parent.morningStatus = 'waiting';
      parent.morningPickedUpAt = null;
      revertedToStatus = 'waiting';
      revertedEventType = 'morning_pickup';
    } else {
      throw new Error('No morning action available to undo');
    }
  } else if (rideType === 'evening') {
    if (parent.eveningStatus === 'dropped_at_home') {
      parent.eveningStatus = 'picked_from_school';
      parent.eveningDroppedAtHomeAt = null;
      revertedToStatus = 'picked_from_school';
      revertedEventType = 'evening_drop';
    } else if (parent.eveningStatus === 'picked_from_school') {
      parent.eveningStatus = 'waiting_school_finish';
      parent.eveningPickedFromSchoolAt = null;
      revertedToStatus = 'waiting_school_finish';
      revertedEventType = 'evening_pickup';
    } else {
      throw new Error('No evening action available to undo');
    }
  }

  await parent.save();

  const journey = await getOrCreateStudentJourney(parent, now, ride.cycleNumber || 1);
  if (revertedEventType === 'morning_drop') journey.morning.droppedAtSchoolAt = null;
  if (revertedEventType === 'morning_pickup') journey.morning.pickedUpAt = null;
  if (revertedEventType === 'evening_drop') journey.evening.droppedAtHomeAt = null;
  if (revertedEventType === 'evening_pickup') journey.evening.pickedFromSchoolAt = null;

  // Preserve original event history by marking the matching latest event as undone
  for (let i = journey.eventHistory.length - 1; i >= 0; i--) {
    if (journey.eventHistory[i].eventType === revertedEventType && !journey.eventHistory[i].undone) {
      journey.eventHistory[i].undone = true;
      journey.eventHistory[i].undoneAt = now;
      journey.eventHistory[i].undoReason = String(reason || 'Accidental tap').trim();
      break;
    }
  }

  journey.eventHistory.push({
    eventId: `UNDO-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    eventType: `${revertedEventType}_undo`,
    status: revertedToStatus,
    clientTimestamp: now,
    serverTimestamp: now,
    exceptionReason: String(reason || 'Accidental tap').trim()
  });

  await journey.save();

  return {
    parent,
    rideId: ride.rideId,
    rideType,
    revertedToStatus,
    revertedEventType,
    timestamp: now
  };
};

/**
 * =========================================================
 * LOCATION EXCEPTION PARENT RESPONSE & ADMIN QUERIES
 * =========================================================
 */
exports.respondToLocationException = async (exceptionId, parentId, decision, issueDetails = '') => {
  const exception = await LocationException.findOne({ exceptionId, parentId });
  if (!exception) {
    throw new Error('Location exception not found');
  }

  const now = new Date();
  if (decision === 'confirmed') {
    exception.parentDecision = 'confirmed';
    exception.status = 'parent_confirmed';
    exception.parentRespondedAt = now;
    await exception.save();
    return { exception, issueReport: null };
  }

  if (decision === 'issue_reported') {
    exception.parentDecision = 'issue_reported';
    exception.status = 'issue_reported';
    exception.parentRespondedAt = now;
    await exception.save();

    const parent = await Parent.findOne({ parentId }).lean();
    const issueReport = await IssueReport.create({
      reportId: `ISS-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      parentId,
      driverId: exception.driverId,
      studentName: exception.studentName || parent?.studentName || '',
      rideId: exception.rideId,
      rideType: exception.rideType,
      eventType: exception.eventType,
      eventTimestamp: exception.clientTimestamp || exception.serverTimestamp,
      issueType: 'wrong_location',
      description: String(issueDetails || `Parent flagged location exception (${exception.exceptionId}): ${exception.reason}`).trim(),
      locationSnapshot: {
        latitude: exception.reportedLocation?.latitude ?? null,
        longitude: exception.reportedLocation?.longitude ?? null,
        address: exception.expectedLocation?.label || ''
      },
      status: 'open'
    });

    return { exception, issueReport };
  }

  throw new Error('Invalid decision. Use confirmed or issue_reported.');
};

exports.getParentLocationExceptions = async (parentId) => {
  return LocationException.find({ parentId }).sort({ createdAt: -1 }).limit(20).lean();
};

exports.getAdminLocationExceptions = async (statusFilter = '') => {
  const query = statusFilter && statusFilter !== 'all' ? { status: statusFilter } : {};
  return LocationException.find(query).sort({ createdAt: -1 }).limit(100).lean();
};

exports.reviewAdminLocationException = async (exceptionId, status, adminNotes = '', reviewedBy = 'admin') => {
  const exception = await LocationException.findOne({ exceptionId });
  if (!exception) throw new Error('Location exception not found');

  exception.status = status || 'admin_reviewed';
  exception.adminNotes = String(adminNotes || '').trim();
  exception.reviewedBy = reviewedBy;
  exception.reviewedAt = new Date();
  await exception.save();
  return exception;
};

async function resetStudentStatusesForRide(driverId, rideType) {
  const filter = {
    driverId,
    attendance: true
  };

  if (rideType === 'morning') {
    // New morning journey: reset both directions for this cycle.
    await Parent.updateMany(filter, {
      $set: {
        morningStatus: 'waiting',
        morningPickedUpAt: null,
        morningDroppedAtSchoolAt: null,

        eveningStatus: 'waiting_school_finish',
        eveningPickedFromSchoolAt: null,
        eveningDroppedAtHomeAt: null
      }
    });

    return;
  }

  if (rideType === 'evening') {
    // Preserve morning completion; reset only the return journey.
    await Parent.updateMany(filter, {
      $set: {
        eveningStatus: 'waiting_school_finish',
        eveningPickedFromSchoolAt: null,
        eveningDroppedAtHomeAt: null
      }
    });
  }
}
/**

 * =========================================================

 * JOURNEY REPORT

 * =========================================================

 */

exports.getStudentJourneyReport = async (parentId, date) => {

  if (!parentId) throw new Error('parentId is required');

  if (!date) throw new Error('date is required');

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {

    throw new Error('Invalid date format. Expected YYYY-MM-DD');

  }



  const parent = await Parent.findOne({ parentId });

  if (!parent) throw new Error('Parent not found');


const journeys = await StudentJourney.find({
  parentId,
  date
}).sort({
  cycleNumber: -1
});

const journey = journeys[0] || null;



  return {

    date,

    studentName: parent.studentName,

    schoolName: parent.schoolName,

    morning: {

      direction: 'Home → School',

      pickedUpAt: journey?.morning?.pickedUpAt || null,

      droppedAtSchoolAt: journey?.morning?.droppedAtSchoolAt || null

    },

    evening: {

      direction: 'School → Home',

      pickedFromSchoolAt: journey?.evening?.pickedFromSchoolAt || null,

      droppedAtHomeAt: journey?.evening?.droppedAtHomeAt || null

    }

  };

};



module.exports.getTodayRange = getTodayRange;





/**

 * =========================================================

 * TEST-ONLY FULL DAY RESET

 * =========================================================

 *

 * Development/testing helper.

 * It removes today's morning/evening Ride documents and

 * today's StudentJourney documents, then puts today's

 * student journey states back to the initial state.

 *

 * Attendance is intentionally NOT deleted. A student who is

 * marked present remains present, so the driver can immediately

 * test another Home -> School -> Home cycle.

 *

 * This method must only be exposed through the test-reset

 * controller endpoint, which is disabled in production.

 */


exports.resetTestCycle = async driverId => {
  if (!driverId) {
    throw new Error('driverId is required');
  }

  const latestRide = await getLatestTodayRide(driverId);

  if (
    !latestRide ||
    latestRide.rideType !== 'evening' ||
    latestRide.status !== 'ended'
  ) {
    throw new Error(
      'Complete the morning and evening rides before starting another cycle'
    );
  }

  await assertAllReturnStudentsDropped(driverId);

  const parents = await Parent.find(
    { driverId },
    { parentId: 1, _id: 0 }
  ).lean();

  // Keep all Ride and StudentJourney history.
  // Reset only the current operational status.
  await Parent.updateMany(
    { driverId, attendance: true },
    {
      $set: {
        morningStatus: 'waiting',
        morningPickedUpAt: null,
        morningDroppedAtSchoolAt: null,
        eveningStatus: 'waiting_school_finish',
        eveningPickedFromSchoolAt: null,
        eveningDroppedAtHomeAt: null
      }
    }
  );

  return {
    driverId,
    date: getBusinessDate(),
    reset: true,
    nextRide: 'morning',
    nextCycleNumber: (latestRide.cycleNumber || 1) + 1,
    parentIds: parents
      .map(parent => parent.parentId)
      .filter(Boolean)
  };
};