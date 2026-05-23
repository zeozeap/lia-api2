const mongoose = require('mongoose');

const emailLogSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true,
    },
    to: {
        type: String,
        required: true,
    },
    from: {
        type: String,
        required: true,
    },
    subject: {
        type: String,
        required: true,
    },
    status: {
        type: String,
        enum: ['sent', 'failed', 'bounced', 'delivered', 'opened'],
        default: 'sent',
    },
    provider: {
        type: String,
        default: 'resend',
    },
    providerId: {
        type: String,
        default: null,
    },
    invoiceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Invoice',
        default: null,
    },
    clientId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Client',
        default: null,
    },
    clientName: {
        type: String,
        default: null,
    },
    emailType: {
        type: String,
        enum: ['invoice', 'otp', 'welcome', '2fa', 'reset', 'notification', 'other'],
        default: 'other',
    },
    errorMessage: {
        type: String,
        default: null,
    },
    openedAt: {
        type: Date,
        default: null,
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {},
    },
}, {
    timestamps: true,
});

emailLogSchema.index({ user: 1, createdAt: -1 });
emailLogSchema.index({ user: 1, status: 1 });
emailLogSchema.index({ invoiceId: 1 });

module.exports = mongoose.model('EmailLog', emailLogSchema);