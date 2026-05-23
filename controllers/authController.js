const jwt = require('jsonwebtoken');
const qrcode = require('qrcode');
const crypto = require('crypto');
const User = require('../models/User');
const OTP = require('../models/OTP');
const { OAuth2Client } = require('google-auth-library');
const { generateSecret, verifyTOTP, generateOTPAuthURL } = require('../utils/totp');
const { sendEmail } = require('../config/email');
const { otpVerificationTemplate, welcomeTemplate, twoFactorBackupCodesTemplate } = require('../utils/emailTemplates');
const { logActivity, activityPresets } = require('../utils/activityLogger');
const { createNotification } = require('../utils/notificationService');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const generateToken = (id, rememberMe = false, tokenVersion = 0) => {
    return jwt.sign(
        { id, tokenVersion },
        process.env.JWT_SECRET,
        { expiresIn: rememberMe ? '90d' : (process.env.JWT_EXPIRE || '30d') }
    );
};

const verifyRecaptcha = async (token) => {
    if (!process.env.RECAPTCHA_SECRET_KEY) return true;
    if (!token) return true;
    try {
        const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'secret=' + process.env.RECAPTCHA_SECRET_KEY + '&response=' + token
        });
        const data = await response.json();
        if (data.score !== undefined && data.score < 0.5) {
            console.log('reCAPTCHA v3 low score:', data.score);
            return false;
        }
        return data.success;
    } catch (error) {
        console.error('reCAPTCHA error:', error);
        return true;
    }
};

const generateOTP = () => Math.floor(100000 + Math.random() * 900000).toString();

// ==========================================
// GOOGLE OAUTH
// ==========================================
const googleAuth = async (req, res) => {
    try {
        const { credential, rememberMe } = req.body;
        const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
        const payload = ticket.getPayload();
        const { email, name, picture, sub: googleId } = payload;

        let user = await User.findOne({ $or: [{ googleId }, { email: email.toLowerCase() }] });
        if (!user) {
            user = await User.create({
                companyName: name || email.split('@')[0],
                email: email.toLowerCase(),
                password: crypto.randomBytes(32).toString('hex'),
                googleId, googleEmail: email, authProvider: 'google', userAvatar: picture
            });
        } else if (!user.googleId) {
            user.googleId = googleId;
            user.authProvider = 'google';
            if (!user.userAvatar) user.userAvatar = picture;
            await user.save();
        }

        const token = generateToken(user._id, rememberMe, user.tokenVersion);

        res.cookie('token', token, {
            httpOnly: true, secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax', maxAge: rememberMe ? 90 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000
        });

        await logActivity({ userId: user._id, action: 'google_auth', description: 'User logged in via Google' });

        res.json({
            success: true,
            user: {
                _id: user._id, companyName: user.companyName, email: user.email,
                companyLogo: user.companyLogo, userAvatar: user.userAvatar,
                authProvider: user.authProvider, is2FAEnabled: user.is2FAEnabled,
                preferredTheme: user.preferredTheme, defaultTemplate: user.defaultTemplate,
                taxId: user.taxId, phone: user.phone, billingAddress: user.billingAddress, role: user.role
            }
        });
    } catch (error) {
        console.error('Google auth error:', error);
        res.status(500).json({ success: false, message: 'Google authentication failed' });
    }
};

