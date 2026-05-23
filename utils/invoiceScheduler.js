const cron = require('node-cron');
const Invoice = require('../models/Invoice');
const { notifyClientAboutInvoice } = require('./notificationService');
const { logActivity } = require('./activityLogger');

const processScheduledInvoices = async () => {
  try {
    const now = new Date();

    const scheduledInvoices = await Invoice.find({
      status: 'Scheduled',
      isScheduled: true,
      scheduledSend: { $lte: now },
    }).populate('user client');

    if (scheduledInvoices.length > 0) {
      console.log('Found ' + scheduledInvoices.length + ' scheduled invoices to send');
    }

    for (const invoice of scheduledInvoices) {
      try {
        invoice.status = 'Sent';
        invoice.sentAt = new Date();
        invoice.isScheduled = false;
        await invoice.save();

        await notifyClientAboutInvoice(invoice, 'sent');

        await logActivity({
          userId: invoice.user._id,
          action: 'invoice_sent',
          entity: 'invoice',
          entityId: invoice._id,
          description: 'Scheduled invoice #' + invoice.invoiceNumber + ' sent automatically',
          metadata: { invoiceNumber: invoice.invoiceNumber, scheduled: true },
        });

        console.log('Scheduled invoice #' + invoice.invoiceNumber + ' sent successfully');
      } catch (err) {
        console.error('Failed to send scheduled invoice #' + invoice.invoiceNumber + ':', err.message);
      }
    }
  } catch (error) {
    console.error('AHHHHH Invoice Shceduler err:', error.message);
  }
};

const startInvoiceScheduler = () => {
  cron.schedule('* * * * *', () => {
    processScheduledInvoices();
  });

  console.log('Shecdule Check Has Started Blud T-T');
};

module.exports = { startInvoiceScheduler, processScheduledInvoices };