const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendEmail } = require('../config/email');
const {
  invoiceSentTemplate,
  paymentReceivedTemplate,
  overdueReminderTemplate,
  welcomeTemplate,
  twoFactorBackupCodesTemplate,
} = require('./emailTemplates');
const { generateInvoicePDFBuffer } = require('./pdfGenerator');

const createNotification = async (options) => {
  try {
    const { userId, type, title, message, link, priority, metadata, sendEmailNotification, emailData } = options;
    
    const notification = await Notification.create({
      user: userId,
      type: type,
      title: title,
      message: message,
      link: link || null,
      priority: priority || 'medium',
      metadata: metadata || {},
    });

    if (sendEmailNotification && emailData) {
      const user = await User.findById(userId);
      if (user && user.email) {
        const emailTo = emailData.to || user.email;
        const emailSubject = emailData.subject || title;
        const emailHtml = emailData.html || message;
        
        await sendEmail({
          to: emailTo,
          subject: emailSubject,
          html: emailHtml,
          userId: userId,
          emailType: 'notification',
          metadata: metadata || {},
        });
        
        console.log('Security alert email sent to ' + emailTo + ' - ' + emailSubject);
      }
    }

    return notification;
  } catch (error) {
    console.error('Notification creation failed:', error.message);
    return null;
  }
};

const getUnreadCount = async (userId) => {
  try {
    return await Notification.countDocuments({ user: userId, isRead: false, isArchived: false });
  } catch (error) {
    return 0;
  }
};

const getNotifications = async (userId, options) => {
  try {
    const page = options.page || 1;
    const limit = options.limit || 20;
    const type = options.type || null;
    const unreadOnly = options.unreadOnly || false;
    const query = { user: userId, isArchived: false };
    if (type) query.type = type;
    if (unreadOnly) query.isRead = false;
    const notifications = await Notification.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit);
    const total = await Notification.countDocuments(query);
    const unreadCount = await getUnreadCount(userId);
    return { notifications, total, unreadCount, page, totalPages: Math.ceil(total / limit) };
  } catch (error) {
    return { notifications: [], total: 0, unreadCount: 0, page: 1, totalPages: 0 };
  }
};

const markAsRead = async (notificationId, userId) => {
  try {
    return await Notification.findOneAndUpdate({ _id: notificationId, user: userId }, { isRead: true }, { new: true });
  } catch (error) {
    return null;
  }
};

const markAllAsRead = async (userId) => {
  try {
    return await Notification.updateMany({ user: userId, isRead: false }, { isRead: true });
  } catch (error) {
    return null;
  }
};

const archiveNotification = async (notificationId, userId) => {
  try {
    return await Notification.findOneAndUpdate({ _id: notificationId, user: userId }, { isArchived: true }, { new: true });
  } catch (error) {
    return null;
  }
};

const cleanupOldNotifications = async (daysOld) => {
  try {
    const cutoff = new Date(Date.now() - (daysOld || 90) * 24 * 60 * 60 * 1000);
    return await Notification.deleteMany({ createdAt: { $lt: cutoff }, isRead: true });
  } catch (error) {
    return null;
  }
};

