const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/authMiddleware');
const {
    getNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
    archiveNotification,
} = require('../utils/notificationService');

router.use(protect);

router.get('/', async (req, res) => {
    try {
        const { page, limit, type, unreadOnly } = req.query;
        const data = await getNotifications(req.user._id, {
            page: parseInt(page) || 1,
            limit: parseInt(limit) || 20,
            type,
            unreadOnly: unreadOnly === 'true',
        });
        res.json(data);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch notifications', error: error.message });
    }
});

router.get('/unread-count', async (req, res) => {
    try {
        const count = await getUnreadCount(req.user._id);
        res.json({ count });
    } catch (error) {
        res.status(500).json({ message: 'Failed to get unread count', error: error.message });
    }
});

router.patch('/:id/read', async (req, res) => {
    try {
        await markAsRead(req.params.id, req.user._id);
        res.json({ success: true, message: 'Marked as read' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to mark as read', error: error.message });
    }
});

router.patch('/read-all', async (req, res) => {
    try {
        await markAllAsRead(req.user._id);
        res.json({ success: true, message: 'All notifications marked as read' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to mark all as read', error: error.message });
    }
});

router.patch('/:id/archive', async (req, res) => {
    try {
        await archiveNotification(req.params.id, req.user._id);
        res.json({ success: true, message: 'Notification archived' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to archive notification', error: error.message });
    }
});

module.exports = router;