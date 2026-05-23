const express = require('express');
const router = express.Router();
const {
    signup, login, googleAuth, verify2FA, generate2FA, enable2FA, disable2FA,
    changePassword, updateProfile, getMe, logout, logoutAllDevices,
    sendSignupOTP, verifySignupOTP, sendLoginOTP, verifyLoginOTP,
    sendResetOTP, verifyResetOTP, sendSetup2FAOTP, verifySetup2FAOTP,
} = require('../controllers/authController');
const { protect } = require('../middlewares/authMiddleware');
const { upload } = require('../middlewares/uploadMiddleware');
const { getLoggedDevices } = require('../controllers/authController');

router.post('/signup', signup);
router.post('/login', login);
router.post('/google', googleAuth);
router.post('/verify-2fa', verify2FA);
router.get('/generate-2fa', protect, generate2FA);
router.post('/enable-2fa', protect, enable2FA);
router.post('/disable-2fa', protect, disable2FA);
router.post('/change-password', protect, changePassword);
router.get('/me', protect, getMe);
router.post('/logout', protect, logout);
router.post('/logout-all', protect, logoutAllDevices);
router.put('/profile', protect, upload.fields([{ name: 'companyLogo', maxCount: 1 }, { name: 'userAvatar', maxCount: 1 }]), updateProfile);
router.post('/send-signup-otp', sendSignupOTP);
router.post('/verify-signup-otp', verifySignupOTP);
router.post('/send-login-otp', sendLoginOTP);
router.post('/verify-login-otp', verifyLoginOTP);
router.post('/send-reset-otp', sendResetOTP);
router.post('/verify-reset-otp', verifyResetOTP);
router.post('/send-setup-2fa-otp', protect, sendSetup2FAOTP);
router.post('/verify-setup-2fa-otp', protect, verifySetup2FAOTP);
router.get('/devices', protect, getLoggedDevices);

module.exports = router;