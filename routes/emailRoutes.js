const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/authMiddleware');
const EmailLog = require('../models/EmailLog');
const Subdomain = require('../models/Subdomain');
const User = require('../models/User');
const { sendEmail } = require('../config/email');

// ==========================================
// SMTP HEALTH CHECK
// ==========================================
router.get('/smtp-health', protect, async (req, res) => {
    try {
        const healthData = {
            provider: 'Resend',
            status: 'unknown',
            configured: !!process.env.RESEND_API_KEY,
            lastChecked: new Date().toISOString(),
            stats: {},
            recentErrors: [],
        };

        if (!process.env.RESEND_API_KEY) {
            healthData.status = 'not_configured';
            return res.json(healthData);
        }

        const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const emails = await EmailLog.find({
            user: req.user._id,
            createdAt: { $gte: yesterday },
        });

        const sent = emails.filter(e => e.status === 'sent' || e.status === 'delivered').length;
        const failed = emails.filter(e => e.status === 'failed' || e.status === 'bounced').length;
        const total = emails.length;

        healthData.status = failed > total * 0.5 ? 'degraded' : 'healthy';
        healthData.stats = {
            total24h: total,
            sent24h: sent,
            failed24h: failed,
            successRate: total > 0 ? Math.round((sent / total) * 100) : 100,
        };

        const recentErrors = await EmailLog.find({
            user: req.user._id,
            status: { $in: ['failed', 'bounced'] },
        }).sort({ createdAt: -1 }).limit(5);

        healthData.recentErrors = recentErrors.map(e => ({
            id: e._id,
            to: e.to,
            subject: e.subject,
            error: e.errorMessage,
            date: e.createdAt,
        }));

        try {
            const testResult = await sendEmail({
                to: 'alkasharma62031@gmail.com',
                subject: 'SMTP Health Check',
                html: '<p>This is an automated health check from LIA.</p>',
            });
            healthData.testResult = testResult.success ? 'passed' : 'failed';
        } catch (err) {
            healthData.testResult = 'failed';
            healthData.testError = err.message;
        }

        res.json(healthData);
    } catch (error) {
        res.status(500).json({ message: 'Health check failed', error: error.message });
    }
});

// ==========================================
// EMAIL LOGS
// ==========================================
router.get('/logs', protect, async (req, res) => {
    try {
        const { page = 1, limit = 30, status, type, search } = req.query;
        const query = { user: req.user._id };

        if (status) query.status = status;
        if (type) query.emailType = type;
        if (search) {
            query.$or = [
                { to: { $regex: search, $options: 'i' } },
                { subject: { $regex: search, $options: 'i' } },
                { clientName: { $regex: search, $options: 'i' } },
            ];
        }

        const logs = await EmailLog.find(query)
            .sort({ createdAt: -1 })
            .skip((parseInt(page) - 1) * parseInt(limit))
            .limit(parseInt(limit))
            .populate('invoiceId', 'invoiceNumber grandTotal');

        const total = await EmailLog.countDocuments(query);

        const stats = await EmailLog.aggregate([
            { $match: { user: req.user._id } },
            { $group: { _id: '$status', count: { $sum: 1 } } },
        ]);

        const typeStats = await EmailLog.aggregate([
            { $match: { user: req.user._id } },
            { $group: { _id: '$emailType', count: { $sum: 1 } } },
        ]);

        res.json({
            logs,
            total,
            page: parseInt(page),
            totalPages: Math.ceil(total / parseInt(limit)),
            stats,
            typeStats,
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch logs', error: error.message });
    }
});

router.get('/logs/:id', protect, async (req, res) => {
    try {
        const log = await EmailLog.findOne({ _id: req.params.id, user: req.user._id })
            .populate('invoiceId', 'invoiceNumber grandTotal client');
        if (!log) return res.status(404).json({ message: 'Email log not found' });
        res.json(log);
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch log', error: error.message });
    }
});

// ==========================================
// SUBDOMAIN / SENDER NAME MANAGEMENT
// ==========================================
router.get('/subdomain', protect, async (req, res) => {
    try {
        const subdomain = await Subdomain.findOne({ user: req.user._id });
        res.json({
            subdomain: subdomain || null,
            defaultSender: 'noreply',
            domain: 'axionbyte.xyz',
        });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch', error: error.message });
    }
});

router.post('/subdomain/register', protect, async (req, res) => {
    try {
        const { senderName } = req.body;

        if (!senderName) {
            return res.status(400).json({ message: 'Sender name is required' });
        }

        const nameRegex = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9]$/;
        if (!nameRegex.test(senderName)) {
            return res.status(400).json({
                message: 'Invalid format. Use only letters, numbers, and hyphens (2-63 characters).'
            });
        }

        const existing = await Subdomain.findOne({ senderName: senderName.toLowerCase() });
        if (existing && (!existing.user.equals(req.user._id))) {
            return res.status(400).json({
                message: '"' + senderName + '" is already taken. Please choose another name.'
            });
        }

        const userSubdomain = await Subdomain.findOne({ user: req.user._id });
        if (userSubdomain) {
            userSubdomain.senderName = senderName.toLowerCase();
            userSubdomain.isVerified = false;
            userSubdomain.status = 'pending';
            userSubdomain.verifiedAt = null;
            await userSubdomain.save();
            return res.json({ subdomain: userSubdomain, message: 'Sender name updated!' });
        }

        const newSubdomain = await Subdomain.create({
            user: req.user._id,
            senderName: senderName.toLowerCase(),
            domain: 'axionbyte.xyz',
        });

        res.status(201).json({ subdomain: newSubdomain, message: 'Sender name registered!' });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ message: 'This sender name is already taken.' });
        }
        res.status(500).json({ message: 'Failed to register', error: error.message });
    }
});

router.post('/subdomain/verify', protect, async (req, res) => {
    try {
        const subdomain = await Subdomain.findOne({ user: req.user._id });
        if (!subdomain) return res.status(404).json({ message: 'No sender name configured' });

        subdomain.isVerified = true;
        subdomain.status = 'verified';
        subdomain.verifiedAt = new Date();
        await subdomain.save();

        await User.findByIdAndUpdate(req.user._id, {
            customSenderName: subdomain.senderName,
        });

        res.json({
            subdomain,
            message: 'Verified! Your emails will be sent from ' + subdomain.senderName + '@axionbyte.xyz'
        });
    } catch (error) {
        res.status(500).json({ message: 'Verification failed', error: error.message });
    }
});

router.delete('/subdomain', protect, async (req, res) => {
    try {
        await Subdomain.findOneAndDelete({ user: req.user._id });
        await User.findByIdAndUpdate(req.user._id, { customSenderName: null });
        res.json({ message: 'Removed. Reverting to default noreply@axionbyte.xyz' });
    } catch (error) {
        res.status(500).json({ message: 'Failed to remove', error: error.message });
    }
});

module.exports = router;