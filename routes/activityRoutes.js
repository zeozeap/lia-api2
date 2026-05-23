const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/authMiddleware');
const { authorize } = require('../middlewares/roleMiddleware');
const ActivityLog = require('../models/ActivityLog');

router.use(protect);

router.get('/', async (req, res) => {
    try {
        const { page = 1, limit = 30, action, entity } = req.query;
        const query = { user: req.user._id };
        if (action) query.action = action;
        if (entity) query.entity = entity;

        const logs = await ActivityLog.find(query)
            .sort({ createdAt: -1 })
            .skip((parseInt(page) - 1) * parseInt(limit))
            .limit(parseInt(limit));

        const total = await ActivityLog.countDocuments(query);

        res.json({
            success: true,
            logs,
            total,
            page: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch activity logs', error: error.message });
    }
});

router.get('/all', authorize('admin'), async (req, res) => {
    try {
        const { page = 1, limit = 50, userId, action } = req.query;
        const query = {};
        if (userId) query.user = userId;
        if (action) query.action = action;

        const logs = await ActivityLog.find(query)
            .populate('user', 'companyName email role')
            .sort({ createdAt: -1 })
            .skip((parseInt(page) - 1) * parseInt(limit))
            .limit(parseInt(limit));

        const total = await ActivityLog.countDocuments(query);

        res.json({
            success: true,
            logs,
            total,
            page: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Failed to fetch all logs', error: error.message });
    }
});

module.exports = router;