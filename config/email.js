const { Resend } = require('resend');
const EmailLog = require('../models/EmailLog');

let resend = null;
if (process.env.RESEND_API_KEY) {
  resend = new Resend(process.env.RESEND_API_KEY);
}

const sendEmail = async (options) => {
  const { to, subject, html, attachments, userId, emailType, metadata } = options;
  const from = 'LIA Invoicing <noreply@axionbyte.xyz>';

  if (resend) {
    try {
      const emailData = { from, to, subject, html };
      if (attachments && attachments.length > 0) {
        emailData.attachments = attachments.map(function(att) {
          return { filename: att.filename || 'invoice.pdf', content: att.content };
        });
      }

      const { data, error } = await resend.emails.send(emailData);

      if (userId) {
        await EmailLog.create({
          user: userId,
          to: to,
          from: from,
          subject: subject,
          status: error ? 'failed' : 'sent',
          provider: 'resend',
          providerId: data?.id || null,
          emailType: emailType || 'other',
          errorMessage: error?.message || null,
          metadata: metadata || {},
          invoiceId: metadata?.invoiceId || null,
          clientName: metadata?.clientName || null,
        });
      }

      if (error) {
        console.error('Resend error:', error.message);
        return { success: false, error: error };
      }

      console.log('Email sent to ' + to);
      return { success: true, id: data?.id };
    } catch (err) {
      if (userId) {
        await EmailLog.create({
          user: userId,
          to: to,
          from: from,
          subject: subject,
          status: 'failed',
          provider: 'resend',
          emailType: emailType || 'other',
          errorMessage: err.message,
          metadata: metadata || {},
        });
      }
      console.error('Email failed:', err.message);
      return { success: false, error: err };
    }
  } else {
    if (userId) {
      await EmailLog.create({
        user: userId,
        to: to,
        from: from,
        subject: subject,
        status: 'sent',
        provider: 'dev',
        emailType: emailType || 'other',
        metadata: metadata || {},
      });
    }
    console.log('EMAIL TO:', to, '| SUBJECT:', subject);
    return { success: true, id: 'dev-mode' };
  }
};

module.exports = { sendEmail };