// ==========================================
// PASSWORD-BASED SIGNUP
// ==========================================
const signup = async (req, res) => {
    try {
        const { companyName, email, password, recaptchaToken } = req.body;
        const isHuman = await verifyRecaptcha(recaptchaToken);
        if (!isHuman) return res.status(400).json({ success: false, message: 'reCAPTCHA verification failed' });
        if (!companyName || !email || !password) return res.status(400).json({ success: false, message: 'All fields are required' });
        if (password.length < 6) return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });

        const userExists = await User.findOne({ email: email.toLowerCase() });
        if (userExists) return res.status(400).json({ success: false, message: 'Email already registered' });

        const user = await User.create({ companyName, email: email.toLowerCase(), password });
        const token = generateToken(user._id, false, user.tokenVersion);

        res.cookie('token', token, {
            httpOnly: true, secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax', maxAge: 30 * 24 * 60 * 60 * 1000
        });

        await logActivity({ userId: user._id, action: 'signup', description: 'New account created' });
        await createNotification({ userId: user._id, type: 'system_alert', title: 'Welcome to LIA!', message: 'Your account has been created successfully.', priority: 'medium' });

        res.status(201).json({
            success: true,
            user: {
                _id: user._id, companyName: user.companyName, email: user.email,
                companyLogo: user.companyLogo, userAvatar: user.userAvatar,
                is2FAEnabled: user.is2FAEnabled, preferredTheme: user.preferredTheme,
                defaultTemplate: user.defaultTemplate, taxId: user.taxId, phone: user.phone,
                billingAddress: user.billingAddress, role: user.role
            }
        });
    } catch (error) {
        console.error('Signup error:', error);
        if (error.code === 11000) return res.status(400).json({ success: false, message: 'Email already registered' });
        res.status(500).json({ success: false, message: 'Server error during signup' });
    }
};

// ==========================================
// PASSWORD-BASED LOGIN
// ==========================================
const login = async (req, res) => {
    try {
        const { email, password, rememberMe, recaptchaToken } = req.body;
        const isHuman = await verifyRecaptcha(recaptchaToken);
        if (!isHuman) return res.status(400).json({ success: false, message: 'reCAPTCHA verification failed' });
        if (!email || !password) return res.status(400).json({ success: false, message: 'Please provide email and password' });

        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) return res.status(401).json({ success: false, message: 'Invalid email or password' });

        if (user.lockUntil && user.lockUntil > Date.now()) {
            const minutesLeft = Math.ceil((user.lockUntil - Date.now()) / 60000);
            return res.status(423).json({ success: false, message: 'Account temporarily locked. Try again in ' + minutesLeft + ' minutes.' });
        }

        if (!user.isActive) return res.status(403).json({ success: false, message: 'Account has been deactivated.' });

        const isMatch = await user.comparePassword(password);
        if (!isMatch) {
            await user.incrementLoginAttempts();
            return res.status(401).json({ success: false, message: 'Invalid password.' });
        }

        user.loginAttempts = 0;
        user.lockUntil = undefined;
        user.lastLogin = new Date();
        await user.save();

        await logActivity(activityPresets.login(req, user._id, 'success'));

        // Security alert notification + email
        await createNotification({
            userId: user._id,
            type: 'login_attempt',
            title: 'New Login Detected',
            message: 'Your account was just logged into.',
            priority: 'high',
            metadata: { ip: req.ip, userAgent: req.headers['user-agent'] },
            sendEmailNotification: false,
            emailData: {
                to: user.email,
                subject: 'Security Alert: New Login to Your LIA Account',
                html: '<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto;padding:20px;background:#fff;border-radius:12px;border:1px solid #eee;"><h2 style="color:#D81B60;">Security Alert</h2><p>Your LIA account was just logged into.</p><p><strong>Time:</strong> ' + new Date().toLocaleString() + '</p><p><strong>IP:</strong> ' + (req.ip || 'Unknown') + '</p><p>If this wasn\'t you, change your password immediately and enable 2FA.</p><hr><p style="color:#999;font-size:12px;">LIA Cloud Invoicing Security</p></div>',
            },
        });

        if (user.is2FAEnabled) {
            return res.json({ success: true, require2FA: true, userId: user._id, message: '2FA verification required' });
        }

        const token = generateToken(user._id, rememberMe, user.tokenVersion);

        res.cookie('token', token, {
            httpOnly: true, secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax', maxAge: rememberMe ? 90 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000
        });

        res.json({
            success: true,
            user: {
                _id: user._id, companyName: user.companyName, email: user.email,
                companyLogo: user.companyLogo, userAvatar: user.userAvatar,
                is2FAEnabled: user.is2FAEnabled, preferredTheme: user.preferredTheme,
                defaultTemplate: user.defaultTemplate, taxId: user.taxId, phone: user.phone,
                billingAddress: user.billingAddress, role: user.role
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ success: false, message: 'Server error during login' });
    }
};

