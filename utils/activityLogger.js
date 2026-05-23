const ActivityLog = require('../models/ActivityLog');

const logActivity = async (data) => {
  try {
    await ActivityLog.create({
      user: data.userId,
      action: data.action,
      entity: data.entity || 'system',
      entityId: data.entityId || null,
      description: data.description,
      ipAddress: data.ipAddress || null,
      userAgent: data.userAgent || null,
      metadata: data.metadata || {},
      status: data.status || 'success',
    });
  } catch (error) {
    console.error('Activity logging failed:', error.message);
  }
};

const getClientIP = (req) => {
  return (
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.connection?.remoteAddress ||
    req.socket?.remoteAddress ||
    req.ip ||
    null
  );
};

const getUserAgent = (req) => {
  return req.headers['user-agent'] || null;
};

const activityPresets = {
  login: (req, userId, status) => ({
    userId: userId,
    action: 'login',
    description: 'User logged in ' + (status === 'success' ? 'successfully' : 'with failure'),
    ipAddress: getClientIP(req),
    userAgent: getUserAgent(req),
    status: status || 'success',
  }),

  logout: (req, userId) => ({
    userId: userId,
    action: 'logout',
    description: 'User logged out',
    ipAddress: getClientIP(req),
    userAgent: getUserAgent(req),
  }),

  invoiceCreated: (req, userId, invoiceId, invoiceNumber) => ({
    userId: userId,
    action: 'invoice_created',
    entity: 'invoice',
    entityId: invoiceId,
    description: 'Invoice #' + invoiceNumber + ' created',
    metadata: { invoiceNumber: invoiceNumber },
  }),

  invoiceSent: (req, userId, invoiceId, invoiceNumber) => ({
    userId: userId,
    action: 'invoice_sent',
    entity: 'invoice',
    entityId: invoiceId,
    description: 'Invoice #' + invoiceNumber + ' sent to client',
    metadata: { invoiceNumber: invoiceNumber },
  }),

  invoicePaid: (req, userId, invoiceId, invoiceNumber, amount) => ({
    userId: userId,
    action: 'invoice_paid',
    entity: 'invoice',
    entityId: invoiceId,
    description: 'Payment received for invoice #' + invoiceNumber,
    metadata: { invoiceNumber: invoiceNumber, amount: amount },
  }),

  clientCreated: (req, userId, clientId, clientName) => ({
    userId: userId,
    action: 'client_created',
    entity: 'client',
    entityId: clientId,
    description: 'Client "' + clientName + '" created',
    metadata: { clientName: clientName },
  }),

  productCreated: (req, userId, productId, productName) => ({
    userId: userId,
    action: 'product_created',
    entity: 'product',
    entityId: productId,
    description: 'Product "' + productName + '" created',
    metadata: { productName: productName },
  }),

  settingsUpdated: (req, userId, changes) => ({
    userId: userId,
    action: 'settings_changed',
    entity: 'settings',
    description: 'Settings updated',
    metadata: { changes: changes },
  }),

  twoFactorEnabled: (req, userId) => ({
    userId: userId,
    action: '2fa_enabled',
    description: 'Two-factor authentication enabled',
  }),

  twoFactorDisabled: (req, userId) => ({
    userId: userId,
    action: '2fa_disabled',
    description: 'Two-factor authentication disabled',
  }),
};

module.exports = { logActivity, getClientIP, getUserAgent, activityPresets };