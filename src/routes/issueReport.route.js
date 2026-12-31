const express = require('express');
const router = express.Router();
const controller = require('../controllers/issueReport.controller');

router.post('/', controller.createIssueReport);
router.get('/parent/:parentId', controller.getParentIssueReports);
router.get('/admin', controller.getAdminIssueReports);
router.get('/:reportId/audit', controller.getIssueReportAuditDetail);
router.patch('/:reportId/status', controller.updateIssueReportStatus);

module.exports = router;