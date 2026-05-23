const crypto = require('crypto');

/**
 * Generate a secure random TOTP secret (Base32 encoded)
 * @returns {string} - Base32 secret string
 */
function generateSecret() {
    const randomBytes = crypto.randomBytes(20);
    return base32Encode(randomBytes);
}

/**
 * Generate a TOTP token based on secret and current time
 * @param {string} secret - Base32 encoded secret
 * @returns {string} - 6-digit TOTP token
 */
function generateTOTP(secret) {
    const decodedSecret = base32Decode(secret);
    const counter = Math.floor(Date.now() / 30000); // 30-second window
    return hotp(decodedSecret, counter);
}

/**
 * Verify a TOTP token
 * @param {string} token - The token to verify
 * @param {string} secret - The Base32 encoded secret
 * @param {number} window - How many time steps to check before and after (default 1 = ±30 seconds)
 * @returns {boolean} - Whether the token is valid
 */
function verifyTOTP(token, secret, window = 1) {
    const decodedSecret = base32Decode(secret);
    const counter = Math.floor(Date.now() / 30000);
    
    // Check tokens from (counter - window) to (counter + window)
    for (let i = -window; i <= window; i++) {
        const calculatedToken = hotp(decodedSecret, counter + i);
        if (calculatedToken === token) {
            return true;
        }
    }
    return false;
}

/**
 * Generate HOTP (HMAC-based One-Time Password)
 * @param {Buffer} secret - Decoded secret
 * @param {number} counter - Counter value
 * @returns {string} - 6-digit token
 */
function hotp(secret, counter) {
    // Convert counter to buffer (8 bytes, big-endian)
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigInt64BE(BigInt(counter), 0);
    
    // Create HMAC-SHA1
    const hmac = crypto.createHmac('sha1', secret);
    hmac.update(counterBuffer);
    const hmacResult = hmac.digest();
    
    // Dynamic truncation
    const offset = hmacResult[hmacResult.length - 1] & 0x0F;
    const binary = 
        ((hmacResult[offset] & 0x7F) << 24) |
        ((hmacResult[offset + 1] & 0xFF) << 16) |
        ((hmacResult[offset + 2] & 0xFF) << 8) |
        (hmacResult[offset + 3] & 0xFF);
    
    // Generate 6-digit code
    const otp = binary % 1000000;
    return otp.toString().padStart(6, '0');
}

/**
 * Base32 Encode
 * @param {Buffer} buffer 
 * @returns {string}
 */
function base32Encode(buffer) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let bits = 0;
    let value = 0;
    let output = '';
    
    for (let i = 0; i < buffer.length; i++) {
        value = (value << 8) | buffer[i];
        bits += 8;
        
        while (bits >= 5) {
            output += alphabet[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    
    if (bits > 0) {
        output += alphabet[(value << (5 - bits)) & 31];
    }
    
    return output;
}

/**
 * Base32 Decode
 * @param {string} input 
 * @returns {Buffer}
 */
function base32Decode(input) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    input = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
    
    let bits = 0;
    let value = 0;
    const output = [];
    
    for (let i = 0; i < input.length; i++) {
        value = (value << 5) | alphabet.indexOf(input[i]);
        bits += 5;
        
        if (bits >= 8) {
            output.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }
    
    return Buffer.from(output);
}

/**
 * Generate OTP Auth URL for QR code
 * @param {string} email 
 * @param {string} secret 
 * @param {string} issuer 
 * @returns {string}
 */
function generateOTPAuthURL(email, secret, issuer = 'LIA-Invoicing') {
    const encodedIssuer = encodeURIComponent(issuer);
    const encodedEmail = encodeURIComponent(email);
    return `otpauth://totp/${encodedIssuer}:${encodedEmail}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

module.exports = {
    generateSecret,
    generateTOTP,
    verifyTOTP,
    generateOTPAuthURL
};