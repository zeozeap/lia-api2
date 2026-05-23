const mongoose = require('mongoose');

const clientSchema = new mongoose.Schema({
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    name: { 
        type: String, 
        required: [true, 'Client name is required'] 
    },
    email: { 
        type: String, 
        required: [true, 'Client email is required'],
        lowercase: true,
        trim: true
    },
    phone: { type: String, default: '' },
    company: { type: String, default: '' },
    visualEmoji: { 
        type: String, 
        default: '👤' // Random emoji assigned on creation
    },
    address: {
        street: { type: String, default: '' },
        city: { type: String, default: '' },
        state: { type: String, default: '' },
        zip: { type: String, default: '' },
        country: { type: String, default: '' }
    },
    notes: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    totalRevenue: { type: Number, default: 0 },
    invoiceCount: { type: Number, default: 0 }
}, { 
    timestamps: true 
});

clientSchema.index({ user: 1, email: 1 }, { unique: true });

module.exports = mongoose.model('Client', clientSchema);