const notifyClientAboutInvoice = async (invoice, type) => {
  try {
    await invoice.populate('client user');
    if (!invoice.client || !invoice.user) return;

    const companyName = invoice.user.companyName || 'Company';
    const clientName = invoice.client.name || 'Client';
    const invoiceNumber = invoice.invoiceNumber || 'N/A';

    const configs = {
      sent: {
        title: 'Invoice #' + invoiceNumber + ' Sent',
        message: 'Invoice sent to ' + clientName,
        notificationType: 'invoice_sent',
        priority: 'medium',
        emailSubject: 'Invoice #' + invoiceNumber + ' from ' + companyName,
        emailHtml: invoiceSentTemplate(invoice, clientName, companyName),
      },
      paid: {
        title: 'Payment Received',
        message: 'Payment received for invoice #' + invoiceNumber,
        notificationType: 'invoice_paid',
        priority: 'high',
        emailSubject: 'Payment Received - Invoice #' + invoiceNumber,
        emailHtml: paymentReceivedTemplate(invoice, clientName, companyName),
      },
      overdue: {
        title: 'Invoice Overdue',
        message: 'Invoice #' + invoiceNumber + ' is overdue',
        notificationType: 'invoice_overdue',
        priority: 'urgent',
        emailSubject: 'Payment Overdue - Invoice #' + invoiceNumber,
        emailHtml: overdueReminderTemplate(invoice, clientName, companyName),
      },
    };

    const config = configs[type];
    if (!config) return;

    await createNotification({
      userId: invoice.user._id,
      type: config.notificationType,
      title: config.title,
      message: config.message,
      link: '/invoices/' + invoice._id,
      priority: config.priority,
      metadata: { invoiceId: invoice._id, invoiceNumber: invoiceNumber },
    });

    if (invoice.client.email) {
      let attachments = [];
      if (type === 'sent') {
        try {
          const pdfBuffer = await generateInvoicePDFBuffer(invoice);
          if (pdfBuffer) {
            attachments.push({
              filename: 'Invoice_' + invoiceNumber + '.pdf',
              content: pdfBuffer.toString('base64'),
            });
          }
        } catch (pdfErr) {
          console.error('PDF generation failed:', pdfErr.message);
        }
      }

      await sendEmail({
        to: invoice.client.email,
        subject: config.emailSubject,
        html: config.emailHtml,
        attachments: attachments,
        userId: invoice.user._id,
        emailType: 'invoice',
        metadata: { invoiceId: invoice._id, invoiceNumber: invoiceNumber, clientName: clientName, amount: invoice.grandTotal },
      });

      console.log('Invoice email sent to ' + invoice.client.email + ' with ' + attachments.length + ' attachment(s)');
    }
  } catch (error) {
    console.error('Client notification failed:', error.message);
  }
};

const notifyUser = async (userId, notificationData, sendEmailToo) => {
  try {
    const user = await User.findById(userId);
    if (!user) return;
    
    await createNotification({
      userId: userId,
      type: notificationData.type || 'system_alert',
      title: notificationData.title || 'Notification',
      message: notificationData.message || '',
      link: notificationData.link || null,
      priority: notificationData.priority || 'medium',
      metadata: notificationData.metadata || {},
    });
    
    if (sendEmailToo && user.email) {
      await sendEmail({
        to: user.email,
        subject: notificationData.emailSubject || notificationData.title || 'LIA Notification',
        html: notificationData.emailHtml || notificationData.message || '',
        userId: userId,
        emailType: 'notification',
      });
    }
  } catch (error) {
    console.error('Notify user failed:', error.message);
  }
};

const sendWelcomeEmail = async (user) => {
  try {
    if (!user || !user.email) return;
    const html = welcomeTemplate(user.companyName || 'User', user.companyName);
    await sendEmail({ to: user.email, subject: 'Welcome to LIA!', html: html, userId: user._id, emailType: 'welcome' });
    await createNotification({
      userId: user._id, type: 'system_alert', title: 'Welcome to LIA!',
      message: 'Your account is ready. Start by adding your company details.', priority: 'medium',
    });
  } catch (error) {
    console.error('Welcome email failed:', error.message);
  }
};

const send2FABackupCodesEmail = async (user, backupCodes) => {
  try {
    if (!user || !user.email) return;
    const html = twoFactorBackupCodesTemplate(backupCodes, user.companyName);
    await sendEmail({ to: user.email, subject: 'LIA 2FA Backup Codes', html: html, userId: user._id, emailType: '2fa' });
  } catch (error) {
    console.error('2FA backup codes email failed:', error.message);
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
  notifyUser,
  sendWelcomeEmail,
  send2FABackupCodesEmail,
};