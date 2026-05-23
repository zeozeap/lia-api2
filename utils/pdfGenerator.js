const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const bwipjs = require('bwip-js');

const formatCurrency = (amount) => {
  return '$' + (amount || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

const formatDate = (date) => {
  if (!date) return 'N/A';
  return new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const generateBarcodeBuffer = async (text) => {
  try {
    const png = await bwipjs.toBuffer({
      bcid: 'code128',
      text: text,
      scale: 3,
      height: 10,
      includetext: true,
      textxalign: 'center',
    });
    return png;
  } catch (error) {
    console.error('Barcode generation failed:', error.message);
    return null;
  }
};

const paymentMethodLogos = {
  'PayPal': 'PayPal',
  'Stripe': 'Stripe',
  'UPI': 'UPI',
  'Razorpay': 'Razorpay',
  'Crypto': 'BTC/ETH',
  'Bank Transfer': 'Bank Transfer',
  'Cash': 'Cash',
  'Other': 'Other',
};

const generateInvoicePDFBuffer = async (invoice) => {
  try {
    await invoice.populate('user client');

    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    let page = pdfDoc.addPage([595, 842]);
    const margin = 50;
    const pageWidth = 595;
    let y = 780;
    const lineHeight = 14;

    const drawText = (text, x, yPos, options) => {
      const opts = options || {};
      const size = opts.size || 10;
      const bold = opts.bold || false;
      const color = opts.color || rgb(0, 0, 0);
      const fontToUse = bold ? fontBold : font;
      page.drawText(text, { x, y: yPos, size, font: fontToUse, color });
    };

    const drawRightText = (text, yPos, options) => {
      const opts = options || {};
      const size = opts.size || 10;
      const bold = opts.bold || false;
      const color = opts.color || rgb(0, 0, 0);
      const fontToUse = bold ? fontBold : font;
      const textWidth = fontToUse.widthOfTextAtSize(text, size);
      page.drawText(text, { x: pageWidth - margin - textWidth, y: yPos, size, font: fontToUse, color });
    };

    const drawLine = (yPos) => {
      page.drawLine({
        start: { x: margin, y: yPos },
        end: { x: pageWidth - margin, y: yPos },
        thickness: 1,
        color: rgb(0.85, 0.85, 0.85),
      });
    };

    const drawThickLine = (yPos) => {
      page.drawLine({
        start: { x: margin, y: yPos },
        end: { x: pageWidth - margin, y: yPos },
        thickness: 2,
        color: rgb(0.85, 0.11, 0.38),
      });
    };

    const addNewPage = () => {
      page = pdfDoc.addPage([595, 842]);
      y = 780;
    };

    // Company Name Header
    const companyName = invoice.user?.companyName || 'Company';
    drawText(companyName, margin, y, { size: 20, bold: true, color: rgb(0.85, 0.11, 0.38) });
    y -= 22;

    // INVOICE Title
    drawText('INVOICE', margin, y, { size: 26, bold: true, color: rgb(0.15, 0.15, 0.15) });
    drawRightText('#' + (invoice.invoiceNumber || 'N/A'), y, { size: 14, bold: true, color: rgb(0.85, 0.11, 0.38) });
    y -= 30;

    // Company Address
    const address = invoice.user?.billingAddress || {};
    if (address.street) {
      drawText(address.street, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (address.city) {
      const addrLine = (address.city || '') + ', ' + (address.state || '') + ' ' + (address.zip || '');
      drawText(addrLine, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (address.country) {
      drawText(address.country, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (invoice.user?.email) {
      drawText(invoice.user.email, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (invoice.user?.phone) {
      drawText(invoice.user.phone, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (invoice.user?.taxId) {
      drawText('Tax ID: ' + invoice.user.taxId, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    y -= 10;

    drawLine(y);
    y -= 18;

    // Bill To Section
    drawText('Bill To:', margin, y, { size: 11, bold: true, color: rgb(0.3, 0.3, 0.3) });
    y -= 16;
    drawText(invoice.client?.name || 'Client', margin, y, { size: 12, bold: true, color: rgb(0.1, 0.1, 0.1) });
    y -= 15;

    const clientAddress = invoice.client?.address || {};
    if (clientAddress.street) {
      drawText(clientAddress.street, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (clientAddress.city) {
      const clAddrLine = (clientAddress.city || '') + ', ' + (clientAddress.state || '') + ' ' + (clientAddress.zip || '');
      drawText(clAddrLine, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (invoice.client?.email) {
      drawText(invoice.client.email, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    if (invoice.client?.phone) {
      drawText(invoice.client.phone, margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 12;
    }
    y -= 14;

    // Invoice Meta Info
    drawText('Invoice Date:', margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
    drawText(formatDate(invoice.issueDate), margin + 80, y, { size: 9, bold: true });
    y -= 12;

    drawText('Due Date:', margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
    drawText(formatDate(invoice.dueDate), margin + 80, y, { size: 9, bold: true });
    y -= 12;

    drawText('Payment Terms:', margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
    drawText(invoice.terms || 'Net 30', margin + 80, y, { size: 9, bold: true });
    y -= 12;

    drawText('Status:', margin, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
    const statusText = (invoice.status || 'Draft').toUpperCase();
    const statusColor = statusText === 'PAID' ? rgb(0.18, 0.8, 0.2) : statusText === 'OVERDUE' ? rgb(0.93, 0.2, 0.15) : statusText === 'SENT' ? rgb(0.13, 0.59, 0.95) : rgb(0.4, 0.4, 0.4);
    drawText(statusText, margin + 80, y, { size: 9, bold: true, color: statusColor });
    y -= 20;

    drawThickLine(y);
    y -= 20;

    // Line Items Table Header
    const colDesc = margin;
    const colQty = 340;
    const colRate = 390;
    const colAmount = pageWidth - margin;

    drawText('Description', colDesc, y, { size: 10, bold: true, color: rgb(0.3, 0.3, 0.3) });
    drawRightText('Qty', y, { size: 10, bold: true, color: rgb(0.3, 0.3, 0.3) });
    drawRightText('Rate', y, { size: 10, bold: true, color: rgb(0.3, 0.3, 0.3) });
    drawRightText('Amount', y, { size: 10, bold: true, color: rgb(0.3, 0.3, 0.3) });
    y -= 16;

    drawLine(y);
    y -= 14;

    // Line Items
    const lineItems = invoice?.lineItems || [];
    for (let i = 0; i < lineItems.length; i++) {
      const item = lineItems[i];
      const itemTotal = (item.quantity || 1) * (item.rate || 0);

      if (y < 80) {
        addNewPage();
      }

      drawText(item.description || 'Item', colDesc, y, { size: 10 });
      drawText(String(item.quantity || 1), colQty, y, { size: 10 });
      drawText(formatCurrency(item.rate || 0), colRate, y, { size: 10 });
      drawRightText(formatCurrency(itemTotal), y, { size: 10, bold: true });
      y -= lineHeight;

      if (item.discount > 0) {
        drawText('  Discount: ' + (item.discount || 0) + '%', colDesc + 10, y, { size: 8, color: rgb(0.6, 0.6, 0.6) });
        y -= 10;
      }
      if (item.tax > 0) {
        drawText('  Tax: ' + (item.tax || 0) + '%', colDesc + 10, y, { size: 8, color: rgb(0.6, 0.6, 0.6) });
        y -= 10;
      }
    }

    y -= 8;
    drawLine(y);
    y -= 18;

    // Totals Section
    drawText('Subtotal:', 300, y, { size: 10 });
    drawRightText(formatCurrency(invoice?.subtotal || 0), y, { size: 10 });
    y -= lineHeight;

    if ((invoice?.totalDiscount || 0) > 0) {
      drawText('Total Discount:', 300, y, { size: 10 });
      drawRightText('-' + formatCurrency(invoice?.totalDiscount || 0), y, { size: 10, color: rgb(0.93, 0.2, 0.15) });
      y -= lineHeight;
    }

    if ((invoice?.totalTax || 0) > 0) {
      drawText('Total Tax:', 300, y, { size: 10 });
      drawRightText(formatCurrency(invoice?.totalTax || 0), y, { size: 10 });
      y -= lineHeight;
    }

    y -= 4;
    drawThickLine(y);
    y -= 18;

    drawText('Grand Total:', 300, y, { size: 14, bold: true });
    drawRightText(formatCurrency(invoice?.grandTotal || 0), y, { size: 14, bold: true, color: rgb(0.85, 0.11, 0.38) });
    y -= 30;

    // Payment Information for Paid Invoices
    if (invoice.status === 'Paid' && invoice.paymentMethod) {
      if (y < 150) {
        addNewPage();
      }

      drawThickLine(y);
      y -= 16;

      drawText('PAYMENT INFORMATION', margin, y, { size: 12, bold: true, color: rgb(0.18, 0.8, 0.2) });
      y -= 20;

      drawText('Payment Method:', margin, y, { size: 10, color: rgb(0.4, 0.4, 0.4) });
      const pmLabel = paymentMethodLogos[invoice.paymentMethod] || invoice.paymentMethod;
      drawText(pmLabel, margin + 100, y, { size: 10, bold: true, color: rgb(0.18, 0.8, 0.2) });
      y -= 14;

      if (invoice.paymentTransactionId) {
        drawText('Transaction ID:', margin, y, { size: 10, color: rgb(0.4, 0.4, 0.4) });
        drawText(invoice.paymentTransactionId, margin + 100, y, { size: 9 });
        y -= 14;
      }

      drawText('Paid Date:', margin, y, { size: 10, color: rgb(0.4, 0.4, 0.4) });
      drawText(formatDate(invoice.paidAt || new Date()), margin + 100, y, { size: 10, bold: true });
      y -= 14;

      if (invoice.paymentNote) {
        drawText('Note:', margin, y, { size: 10, color: rgb(0.4, 0.4, 0.4) });
        drawText(invoice.paymentNote, margin + 100, y, { size: 9 });
        y -= 14;
      }

      y -= 16;

      // Generate Barcode
      try {
        const barcodeText = 'INV-' + (invoice.invoiceNumber || '0000') + '-' + (invoice.paymentTransactionId || Date.now().toString(36).toUpperCase());
        const barcodePng = await generateBarcodeBuffer(barcodeText);
        if (barcodePng) {
          const barcodeImage = await pdfDoc.embedPng(barcodePng);
          const barcodeWidth = 220;
          const barcodeHeight = 50;
          const barcodeX = (pageWidth - barcodeWidth) / 2;
          page.drawImage(barcodeImage, {
            x: barcodeX,
            y: y - barcodeHeight,
            width: barcodeWidth,
            height: barcodeHeight,
          });
          y -= barcodeHeight + 10;
          drawText('Transaction Barcode', (pageWidth / 2) - 60, y, { size: 8, color: rgb(0.6, 0.6, 0.6) });
          y -= 20;
        }
      } catch (barcodeErr) {
        console.error('Barcode generation failed:', barcodeErr.message);
      }
    }

    // Notes Section
    if (invoice?.notes) {
      if (y < 80) {
        addNewPage();
      }
      drawThickLine(y);
      y -= 16;
      drawText('Notes:', margin, y, { size: 10, bold: true, color: rgb(0.3, 0.3, 0.3) });
      y -= 16;
      drawText(invoice.notes, margin + 10, y, { size: 9, color: rgb(0.4, 0.4, 0.4) });
      y -= 30;
    }

    // Footer
    if (y < 60) {
      addNewPage();
    }
    drawLine(y);
    y -= 16;

    const footerCenter = pageWidth / 2;
    drawText('Thank you for your business!', footerCenter - 80, y, { size: 9, color: rgb(0.5, 0.5, 0.5) });
    y -= 12;
    drawText('Generated by LIA Cloud Invoicing', footerCenter - 70, y, { size: 8, color: rgb(0.6, 0.6, 0.6) });

    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
  } catch (error) {
    console.error('PDF generation failed:', error.message);
    throw error;
  }
};

module.exports = { generateInvoicePDFBuffer };