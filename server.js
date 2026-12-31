const dns = require('dns');

dns.setServers([
  '8.8.8.8',
  '8.8.4.4'
]);

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const http = require('http');
const { Server } = require('socket.io');

const connectDB = require('./src/config/database');

const authRoutes = require('./src/routes/auth.route');
const driverRoutes = require('./src/routes/driver.routes');
const parentRoutes = require('./src/routes/parent.routes');
const adminRoutes = require('./src/routes/admin.route');
const rideRoutes = require('./src/routes/ride.routes');
const issueReportRoutes = require('./src/routes/issueReport.route');
const app = express();
const server = http.createServer(app);

/**
 * ==========================================================
 * SOCKET.IO
 * ==========================================================
 */
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000
});

/**
 * Make io available everywhere
 */
app.set('io', io);

/**
 * Pending out-of-radius drop confirmations keyed by parentId.
 * Allows replay if the parent joins/reconnects slightly after the driver requests approval.
 */
const pendingDropConfirmations = new Map();

function emitToParentRooms(parentId, eventName, payload) {
  const clean = String(parentId || '').trim();
  if (!clean) return;
  io.to(clean).emit(eventName, payload);
  if (!clean.startsWith('parent_')) {
    io.to(`parent_${clean}`).emit(eventName, payload);
  }
}

function emitToDriverRooms(driverId, eventName, payload) {
  const clean = String(driverId || '').trim();
  if (!clean) return;
  io.to(clean).emit(eventName, payload);
  if (!clean.startsWith('driver_')) {
    io.to(`driver_${clean}`).emit(eventName, payload);
  }
}

/**
 * ==========================================================
 * SOCKET CONNECTION
 * ==========================================================
 */
io.on('connection', (socket) => {
  console.log(`✅ Socket Connected : ${socket.id}`);

  /**
   * ======================================================
   * OUT-OF-RADIUS DROP CONFIRMATION RELAY
   * Driver -> Backend -> Parent (Yes/No prompt)
   * ======================================================
   */
  socket.on('request-parent-drop-confirmation', (payload = {}) => {
    const parentId = String(payload?.parentId || '').trim();
    const driverId = String(payload?.driverId || '').trim();
    if (!parentId || !driverId) return;

    const requestId =
      String(payload?.requestId || '').trim() ||
      `${driverId}_${parentId}_${Date.now()}`;

    const relayPayload = {
      requestId,
      driverId,
      driverName: String(payload?.driverName || 'Partner').trim(),
      parentId,
      studentName: String(payload?.studentName || 'Student').trim(),
      rideType: payload?.rideType === 'evening' ? 'evening' : 'morning',
      distanceLabel: String(payload?.distanceLabel || 'outside drop radius').trim(),
      location: payload?.location || null,
      status: 'pending',
      requestedAt: payload?.requestedAt || new Date().toISOString()
    };

    pendingDropConfirmations.set(parentId, relayPayload);

    emitToParentRooms(parentId, 'request-parent-drop-confirmation', relayPayload);
    emitToParentRooms(parentId, 'parentDropConfirmationRequested', relayPayload);
    io.to('admins').emit('parentDropConfirmationRequested', relayPayload);
  });

  socket.on('parent-drop-confirmation-response', (payload = {}) => {
    const parentId = String(payload?.parentId || '').trim();
    const driverId = String(payload?.driverId || '').trim();
    if (!parentId || !driverId) return;

    const existing = pendingDropConfirmations.get(parentId);
    const requestId =
      String(payload?.requestId || existing?.requestId || '').trim() || null;

    const approved =
      payload?.approved === true ||
      ['yes', 'approved', 'accept', 'accepted'].includes(
        String(payload?.decision || payload?.response || '').trim().toLowerCase()
      );

    const responsePayload = {
      requestId,
      driverId,
      parentId,
      studentName: String(payload?.studentName || existing?.studentName || 'Student').trim(),
      rideType: payload?.rideType === 'evening' ? 'evening' : (existing?.rideType || 'morning'),
      approved,
      decision: approved ? 'yes' : 'no',
      status: approved ? 'approved' : 'declined',
      respondedAt: new Date().toISOString()
    };

    pendingDropConfirmations.delete(parentId);

    emitToDriverRooms(driverId, 'parent-drop-confirmation-response', responsePayload);
    emitToParentRooms(parentId, 'parent-drop-confirmation-resolved', responsePayload);
    emitToParentRooms(parentId, 'parentDropConfirmationResolved', responsePayload);
    io.to('admins').emit('parentDropConfirmationResolved', responsePayload);
  });

  socket.on('joinParentAttendanceRoom', (parentId) => {
    if (!parentId) return;
    const room = `parent_attendance_${parentId}`;
    socket.join(room);
    console.log(`📅 Parent Attendance Room Joined: ${room}`);
  });

  socket.on('joinParentRoom', (parentId) => {
    if (!parentId) return;
    const clean = String(parentId).trim();
    socket.join(clean);
    console.log(`👨 Parent Joined Room : ${clean}`);

    const pending = pendingDropConfirmations.get(clean);
    if (pending) {
      socket.emit('request-parent-drop-confirmation', pending);
      socket.emit('parentDropConfirmationRequested', pending);
    }
  });

  socket.on('joinDriverRoom', (driverId) => {
    if (!driverId) return;
    socket.join(driverId);
    console.log(`🚌 Driver Joined Room : ${driverId}`);
  });

  socket.on('joinDriverChannel', (driverId) => {
    if (!driverId) return;
    const room = `driver_${driverId}`;
    socket.join(room);
    console.log(`🚍 Joined Driver Channel : ${room}`);
  });

  socket.on('joinParentChannel', (driverId) => {
    if (!driverId) return;
    const room = `driver_${driverId}`;
    socket.join(room);
    console.log(`👨‍👩‍👧 Parent Joined Driver Channel : ${room}`);
  });

  socket.on('joinAdminRoom', () => {
    socket.join('admins');
    console.log('👨‍💼 Admin Joined');
  });

  socket.onAny((event) => {
    console.log(`📡 Socket Event : ${event}`);
  });

  socket.on('disconnect', (reason) => {
    console.log(`❌ Socket Disconnected : ${socket.id}`);
    console.log(`Reason : ${reason}`);
  });
});

/**
 * ==========================================================
 * DATABASE
 * ==========================================================
 */
connectDB();

/**
 * ==========================================================
 * MIDDLEWARE
 * ==========================================================
 */
app.use(cors());
app.use(helmet());
app.use(morgan('dev'));
app.use(express.json());

/**
 * ==========================================================
 * ROUTES
 * ==========================================================
 */
app.use('/api/auth', authRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/parents', parentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/rides', rideRoutes);
app.use('/api/issue-reports', issueReportRoutes);

/**
 * ==========================================================
 * HEALTH
 * ==========================================================
 */
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Secure School Van API is running'
  });
});

/**
 * ==========================================================
 * START SERVER
 * ==========================================================
 */
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});