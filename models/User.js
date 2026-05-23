const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
    companyName: { 
        type: String, 
        required: [true, 'Company name is required'],
        trim: true
    },
    email: { 
        type: String, 
        required: [true, 'Email is required'],
        unique: true,
        lowercase: true,
        trim: true,
        index: true
    },
    password: { 
        type: String, 
        required: [true, 'Password is required'],
        minlength: [6, 'Password must be at least 6 characters']
    },
    companyLogo: { type: String, default: null },
    userAvatar: { type: String, default: null },
    taxId: { type: String, default: '' },
    phone: { type: String, default: '' },
    preferredCurrency: { type: String, default: 'USD' },
    billingAddress: {
        street: { type: String, default: '' },
        city: { type: String, default: '' },
        state: { type: String, default: '' },
        zip: { type: String, default: '' },
        country: { type: String, default: '' }
    },
    googleId: { type: String, default: null },
    googleEmail: { type: String, default: null },
    authProvider: { type: String, enum: ['local', 'google'], default: 'local' },
    is2FAEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String, default: null },
    twoFactorBackupCodes: [{ code: String, used: { type: Boolean, default: false } }],
    refreshToken: { type: String },
    tokenVersion: { type: Number, default: 0 },
    lastLogin: { type: Date },
    loginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date },
    defaultTemplate: { type: String, enum: ['modern-minimal', 'classic-elegant', 'bold-compact'], default: 'modern-minimal' },
    preferredTheme: { type: String, enum: ['light', 'dark'], default: 'light' },
    customSenderName: { type: String, default: null },
    isActive: { type: Boolean, default: true },
    role: { type: String, enum: ['admin', 'manager', 'viewer'], default: 'admin' }
}, { timestamps: true });

userSchema.pre('save', async function(next) {
    if (!this.isModified('password')) return next();
    const salt = await bcrypt.genSalt(12);
    this.password = await bcrypt.hash(this.password, salt);
    next();
});

userSchema.methods.comparePassword = async function(candidatePassword) {
    return await bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.incrementLoginAttempts = async function() {
    if (this.lockUntil && this.lockUntil < Date.now()) {
        return this.updateOne({ $set: { loginAttempts: 1 }, $unset: { lockUntil: 1 } });
    }
    const updates = { $inc: { loginAttempts: 1 } };
    if (this.loginAttempts + 1 >= 5) {
        updates.$set = { lockUntil: Date.now() + 30 * 60 * 1000 };
    }
    return this.updateOne(updates);
};

module.exports = mongoose.model('User', userSchema);