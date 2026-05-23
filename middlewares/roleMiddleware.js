// Role-based access control middleware
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Role '${req.user.role}' is not authorized to perform this action`,
      });
    }

    next();
  };
};

// Specific permission checks
const permissions = {
  canManageInvoices: (req, res, next) => {
    if (['admin', 'manager'].includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ success: false, message: 'Insufficient permissions' });
  },
  canDeleteInvoices: (req, res, next) => {
    if (req.user.role === 'admin') {
      return next();
    }
    return res.status(403).json({ success: false, message: 'Only admins can delete invoices' });
  },
  canManageClients: (req, res, next) => {
    if (['admin', 'manager'].includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ success: false, message: 'Insufficient permissions' });
  },
  canManageProducts: (req, res, next) => {
    if (['admin', 'manager'].includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ success: false, message: 'Insufficient permissions' });
  },
  canAccessSettings: (req, res, next) => {
    if (req.user.role === 'admin') {
      return next();
    }
    return res.status(403).json({ success: false, message: 'Only admins can access settings' });
  },
  canViewAnalytics: (req, res, next) => {
    if (['admin', 'manager'].includes(req.user.role)) {
      return next();
    }
    return res.status(403).json({ success: false, message: 'Insufficient permissions' });
  },
};

module.exports = { authorize, permissions };