// ==========================================
// 2FA VERIFICATION
// ==========================================
const verify2FA = async (req, res) => {
    try {
        const { userId, token, rememberMe } = req.body;
        if (!userId || !token) return res.status(400).json({ success: false, message: 'User ID and verification code are required' });

        const user = await User.findById(userId);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        if (!user.is2FAEnabled || !user.twoFactorSecret) return res.status(400).json({ success: false, message: '2FA is not enabled' });

        const backupCode = user.twoFactorBackupCodes.find(bc => bc.code === token.toUpperCase() && !bc.used);
        if (backupCode) {
            backupCode.used = true;
            await user.save();
        } else {
            const isValid = verifyTOTP(token, user.twoFactorSecret);
            if (!isValid) return res.status(401).json({ success: false, message: 'Invalid verification code.' });
        }

        const jwtToken = generateToken(user._id, rememberMe, user.tokenVersion);

        res.cookie('token', jwtToken, {
            httpOnly: true, secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax', maxAge: rememberMe ? 90 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000
        });

        await logActivity(activityPresets.login(req, user._id, 'success'));

        res.json({
            success: true,
            user: {
                _id: user._id, companyName: user.companyName, email: user.email,
                companyLogo: user.companyLogo, userAvatar: user.userAvatar,
                is2FAEnabled: user.is2FAEnabled, preferredTheme: user.preferredTheme,
                defaultTemplate: user.defaultTemplate, taxId: user.taxId, phone: user.phone,
                billingAddress: user.billingAddress, role: user.role
            }
        });
    } catch (error) {
        console.error('2FA verification error:', error);
        res.status(500).json({ success: false, message: '2FA verification failed' });
    }
};

// ==========================================
// GENERATE 2FA
// ==========================================
const generate2FA = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        if (user.is2FAEnabled) return res.status(400).json({ success: false, message: '2FA is already enabled' });

        const secret = generateSecret();
        user.twoFactorSecret = secret;
        const backupCodes = [];
        for (let i = 0; i < 8; i++) {
            backupCodes.push({ code: crypto.randomBytes(4).toString('hex').toUpperCase(), used: false });
        }
        user.twoFactorBackupCodes = backupCodes;
        await user.save();

        const otpauthUrl = generateOTPAuthURL(user.email, secret);
        const qrCodeImage = await qrcode.toDataURL(otpauthUrl);

        res.json({ success: true, secret, qrCode: qrCodeImage, backupCodes: backupCodes.map(bc => bc.code) });
    } catch (error) {
        console.error('Generate 2FA error:', error);
        res.status(500).json({ success: false, message: 'Failed to generate 2FA setup' });
    }
};

// ==========================================
// ENABLE 2FA
// ==========================================
const enable2FA = async (req, res) => {
    try {
        const { token } = req.body;
        if (!token) return res.status(400).json({ success: false, message: 'Verification code is required' });

        const user = await User.findById(req.user._id);
        if (!user.twoFactorSecret) return res.status(400).json({ success: false, message: 'Please generate 2FA setup first' });
        if (user.is2FAEnabled) return res.status(400).json({ success: false, message: '2FA is already enabled' });

        const isValid = verifyTOTP(token, user.twoFactorSecret);
        if (!isValid) return res.status(400).json({ success: false, message: 'Invalid verification code.' });

        user.is2FAEnabled = true;
        await user.save();

        await logActivity(activityPresets.twoFactorEnabled(req, req.user._id));
        await createNotification({
            userId: req.user._id, type: '2fa_enabled', title: '2FA Enabled',
            message: 'Two-factor authentication has been enabled on your account.', priority: 'high',
            sendEmailNotification: true,
            emailData: {
                to: user.email,
                subject: 'Security Alert: 2FA Enabled on Your LIA Account',
                html: '<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto;padding:20px;"><h2 style="color:#4CAF50;">2FA Enabled</h2><p>Two-factor authentication has been enabled on your LIA account.</p><p><strong>Time:</strong> ' + new Date().toLocaleString() + '</p><p>Your account is now more secure.</p><hr><p style="color:#999;font-size:12px;">LIA Cloud Invoicing Security</p></div>',
            },
        });

        res.json({ success: true, message: 'Two-factor authentication enabled successfully' });
    } catch (error) {
        console.error('Enable 2FA error:', error);
        res.status(500).json({ success: false, message: 'Failed to enable 2FA' });
    }
};

