const express = require('express');
const announcementController = require('../controllers/announcementController');

const router = express.Router();

router.get('/', announcementController.listAnnouncements);

module.exports = router;
