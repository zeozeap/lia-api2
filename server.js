require('dotenv').config();
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const path = require('path');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const emailRoutes = require('./routes/emailRoutes');
const authRoutes = require('./routes/authRoutes');
const invoiceRoutes = require('./routes/invoiceRoutes');
const clientRoutes = require('./routes/clientRoutes');
const productRoutes = require('./routes/productRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const activityRoutes = require('./routes/activityRoutes');

const { startCronJobs } = require('./utils/cronJobs');
const { startInvoiceScheduler } = require('./utils/invoiceScheduler');

const app = express();

connectDB();

app.use(cors({
    origin: function (origin, callback) {
        const allowedOrigins = [
            'https://axionbyte.xyz',
            'http://axionbyte.xyz',
            'https://www.axionbyte.xyz',
            'http://localhost:3000',
        ];
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true);
        } else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
    console.log(new Date().toISOString() + ' - ' + req.method + ' ' + req.url);
    next();
});

app.get('/favicon.ico', (req, res) => {
    res.type('image/svg+xml');
    res.send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:#D81B60;stop-opacity:1"/><stop offset="100%" style="stop-color:#880E4F;stop-opacity:1"/></linearGradient></defs><rect width="100" height="100" rx="20" fill="url(#grad)"/><text x="50" y="68" font-family="Arial" font-size="55" font-weight="bold" fill="white" text-anchor="middle">L</text></svg>');
});

app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'LIA API is healthy',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        database: mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected'
    });
});

app.get('/api', (req, res) => {
    res.json({
        success: true,
        message: 'LIA Cloud Invoicing API',
        version: '2.0.0',
        timestamp: new Date().toISOString(),
        endpoints: {
            auth: '/api/auth',
            invoices: '/api/invoices',
            clients: '/api/clients',
            products: '/api/products',
            analytics: '/api/analytics',
            payments: '/api/payments',
            notifications: '/api/notifications',
            activity: '/api/activity',
        }
    });
});

app.use('/api/email', emailRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/products', productRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/activity', activityRoutes);

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: 'Route ' + req.originalUrl + ' not found',
        tip: 'Visit /api for available endpoints'
    });
});

app.use((err, req, res, next) => {
    console.error('Error:', err.message);
    if (err.name === 'ValidationError') {
        const messages = Object.values(err.errors).map(val => val.message);
        return res.status(400).json({ success: false, message: 'Validation Error', errors: messages });
    }
    if (err.code === 11000) {
        return res.status(400).json({ success: false, message: 'Duplicate field value entered' });
    }
    if (err.name === 'JsonWebTokenError') {
        return res.status(401).json({ success: false, message: 'Invalid token' });
    }
    if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ success: false, message: 'Token expired' });
    }
    res.status(err.status || 500).json({ success: false, message: err.message || 'Internal Server Error' });
});

startCronJobs();
startInvoiceScheduler();

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log('============================================');
    console.log('LIA Server Started Successfully');
    console.log('============================================');
    console.log('Port: ' + PORT);
    console.log('Environment: ' + (process.env.NODE_ENV || 'development'));
    console.log('API: http://localhost:' + PORT + '/api');
    console.log('Health: http://localhost:' + PORT + '/api/health');
    console.log('============================================');
});