// ==========================================
// DISABLE 2FA
// ==========================================
const disable2FA = async (req, res) => {
    try {
        const { token, password } = req.body;
        if (!token || !password) return res.status(400).json({ success: false, message: 'Verification code and password are required' });

        const user = await User.findById(req.user._id);
        const isMatch = await user.comparePassword(password);
        if (!isMatch) return res.status(401).json({ success: false, message: 'Invalid password' });

        const backupCode = user.twoFactorBackupCodes.find(bc => bc.code === token.toUpperCase() && !bc.used);
        const isValidTOTP = user.twoFactorSecret ? verifyTOTP(token, user.twoFactorSecret) : false;
        if (!backupCode && !isValidTOTP) return res.status(400).json({ success: false, message: 'Invalid verification code' });

        if (backupCode) backupCode.used = true;

        user.is2FAEnabled = false;
        user.twoFactorSecret = null;
        user.twoFactorBackupCodes = [];
        await user.save();

        await logActivity(activityPresets.twoFactorDisabled(req, req.user._id));
        await createNotification({
            userId: req.user._id, type: '2fa_disabled', title: '2FA Disabled',
            message: 'Two-factor authentication has been disabled on your account.', priority: 'urgent',
            sendEmailNotification: true,
            emailData: {
                to: user.email,
                subject: 'Security Alert: 2FA Disabled on Your LIA Account',
                html: '<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto;padding:20px;"><h2 style="color:#F44336;">Security Alert</h2><p>Two-factor authentication has been <strong>disabled</strong> on your LIA account.</p><p><strong>Time:</strong> ' + new Date().toLocaleString() + '</p><p>Your account is now less secure.</p><hr><p style="color:#999;font-size:12px;">LIA Cloud Invoicing Security</p></div>',
            },
        });

        res.json({ success: true, message: 'Two-factor authentication disabled successfully' });
    } catch (error) {
        console.error('Disable 2FA error:', error);
        res.status(500).json({ success: false, message: 'Failed to disable 2FA' });
    }
};

// ==========================================
// CHANGE PASSWORD
// ==========================================
const changePassword = async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (!currentPassword || !newPassword) return res.status(400).json({ success: false, message: 'Both current and new password are required' });
        if (newPassword.length < 6) return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
        if (currentPassword === newPassword) return res.status(400).json({ success: false, message: 'New password must be different from current password' });

        const user = await User.findById(req.user._id);
        const isMatch = await user.comparePassword(currentPassword);
        if (!isMatch) return res.status(401).json({ success: false, message: 'Current password is incorrect' });

        user.password = newPassword;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();

        await logActivity({ userId: req.user._id, action: 'password_changed', description: 'Password changed successfully' });
        await createNotification({
            userId: req.user._id, type: 'password_changed', title: 'Password Changed',
            message: 'Your account password was just changed.', priority: 'urgent',
            sendEmailNotification: true,
            emailData: {
                to: user.email,
                subject: 'Security Alert: Your LIA Password Was Changed',
                html: '<div style="font-family:Arial,sans-serif;max-width:500px;margin:auto;padding:20px;"><h2 style="color:#F44336;">Security Alert</h2><p>Your LIA account password was just changed.</p><p><strong>Time:</strong> ' + new Date().toLocaleString() + '</p><p>If you made this change, you can ignore this email.</p><p>If you did NOT change your password, contact support immediately.</p><hr><p style="color:#999;font-size:12px;">LIA Cloud Invoicing Security</p></div>',
            },
        });

        res.cookie('token', '', { httpOnly: true, expires: new Date(0), secure: process.env.NODE_ENV === 'production', sameSite: 'lax' });

        res.json({ success: true, message: 'Password changed successfully. Please login again.' });
    } catch (error) {
        console.error('Change password error:', error);
        res.status(500).json({ success: false, message: 'Failed to change password' });
    }
};

