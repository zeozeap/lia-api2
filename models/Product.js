const mongoose = require('mongoose');

const productSchema = new mongoose.Schema({
    user: { 
        type: mongoose.Schema.Types.ObjectId, 
        ref: 'User', 
        required: true 
    },
    name: { 
        type: String, 
        required: [true, 'Product name is required'] 
    },
    description: { type: String, default: '' },
    rate: { 
        type: Number, 
        required: [true, 'Product rate is required'],
        min: [0, 'Rate cannot be negative']
    },
    currency: { type: String, default: 'USD' },
    taxApplicable: { type: Boolean, default: false },
    visualEmoji: { 
        type: String, 
        default: '📦' // Random emoji on creation
    },
    category: { type: String, default: '' },
    isActive: { type: Boolean, default: true },
    usageCount: { type: Number, default: 0 }
}, { 
    timestamps: true 
});

module.exports = mongoose.model('Product', productSchema);