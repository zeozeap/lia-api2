const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendEmail } = require('../config/email');
const {
  invoiceSentTemplate,
  paymentReceivedTemplate,
  overdueReminderTemplate,
} = require('./emailTemplates');

// Create notification
const createNotification = async ({
  userId,
  type,
  title,
  message,
  link = null,
  priority = 'medium',
  metadata = {},
  sendEmailNotification = false,
  emailData = null,
}) => {
  try {
    const notification = await Notification.create({
      user: userId,
      type,
      title,
      message,
      link,
      priority,
      metadata,
    });

    if (sendEmailNotification && emailData) {
      const user = await User.findById(userId);
      await sendEmail({
        to: emailData.to || user?.email,
        subject: emailData.subject || title,
        html: emailData.html || message,
      });
    }

    return notification;
  } catch (error) {
    console.error('Notification creation failed:', error);
    return null;
  }
};

// Get unread count
const getUnreadCount = async (userId) => {
  return await Notification.countDocuments({ user: userId, isRead: false, isArchived: false });
};

// Get notifications
const getNotifications = async (userId, { page = 1, limit = 20, type = null, unreadOnly = false }) => {
  const query = { user: userId, isArchived: false };
  if (type) query.type = type;
  if (unreadOnly) query.isRead = false;

  const notifications = await Notification.find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  const total = await Notification.countDocuments(query);
  const unreadCount = await getUnreadCount(userId);

  return { notifications, total, unreadCount, page, totalPages: Math.ceil(total / limit) };
};

// Mark as read
const markAsRead = async (notificationId, userId) => {
  return await Notification.findOneAndUpdate(
    { _id: notificationId, user: userId },
    { isRead: true },
    { new: true }
  );
};

// Mark all as read
const markAllAsRead = async (userId) => {
  return await Notification.updateMany(
    { user: userId, isRead: false },
    { isRead: true }
  );
};

// Archive notification
const archiveNotification = async (notificationId, userId) => {
  return await Notification.findOneAndUpdate(
    { _id: notificationId, user: userId },
    { isArchived: true },
    { new: true }
  );
};

// Delete old notifications (cron job)
const cleanupOldNotifications = async (daysOld = 90) => {
  const cutoff = new Date(Date.now() - daysOld * 24 * 60 * 60 * 1000);
  return await Notification.deleteMany({ createdAt: { $lt: cutoff }, isRead: true });
};

// Send invoice notification to client
const notifyClientAboutInvoice = async (invoice, type) => {
  try {
    await invoice.populate('client user');

    const templates = {
      sent: {
        title: `Invoice #${invoice.invoiceNumber} Sent`,
        message: `Invoice #${invoice.invoiceNumber} has been sent to ${invoice.client?.name}`,
        type: 'invoice_sent',
        priority: 'medium',
        emailHtml: invoiceSentTemplate(invoice, invoice.client?.name, invoice.user?.companyName),
        emailSubject: `New Invoice #${invoice.invoiceNumber} from ${invoice.user?.companyName}`,
        clientEmail: invoice.client?.email,
      },
      paid: {
        title: `Payment Received for Invoice #${invoice.invoiceNumber}`,
        message: `Payment of $${invoice.grandTotal?.toFixed(2)} received for invoice #${invoice.invoiceNumber}`,
        type: 'invoice_paid',
        priority: 'high',
        emailHtml: paymentReceivedTemplate(invoice, invoice.client?.name, invoice.user?.companyName),
        emailSubject: `Payment Received - Invoice #${invoice.invoiceNumber}`,
        clientEmail: invoice.client?.email,
      },
      overdue: {
        title: `Invoice #${invoice.invoiceNumber} is Overdue`,
        message: `Invoice #${invoice.invoiceNumber} for ${invoice.client?.name} is now overdue`,
        type: 'invoice_overdue',
        priority: 'urgent',
        emailHtml: overdueReminderTemplate(invoice, invoice.client?.name, invoice.user?.companyName),
        emailSubject: `Payment Overdue - Invoice #${invoice.invoiceNumber}`,
        clientEmail: invoice.client?.email,
      },
    };

    const config = templates[type];
    if (!config) return;

    await createNotification({
      userId: invoice.user._id,
      type: config.type,
      title: config.title,
      message: config.message,
      link: `/invoices/${invoice._id}`,
      priority: config.priority,
      metadata: { invoiceId: invoice._id, invoiceNumber: invoice.invoiceNumber },
    });

    if (config.clientEmail) {
      await sendEmail({
        to: config.clientEmail,
        subject: config.emailSubject,
        html: config.emailHtml,
      });
    }
  } catch (error) {
    console.error('Client notification failed:', error);
  }
};

module.exports = {
  createNotification,
  getUnreadCount,
  getNotifications,
  markAsRead,
  markAllAsRead,
  archiveNotification,
  cleanupOldNotifications,
  notifyClientAboutInvoice,
};