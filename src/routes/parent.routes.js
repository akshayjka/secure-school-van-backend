const express = require('express');
const router = express.Router();
const parentController = require('../controllers/parent.controller');

// =====================================================
// PARENT MANAGEMENT
// =====================================================
router.post('/add', parentController.addParent);
router.get('/', parentController.getAllParents);

// =====================================================
// DASHBOARD
// =====================================================
router.get('/dashboard/:parentId', parentController.getDashboard);

// =====================================================
// PICKUP / DROP NOTES
// =====================================================
router.put('/note', parentController.savePickupDropNote);
router.get('/note/:parentId', parentController.getPickupDropNote);
router.delete('/note/:parentId', parentController.deletePickupDropNote);

// =====================================================
// STUDENT STATUS
// =====================================================
router.put('/update-status', parentController.updateStudentStatus);

// =====================================================
// FCM TOKEN
// =====================================================
router.post('/fcm-token', parentController.updateFcmToken);

// =====================================================
// TOMORROW ATTENDANCE
// =====================================================
router.post('/tomorrow-attendance', parentController.updateTomorrowAttendance);

// =====================================================
// MONTHLY ATTENDANCE
// =====================================================
router.put('/attendance', parentController.saveMonthlyAttendance);
router.get('/attendance/:parentId', parentController.getMonthlyAttendance);

// =====================================================
// GENERIC PARENT ROUTES (MUST BE LAST)
// =====================================================
router.get('/:id', parentController.getParent);
router.put('/:id', parentController.updateParent);
router.delete('/:id', parentController.deleteParent);

module.exports = router;