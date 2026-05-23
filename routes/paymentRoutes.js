const express = require('express');
const router = express.Router();
const { processPayment, paymentWebhook } = require('../controllers/paymentController');
const { protect } = require('../middlewares/authMiddleware');

router.post('/process', protect, processPayment);
router.post('/webhook', paymentWebhook); // Public webhook endpoint

module.exports = router;