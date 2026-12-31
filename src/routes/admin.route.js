const express = require('express');

const router = express.Router();

const adminController = require('../controllers/admin.controller');

router.get('/dashboard', adminController.dashboard);

router.get('/drivers', adminController.getDrivers);

router.put('/drivers/:id', adminController.updateDriver);

router.delete('/drivers/:id', adminController.deleteDriver);

router.get('/parents', adminController.getParents);

router.put('/parents/:id', adminController.updateParent);

router.delete('/parents/:id', adminController.deleteParent);

router.get('/location-exceptions', adminController.getLocationExceptions);

router.patch('/location-exceptions/:exceptionId', adminController.reviewLocationException);

module.exports = router;