// ==========================================
// UPDATE PROFILE
// ==========================================
const updateProfile = async (req, res) => {
    try {
        const updates = {};
        const allowedFields = ['companyName', 'taxId', 'phone', 'billingAddress', 'defaultTemplate', 'preferredTheme'];
        allowedFields.forEach(field => {
            if (req.body[field] !== undefined && req.body[field] !== '') {
                if (field === 'billingAddress' && typeof req.body[field] === 'string') {
                    try { updates[field] = JSON.parse(req.body[field]); } catch (e) { updates[field] = req.body[field]; }
                } else {
                    updates[field] = req.body[field];
                }
            }
        });

        if (req.files) {
            if (req.files.companyLogo && req.files.companyLogo[0]) updates.companyLogo = req.files.companyLogo[0].path;
            if (req.files.userAvatar && req.files.userAvatar[0]) updates.userAvatar = req.files.userAvatar[0].path;
        }
        if (req.file) {
            if (req.file.fieldname === 'companyLogo') updates.companyLogo = req.file.path;
            else if (req.file.fieldname === 'userAvatar') updates.userAvatar = req.file.path;
        }

        const user = await User.findByIdAndUpdate(req.user._id, { $set: updates }, { new: true, runValidators: true })
            .select('-password -twoFactorSecret -twoFactorBackupCodes');

        if (!user) return res.status(404).json({ success: false, message: 'User not found' });

        await logActivity(activityPresets.settingsUpdated(req, req.user._id, req.body));
        res.json({ success: true, user });
    } catch (error) {
        console.error('Update profile error:', error);
        res.status(500).json({ success: false, message: 'Profile update failed' });
    }
};

// ==========================================
// GET CURRENT USER
// ==========================================
const getMe = async (req, res) => {
    try {
        const user = await User.findById(req.user._id).select('-password -twoFactorSecret -twoFactorBackupCodes');
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, user });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Server error' });
    }
};

// ==========================================
// LOGOUT
// ==========================================
const logout = async (req, res) => {
    if (req.user) {
        await logActivity(activityPresets.logout(req, req.user._id));
    }
    res.cookie('token', '', { httpOnly: true, expires: new Date(0), secure: process.env.NODE_ENV === 'production', sameSite: 'lax' });
    res.json({ success: true, message: 'Logged out successfully' });
};

// ==========================================
// LOGOUT FROM ALL DEVICES
// ==========================================
const logoutAllDevices = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        user.refreshToken = null;
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        await user.save();

        await logActivity({
            userId: req.user._id, action: 'logout',
            description: 'User logged out from all devices',
            ipAddress: req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || null,
            userAgent: req.headers['user-agent'] || null,
        });

        res.cookie('token', '', { httpOnly: true, expires: new Date(0), secure: process.env.NODE_ENV === 'production', sameSite: 'lax' });
        res.json({ success: true, message: 'Logged out from all devices successfully' });
    } catch (error) {
        console.error('Logout all error:', error);
        res.status(500).json({ success: false, message: 'Failed to logout from all devices' });
    }
};

// ==========================================
// OTP FUNCTIONS
// ==========================================
const sendSignupOTP = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ success: false, message: 'Email is required' });
        const userExists = await User.findOne({ email: email.toLowerCase() });
        if (userExists) return res.status(400).json({ success: false, message: 'An account already exists' });
        await OTP.deleteMany({ email: email.toLowerCase(), type: 'signup' });
        const otp = generateOTP();
        await OTP.create({ email: email.toLowerCase(), otp, type: 'signup', expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
        await sendEmail({ to: email, subject: 'Verify Your LIA Account', html: otpVerificationTemplate(otp, 'signup') });
        console.log('SIGNUP OTP for ' + email + ': ' + otp);
        res.json({ success: true, message: 'Verification code sent.', expiresIn: 600 });
    } catch (error) { res.status(500).json({ success: false, message: 'Failed to send code' }); }
};

