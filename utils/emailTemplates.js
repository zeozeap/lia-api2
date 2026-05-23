const formatCurrency = (amount) => {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount || 0);
};

const formatDate = (date) => {
  if (!date) return 'N/A';
  return new Date(date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
};

const baseTemplate = (content) => {
  return '<!DOCTYPE html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><style>body{font-family:"Segoe UI",Arial,sans-serif;margin:0;padding:0;background:#F5F5F7}.container{max-width:560px;margin:30px auto;background:#FFFFFF;border-radius:14px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.06)}.header{background:#D81B60;padding:28px 30px;text-align:center}.header h1{color:#FFFFFF;margin:0;font-size:20px;font-weight:700;letter-spacing:2px}.body{padding:30px}.body h2{color:#1A1A1A;margin:0 0 10px;font-size:18px}.body p{color:#555;margin:0 0 16px;font-size:14px;line-height:1.6}.code-box{background:#FFF5F7;border:2px dashed #D81B60;border-radius:10px;padding:20px;text-align:center;margin:20px 0}.code-box .code{font-size:32px;font-weight:800;color:#D81B60;letter-spacing:8px;font-family:"Courier New",monospace}.info-table{width:100%;border-collapse:collapse;margin:16px 0}.info-table td{padding:10px 0;border-bottom:1px solid #EEE;font-size:13px}.info-table td:first-child{color:#888}.info-table td:last-child{text-align:right;color:#1A1A1A;font-weight:600}.total-row td{font-size:18px;font-weight:800;color:#D81B60;border-bottom:2px solid #D81B60;padding-top:12px}.badge{display:inline-block;padding:5px 14px;border-radius:12px;font-size:11px;font-weight:700;text-transform:uppercase}.badge-sent{background:#E3F2FD;color:#1565C0}.badge-paid{background:#E8F5E9;color:#2E7D32}.badge-overdue{background:#FFEBEE;color:#C62828}.note{background:#FFFBF0;border-left:4px solid #FF9800;padding:12px 16px;border-radius:6px;margin:16px 0;font-size:13px;color:#666}.footer{background:#F0F0F0;padding:16px 30px;text-align:center}.footer p{color:#999;font-size:11px;margin:2px 0}</style></head><body><div class="container"><div class="header"><h1>LIA</h1></div><div class="body">' + content + '</div><div class="footer"><p>LIA Cloud Invoicing</p><p>Secure, fast, and professional invoicing platform</p></div></div></body></html>';
};

const otpVerificationTemplate = (otp, type) => {
  var titles = {
    login: 'Sign In Verification',
    signup: 'Verify Your Email',
    reset: 'Password Reset',
    'setup-2fa': '2FA Setup Verification',
  };
  var title = titles[type] || 'Verification Code';
  var content = '<h2>' + title + '</h2><p>Enter the code below to complete your verification:</p><div class="code-box"><div class="code">' + otp + '</div></div><p style="font-size:12px;color:#999;">This code expires in 10 minutes. Do not share it with anyone.</p>';
  return baseTemplate(content);
};

const invoiceSentTemplate = (invoice, clientName, userCompanyName) => {
  var companyName = userCompanyName || 'Company';
  var invoiceNumber = invoice?.invoiceNumber || 'N/A';
  var amount = formatCurrency(invoice?.grandTotal || 0);
  var issueDate = formatDate(invoice?.issueDate);
  var dueDate = formatDate(invoice?.dueDate);
  var terms = invoice?.terms || 'Net 30';
  var notes = invoice?.notes || '';
  var subtotal = formatCurrency(invoice?.subtotal || 0);
  var discount = formatCurrency(invoice?.totalDiscount || 0);
  var tax = formatCurrency(invoice?.totalTax || 0);
  var hasDiscount = (invoice?.totalDiscount || 0) > 0;
  var hasTax = (invoice?.totalTax || 0) > 0;

  var itemsHTML = '';
  var lineItems = invoice?.lineItems || [];
  for (var i = 0; i < lineItems.length; i++) {
    var item = lineItems[i];
    var itemTotal = formatCurrency((item.quantity || 1) * (item.rate || 0));
    itemsHTML += '<tr><td style="padding:8px 0;border-bottom:1px solid #EEE;font-size:13px;">' + (item.description || 'Item') + '<br><span style="font-size:11px;color:#999;">Qty: ' + (item.quantity || 1) + ' x ' + formatCurrency(item.rate || 0) + '</span></td><td style="text-align:right;font-weight:600;font-size:13px;">' + itemTotal + '</td></tr>';
  }

  var discountRow = '';
  if (hasDiscount) {
    discountRow = '<tr><td>Discount</td><td style="color:#F44336;">-' + discount + '</td></tr>';
  }

  var taxRow = '';
  if (hasTax) {
    taxRow = '<tr><td>Tax</td><td>' + tax + '</td></tr>';
  }

  var notesSection = '';
  if (notes) {
    notesSection = '<div class="note"><strong>Notes:</strong> ' + notes + '</div>';
  }

  var itemsTable = '';
  if (lineItems.length > 0) {
    itemsTable = '<p style="font-weight:600;margin-top:16px;">Invoice Items:</p><table style="width:100%;">' + itemsHTML + '</table>';
  }

  var content = '<span class="badge badge-sent">Invoice Sent</span><h2>New Invoice</h2><p>' + companyName + ' has sent you an invoice for <strong>' + amount + '</strong>.</p><table class="info-table"><tr><td>Amount Due</td><td style="font-size:20px;font-weight:800;color:#D81B60;">' + amount + '</td></tr><tr><td>Invoice Number</td><td>#' + invoiceNumber + '</td></tr><tr><td>Issue Date</td><td>' + issueDate + '</td></tr><tr><td>Due Date</td><td>' + dueDate + '</td></tr><tr><td>Payment Terms</td><td>' + terms + '</td></tr></table>' + itemsTable + '<table class="info-table" style="margin-top:8px;"><tr><td>Subtotal</td><td>' + subtotal + '</td></tr>' + discountRow + taxRow + '<tr class="total-row"><td>Total Due</td><td>' + amount + '</td></tr></table>' + notesSection + '<p style="font-size:12px;color:#999;margin-top:16px;">A PDF copy of this invoice is attached to this email.</p>';

  return baseTemplate(content);
};

const paymentReceivedTemplate = (invoice, clientName, userCompanyName) => {
  var companyName = userCompanyName || 'Company';
  var invoiceNumber = invoice?.invoiceNumber || 'N/A';
  var amount = formatCurrency(invoice?.grandTotal || 0);
  var paidDate = formatDate(invoice?.paidAt || new Date());

  var content = '<span class="badge badge-paid">Payment Received</span><h2>Thank You!</h2><p>Your payment of <strong>' + amount + '</strong> for invoice #' + invoiceNumber + ' has been received.</p><table class="info-table"><tr><td>Invoice</td><td>#' + invoiceNumber + '</td></tr><tr><td>Amount Paid</td><td style="font-size:20px;font-weight:800;color:#4CAF50;">' + amount + '</td></tr><tr><td>Payment Date</td><td>' + paidDate + '</td></tr></table><p style="font-size:12px;color:#999;">A receipt has been recorded for your payment.</p>';

  return baseTemplate(content);
};

const overdueReminderTemplate = (invoice, clientName, userCompanyName) => {
  var companyName = userCompanyName || 'Company';
  var invoiceNumber = invoice?.invoiceNumber || 'N/A';
  var amount = formatCurrency(invoice?.grandTotal || 0);
  var dueDate = formatDate(invoice?.dueDate);
  var daysOverdue = invoice?.dueDate ? Math.ceil((new Date() - new Date(invoice.dueDate)) / (1000 * 60 * 60 * 24)) : 0;

  var content = '<span class="badge badge-overdue">Payment Overdue</span><h2>Payment Reminder</h2><p>Invoice #' + invoiceNumber + ' is <strong style="color:#F44336;">' + daysOverdue + ' days overdue</strong>.</p><table class="info-table"><tr><td>Amount Due</td><td style="font-size:20px;font-weight:800;color:#F44336;">' + amount + '</td></tr><tr><td>Due Date</td><td>' + dueDate + '</td></tr></table><div class="note">Please arrange payment at your earliest convenience to avoid any service interruptions.</div>';

  return baseTemplate(content);
};

const welcomeTemplate = (companyName, userCompanyName) => {
  var content = '<h2>Welcome to LIA!</h2><p>Hi <strong>' + (companyName || 'User') + '</strong>, your account is ready.</p><p>Start by adding your company details, creating clients, and sending professional invoices in minutes.</p><div style="background:#F9F9FB;border-radius:8px;padding:16px;margin:16px 0;"><p style="font-weight:600;margin-bottom:8px;">Quick Steps:</p><p style="margin:4px 0;font-size:13px;">1. Complete your profile and upload your logo</p><p style="margin:4px 0;font-size:13px;">2. Add your first client</p><p style="margin:4px 0;font-size:13px;">3. Create and send an invoice</p></div><p style="font-size:12px;color:#999;">No credit card required. Free 30-day trial.</p>';
  return baseTemplate(content);
};

const twoFactorBackupCodesTemplate = (backupCodes, userCompanyName) => {
  var codesHTML = '';
  for (var i = 0; i < backupCodes.length; i++) {
    codesHTML += '<tr><td style="padding:6px 0;border-bottom:1px solid #EEE;font-size:12px;color:#888;">Code ' + (i + 1) + '</td><td style="font-family:monospace;font-weight:600;font-size:14px;text-align:right;">' + backupCodes[i] + '</td></tr>';
  }
  var content = '<h2>2FA Backup Codes</h2><p>Store these codes safely. Each code can only be used once.</p><table style="width:100%;margin:16px 0;">' + codesHTML + '</table><div class="note"><strong>Important:</strong> Keep these in a password manager. Use them if you lose access to your authenticator app.</div>';
  return baseTemplate(content);
};

module.exports = {
  otpVerificationTemplate,
  welcomeTemplate,
  invoiceSentTemplate,
  paymentReceivedTemplate,
  overdueReminderTemplate,
  twoFactorBackupCodesTemplate,
};