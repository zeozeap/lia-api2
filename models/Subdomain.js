const mongoose = require('mongoose');

const subdomainSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        unique: true,
    },
    senderName: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
    },
    domain: {
        type: String,
        default: 'axionbyte.xyz',
    },
    isVerified: {
        type: Boolean,
        default: false,
    },
    status: {
        type: String,
        enum: ['pending', 'verified', 'failed', 'disabled'],
        default: 'pending',
    },
    verifiedAt: {
        type: Date,
        default: null,
    },
}, {
    timestamps: true,
});

module.exports = mongoose.model('Subdomain', subdomainSchema);