const verifySignupOTP = async (req, res) => {
    try {
        const { email, otp, companyName, password, rememberMe } = req.body;
        if (!email || !otp || !companyName || !password) return res.status(400).json({ success: false, message: 'All fields are required' });
        const validOTP = await OTP.findOne({ email: email.toLowerCase(), otp, type: 'signup', isUsed: false, expiresAt: { $gt: new Date() } });
        if (!validOTP) return res.status(400).json({ success: false, message: 'Invalid or expired code' });
        validOTP.isUsed = true; await validOTP.save();
        const user = await User.create({ companyName, email: email.toLowerCase(), password });
        const token = generateToken(user._id, rememberMe, user.tokenVersion);
        res.cookie('token', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: rememberMe ? 90 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000 });
        await logActivity({ userId: user._id, action: 'signup', description: 'Account created via OTP' });
        res.status(201).json({ success: true, user: { _id: user._id, companyName: user.companyName, email: user.email, companyLogo: user.companyLogo, userAvatar: user.userAvatar } });
    } catch (error) { res.status(500).json({ success: false, message: 'Verification failed' }); }
};

const sendLoginOTP = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ success: false, message: 'Email is required' });
        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) return res.status(404).json({ success: false, message: 'No account found' });
        await OTP.deleteMany({ email: email.toLowerCase(), type: 'login' });
        const otp = generateOTP();
        await OTP.create({ email: email.toLowerCase(), otp, type: 'login', expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
        await sendEmail({ to: email, subject: 'Your LIA Login Code', html: otpVerificationTemplate(otp, 'login') });
        console.log('LOGIN OTP for ' + email + ': ' + otp);
        await logActivity({ userId: user._id, action: 'otp_requested', description: 'Login OTP requested' });
        res.json({ success: true, message: 'Verification code sent.', expiresIn: 600 });
    } catch (error) { res.status(500).json({ success: false, message: 'Failed to send code' }); }
};

const verifyLoginOTP = async (req, res) => {
    try {
        const { email, otp, rememberMe } = req.body;
        if (!email || !otp) return res.status(400).json({ success: false, message: 'Email and code are required' });
        const validOTP = await OTP.findOne({ email: email.toLowerCase(), otp, type: 'login', isUsed: false, expiresAt: { $gt: new Date() } });
        if (!validOTP) return res.status(400).json({ success: false, message: 'Invalid or expired code' });
        validOTP.isUsed = true; await validOTP.save();
        const user = await User.findOne({ email: email.toLowerCase() });
        await logActivity(activityPresets.login(req, user._id, 'success'));
        if (user.is2FAEnabled) return res.json({ success: true, require2FA: true, userId: user._id, message: '2FA required' });
        const token = generateToken(user._id, rememberMe, user.tokenVersion);
        res.cookie('token', token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: rememberMe ? 90 * 24 * 60 * 60 * 1000 : 30 * 24 * 60 * 60 * 1000 });
        res.json({ success: true, user: { _id: user._id, companyName: user.companyName, email: user.email, companyLogo: user.companyLogo, userAvatar: user.userAvatar } });
    } catch (error) { res.status(500).json({ success: false, message: 'Verification failed' }); }
};

const sendResetOTP = async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ success: false, message: 'Email is required' });
        const user = await User.findOne({ email: email.toLowerCase() });
        if (!user) return res.status(404).json({ success: false, message: 'No account found' });
        await OTP.deleteMany({ email: email.toLowerCase(), type: 'reset' });
        const otp = generateOTP();
        await OTP.create({ email: email.toLowerCase(), otp, type: 'reset', expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
        await sendEmail({ to: email, subject: 'Reset Your LIA Password', html: otpVerificationTemplate(otp, 'reset') });
        console.log('RESET OTP for ' + email + ': ' + otp);
        res.json({ success: true, message: 'Reset code sent.', expiresIn: 600 });
    } catch (error) { res.status(500).json({ success: false, message: 'Failed to send code' }); }
};

const verifyResetOTP = async (req, res) => {
    try {
        const { email, otp, newPassword } = req.body;
        if (!email || !otp || !newPassword) return res.status(400).json({ success: false, message: 'All fields are required' });
        if (newPassword.length < 6) return res.status(400).json({ success: false, message: 'Password must be 6+ characters' });
        const validOTP = await OTP.findOne({ email: email.toLowerCase(), otp, type: 'reset', isUsed: false, expiresAt: { $gt: new Date() } });
        if (!validOTP) return res.status(400).json({ success: false, message: 'Invalid or expired code' });
        validOTP.isUsed = true; await validOTP.save();
        const user = await User.findOne({ email: email.toLowerCase() });
        user.password = newPassword;
        await user.save();
        await logActivity({ userId: user._id, action: 'password_changed', description: 'Password reset via OTP' });
        res.json({ success: true, message: 'Password reset successful!' });
    } catch (error) { res.status(500).json({ success: false, message: 'Reset failed' }); }
};

const sendSetup2FAOTP = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        const email = req.body.email || user.email;
        await OTP.deleteMany({ email: email.toLowerCase(), type: 'setup-2fa' });
        const otp = generateOTP();
        await OTP.create({ email: email.toLowerCase(), otp, type: 'setup-2fa', expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
        await sendEmail({ to: email, subject: 'Verify 2FA Setup', html: otpVerificationTemplate(otp, 'setup-2fa') });
        console.log('SETUP 2FA OTP for ' + email + ': ' + otp);
        res.json({ success: true, message: 'Code sent.', expiresIn: 600 });
    } catch (error) { res.status(500).json({ success: false, message: 'Failed to send code' }); }
};

const getLoggedDevices = async (req, res) => {
    try {
        // Get activity logs for login events to show logged devices
        const ActivityLog = require('../models/ActivityLog');
        const devices = await ActivityLog.find({
            user: req.user._id,
            action: 'login',
            status: 'success',
        }).sort({ createdAt: -1 }).limit(10);

        const uniqueDevices = [];
        const seenIPs = new Set();

        for (const log of devices) {
            const ip = log.ipAddress || 'Unknown';
            if (!seenIPs.has(ip)) {
                seenIPs.add(ip);
                uniqueDevices.push({
                    id: log._id,
                    ip: ip,
                    userAgent: log.userAgent || 'Unknown Device',
                    location: 'Active',
                    lastActive: log.createdAt,
                    isCurrent: uniqueDevices.length === 0,
                });
            }
        }

        res.json({ devices: uniqueDevices });
    } catch (error) {
        res.status(500).json({ message: 'Failed to fetch devices', error: error.message });
    }
};

const verifySetup2FAOTP = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        const { email, otp } = req.body;
        const targetEmail = email || user.email;
        if (!otp) return res.status(400).json({ success: false, message: 'Code is required' });
        const validOTP = await OTP.findOne({ email: targetEmail.toLowerCase(), otp, type: 'setup-2fa', isUsed: false, expiresAt: { $gt: new Date() } });
        if (!validOTP) return res.status(400).json({ success: false, message: 'Invalid or expired code' });
        validOTP.isUsed = true; await validOTP.save();
        res.json({ success: true, message: 'Email verified' });
    } catch (error) { res.status(500).json({ success: false, message: 'Verification failed' }); }
};

module.exports = {
    signup, login, googleAuth, verify2FA, generate2FA, enable2FA, disable2FA,
    changePassword, updateProfile, getMe, logout, logoutAllDevices,
    sendSignupOTP, verifySignupOTP, sendLoginOTP, verifyLoginOTP,
    sendResetOTP, verifyResetOTP, sendSetup2FAOTP, verifySetup2FAOTP, getLoggedDevices,
};