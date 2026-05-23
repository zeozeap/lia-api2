const Invoice = require('../models/Invoice');
const Client = require('../models/Client');
const { notifyClientAboutInvoice, createNotification } = require('../utils/notificationService');
const { logActivity, activityPresets } = require('../utils/activityLogger');
const ExcelJS = require('exceljs');

const createInvoice = async (req, res) => {
    try {
        const { clientId, lineItems, dueDate, issueDate, notes, terms, isRecurring, recurringInterval } = req.body;
        
        const count = await Invoice.countDocuments({ user: req.user._id });
        const invoiceNumber = 'INV-' + String(count + 1).padStart(4, '0');

        const invoice = await Invoice.create({
            user: req.user._id,
            client: clientId,
            invoiceNumber,
            dueDate,
            issueDate: issueDate || Date.now(),
            lineItems,
            notes,
            terms: terms || 'Net 30',
            isRecurring: isRecurring || false,
            recurringInterval
        });

        await invoice.populate('client', 'name email');
        await invoice.populate('lineItems.product', 'name rate');

        await logActivity(activityPresets.invoiceCreated(req, req.user._id, invoice._id, invoice.invoiceNumber));

        await createNotification({
            userId: req.user._id,
            type: 'invoice_created',
            title: 'Invoice Created',
            message: 'Invoice #' + invoice.invoiceNumber + ' has been created as draft',
            link: '/invoices/' + invoice._id,
            priority: 'low',
            metadata: { invoiceId: invoice._id, invoiceNumber: invoice.invoiceNumber },
        });

        res.status(201).json(invoice);
    } catch (error) {
        res.status(400).json({ message: 'Invalid invoice data', error: error.message });
    }
};

const getInvoices = async (req, res) => {
    try {
        const { status, clientId, startDate, endDate, search } = req.query;
        let filter = { user: req.user._id };
        
        if (status && status !== 'All') filter.status = status;
        if (clientId) filter.client = clientId;
        if (startDate || endDate) {
            filter.createdAt = {};
            if (startDate) filter.createdAt.$gte = new Date(startDate);
            if (endDate) filter.createdAt.$lte = new Date(endDate);
        }
        if (search) {
            filter.$or = [{ invoiceNumber: { $regex: search, $options: 'i' } }];
        }

        const invoices = await Invoice.find(filter)
            .populate('client', 'name email company')
            .populate('lineItems.product', 'name rate')
            .sort({ createdAt: -1 });
            
        res.json(invoices);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

const getInvoice = async (req, res) => {
    try {
        const invoice = await Invoice.findOne({ _id: req.params.id, user: req.user._id })
            .populate('client', 'name email phone address')
            .populate('lineItems.product', 'name rate description');
        
        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }
        res.json(invoice);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

const updateInvoice = async (req, res) => {
    try {
        const invoice = await Invoice.findOneAndUpdate(
            { _id: req.params.id, user: req.user._id },
            { $set: req.body },
            { new: true, runValidators: true }
        ).populate('client', 'name email');

        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }

        await logActivity({
            userId: req.user._id,
            action: 'invoice_updated',
            entity: 'invoice',
            entityId: invoice._id,
            description: 'Invoice #' + invoice.invoiceNumber + ' updated',
            metadata: { invoiceNumber: invoice.invoiceNumber },
        });

        res.json(invoice);
    } catch (error) {
        res.status(400).json({ message: 'Invalid invoice data', error: error.message });
    }
};

const updateInvoiceStatus = async (req, res) => {
    try {
        const { status } = req.body;
        
        if (!['Draft', 'Scheduled', 'Sent', 'Paid', 'Overdue', 'Cancelled'].includes(status)) {
            return res.status(400).json({ message: 'Invalid status value' });
        }

        const invoice = await Invoice.findOneAndUpdate(
            { _id: req.params.id, user: req.user._id },
            { status },
            { new: true, runValidators: true }
        ).populate('client', 'name email');

        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }

        if (status === 'Sent') {
            invoice.sentAt = new Date();
            invoice.isScheduled = false;
            await invoice.save();
            await logActivity(activityPresets.invoiceSent(req, req.user._id, invoice._id, invoice.invoiceNumber));
            await notifyClientAboutInvoice(invoice, 'sent');
        } else if (status === 'Paid') {
            await logActivity(activityPresets.invoicePaid(req, req.user._id, invoice._id, invoice.invoiceNumber, invoice.grandTotal));
            await notifyClientAboutInvoice(invoice, 'paid');
            invoice.paidAt = new Date();
            await invoice.save();
        } else if (status === 'Overdue') {
            await notifyClientAboutInvoice(invoice, 'overdue');
        } else if (status === 'Cancelled') {
            invoice.isScheduled = false;
            await invoice.save();
            await logActivity({
                userId: req.user._id,
                action: 'invoice_cancelled',
                entity: 'invoice',
                entityId: invoice._id,
                description: 'Invoice #' + invoice.invoiceNumber + ' cancelled',
                metadata: { invoiceNumber: invoice.invoiceNumber },
            });
        }

        res.json(invoice);
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

const deleteInvoice = async (req, res) => {
    try {
        const invoice = await Invoice.findOneAndDelete({ _id: req.params.id, user: req.user._id });
        
        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }

        await logActivity({
            userId: req.user._id,
            action: 'invoice_deleted',
            entity: 'invoice',
            entityId: invoice._id,
            description: 'Invoice #' + invoice.invoiceNumber + ' deleted',
            metadata: { invoiceNumber: invoice.invoiceNumber },
        });

        res.json({ message: 'Invoice deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

const getInvoiceStats = async (req, res) => {
    try {
        const stats = await Invoice.aggregate([
            { $match: { user: req.user._id } },
            {
                $group: {
                    _id: '$status',
                    count: { $sum: 1 },
                    totalValue: { $sum: '$grandTotal' }
                }
            }
        ]);

        const totalInvoices = await Invoice.countDocuments({ user: req.user._id });
        const totalRevenue = await Invoice.aggregate([
            { $match: { user: req.user._id, status: 'Paid' } },
            { $group: { _id: null, total: { $sum: '$grandTotal' } } }
        ]);

        res.json({
            stats,
            totalInvoices,
            totalRevenue: totalRevenue[0]?.total || 0
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

const scheduleInvoice = async (req, res) => {
    try {
        const { scheduledDate, scheduledTime } = req.body;
        
        if (!scheduledDate || !scheduledTime) {
            return res.status(400).json({ message: 'Schedule date and time are required' });
        }

        const scheduleDateTime = new Date(scheduledDate + 'T' + scheduledTime);
        
        if (scheduleDateTime <= new Date()) {
            return res.status(400).json({ message: 'Schedule time must be in the future' });
        }

        const invoice = await Invoice.findOneAndUpdate(
            { _id: req.params.id, user: req.user._id },
            {
                status: 'Scheduled',
                isScheduled: true,
                scheduledSend: scheduleDateTime,
            },
            { new: true, runValidators: true }
        ).populate('client', 'name email');

        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }

        await logActivity({
            userId: req.user._id,
            action: 'invoice_updated',
            entity: 'invoice',
            entityId: invoice._id,
            description: 'Invoice #' + invoice.invoiceNumber + ' scheduled for ' + scheduleDateTime.toLocaleString(),
            metadata: { invoiceNumber: invoice.invoiceNumber, scheduledDate: scheduleDateTime },
        });

        await createNotification({
            userId: req.user._id,
            type: 'system_alert',
            title: 'Invoice Scheduled',
            message: 'Invoice #' + invoice.invoiceNumber + ' will be sent on ' + scheduleDateTime.toLocaleString(),
            link: '/invoices/' + invoice._id,
            priority: 'medium',
            metadata: { invoiceId: invoice._id, invoiceNumber: invoice.invoiceNumber },
        });

        res.json(invoice);
    } catch (error) {
        res.status(500).json({ message: 'Failed to schedule invoice', error: error.message });
    }
};

const cancelSchedule = async (req, res) => {
    try {
        const invoice = await Invoice.findOneAndUpdate(
            { _id: req.params.id, user: req.user._id },
            { status: 'Draft', isScheduled: false, scheduledSend: null },
            { new: true }
        ).populate('client', 'name email');

        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }

        await logActivity({
            userId: req.user._id,
            action: 'invoice_updated',
            entity: 'invoice',
            entityId: invoice._id,
            description: 'Schedule cancelled for invoice #' + invoice.invoiceNumber,
        });

        res.json(invoice);
    } catch (error) {
        res.status(500).json({ message: 'Failed to cancel schedule', error: error.message });
    }
};

const exportInvoicesExcel = async (req, res) => {
    try {
        const { status, clientId, startDate, endDate } = req.query;
        let filter = { user: req.user._id };
        
        if (status && status !== 'All') filter.status = status;
        if (clientId) filter.client = clientId;
        if (startDate || endDate) {
            filter.createdAt = {};
            if (startDate) filter.createdAt.$gte = new Date(startDate);
            if (endDate) filter.createdAt.$lte = new Date(endDate);
        }

        const invoices = await Invoice.find(filter)
            .populate('client', 'name email')
            .sort({ createdAt: -1 });

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Invoices');

        // Style the header
        worksheet.columns = [
            { header: 'Invoice #', key: 'invoiceNumber', width: 16 },
            { header: 'Client Name', key: 'clientName', width: 25 },
            { header: 'Client Email', key: 'clientEmail', width: 30 },
            { header: 'Issue Date', key: 'issueDate', width: 15 },
            { header: 'Due Date', key: 'dueDate', width: 15 },
            { header: 'Status', key: 'status', width: 14 },
            { header: 'Subtotal', key: 'subtotal', width: 14 },
            { header: 'Tax', key: 'tax', width: 12 },
            { header: 'Discount', key: 'discount', width: 12 },
            { header: 'Grand Total', key: 'grandTotal', width: 14 },
            { header: 'Payment Method', key: 'paymentMethod', width: 18 },
            { header: 'Transaction ID', key: 'transactionId', width: 20 },
            { header: 'Notes', key: 'notes', width: 30 },
        ];

        // Style header row
        const headerRow = worksheet.getRow(1);
        headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
        headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD81B60' } };
        headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
        headerRow.height = 22;

        // Add data rows
        invoices.forEach(inv => {
            worksheet.addRow({
                invoiceNumber: inv.invoiceNumber || '',
                clientName: inv.client?.name || '',
                clientEmail: inv.client?.email || '',
                issueDate: inv.issueDate ? new Date(inv.issueDate).toLocaleDateString() : '',
                dueDate: inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : '',
                status: inv.status || '',
                subtotal: inv.subtotal || 0,
                tax: inv.totalTax || 0,
                discount: inv.totalDiscount || 0,
                grandTotal: inv.grandTotal || 0,
                paymentMethod: inv.paymentMethod || '',
                transactionId: inv.paymentTransactionId || '',
                notes: inv.notes || '',
            });
        });

        // Style data rows
        worksheet.eachRow((row, rowNumber) => {
            if (rowNumber > 1) {
                row.eachCell((cell) => {
                    cell.alignment = { vertical: 'middle' };
                    cell.border = {
                        bottom: { style: 'thin', color: { argb: 'FFE0E0E0' } },
                    };
                });
                // Alternate row colors
                if (rowNumber % 2 === 0) {
                    row.eachCell((cell) => {
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE4EC' } };
                    });
                }
            }
        });

        // Style number columns
        const numberColumns = [7, 8, 9, 10];
        worksheet.eachRow((row, rowNumber) => {
            if (rowNumber > 1) {
                numberColumns.forEach(col => {
                    const cell = row.getCell(col);
                    cell.numFmt = '$#,##0.00';
                });
            }
        });

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=invoices_export_' + new Date().toISOString().split('T')[0] + '.xlsx');

        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        res.status(500).json({ message: 'Excel export failed', error: error.message });
    }
};

const exportInvoicesCSV = async (req, res) => {
    try {
        const { status, clientId, startDate, endDate } = req.query;
        let filter = { user: req.user._id };
        
        if (status && status !== 'All') filter.status = status;
        if (clientId) filter.client = clientId;
        if (startDate || endDate) {
            filter.createdAt = {};
            if (startDate) filter.createdAt.$gte = new Date(startDate);
            if (endDate) filter.createdAt.$lte = new Date(endDate);
        }

        const invoices = await Invoice.find(filter)
            .populate('client', 'name email')
            .sort({ createdAt: -1 });

        const headers = ['Invoice Number', 'Client Name', 'Client Email', 'Issue Date', 'Due Date', 'Status', 'Subtotal', 'Tax', 'Discount', 'Grand Total', 'Payment Method', 'Transaction ID', 'Notes'];
        
        let csv = headers.join(',') + '\n';
        
        invoices.forEach(inv => {
            const row = [
                '"' + (inv.invoiceNumber || '') + '"',
                '"' + (inv.client?.name || '') + '"',
                '"' + (inv.client?.email || '') + '"',
                '"' + (inv.issueDate ? new Date(inv.issueDate).toLocaleDateString() : '') + '"',
                '"' + (inv.dueDate ? new Date(inv.dueDate).toLocaleDateString() : '') + '"',
                '"' + (inv.status || '') + '"',
                (inv.subtotal || 0).toFixed(2),
                (inv.totalTax || 0).toFixed(2),
                (inv.totalDiscount || 0).toFixed(2),
                (inv.grandTotal || 0).toFixed(2),
                '"' + (inv.paymentMethod || '') + '"',
                '"' + (inv.paymentTransactionId || '') + '"',
                '"' + (inv.notes || '').replace(/"/g, '""') + '"',
            ];
            csv += row.join(',') + '\n';
        });

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=invoices_export_' + new Date().toISOString().split('T')[0] + '.csv');
        res.send(csv);
    } catch (error) {
        res.status(500).json({ message: 'Export failed', error: error.message });
    }
};

const exportClientsCSV = async (req, res) => {
    try {
        const clients = await Client.find({ user: req.user._id }).sort({ name: 1 });

        const headers = ['Name', 'Email', 'Phone', 'Company', 'Street', 'City', 'State', 'ZIP', 'Country', 'Total Revenue', 'Invoice Count'];
        let csv = headers.join(',') + '\n';
        
        clients.forEach(c => {
            const row = [
                '"' + (c.name || '') + '"',
                '"' + (c.email || '') + '"',
                '"' + (c.phone || '') + '"',
                '"' + (c.company || '') + '"',
                '"' + (c.address?.street || '') + '"',
                '"' + (c.address?.city || '') + '"',
                '"' + (c.address?.state || '') + '"',
                '"' + (c.address?.zip || '') + '"',
                '"' + (c.address?.country || '') + '"',
                (c.totalRevenue || 0).toFixed(2),
                (c.invoiceCount || 0),
            ];
            csv += row.join(',') + '\n';
        });

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=clients_export_' + new Date().toISOString().split('T')[0] + '.csv');
        res.send(csv);
    } catch (error) {
        res.status(500).json({ message: 'Export failed', error: error.message });
    }
};

const bulkDeleteInvoices = async (req, res) => {
    try {
        const { invoiceIds } = req.body;
        if (!invoiceIds || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
            return res.status(400).json({ message: 'Please select invoices to delete' });
        }

        const result = await Invoice.deleteMany({
            _id: { $in: invoiceIds },
            user: req.user._id,
        });

        await logActivity({
            userId: req.user._id,
            action: 'invoice_deleted',
            description: 'Bulk deleted ' + result.deletedCount + ' invoices',
            metadata: { count: result.deletedCount },
        });

        res.json({ message: result.deletedCount + ' invoices deleted successfully', count: result.deletedCount });
    } catch (error) {
        res.status(500).json({ message: 'Bulk delete failed', error: error.message });
    }
};

const bulkSendInvoices = async (req, res) => {
    try {
        const { invoiceIds } = req.body;
        if (!invoiceIds || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
            return res.status(400).json({ message: 'Please select invoices to send' });
        }

        let sentCount = 0;
        for (const id of invoiceIds) {
            const invoice = await Invoice.findOneAndUpdate(
                { _id: id, user: req.user._id, status: 'Draft' },
                { status: 'Sent', sentAt: new Date() },
                { new: true }
            ).populate('client user');
            
            if (invoice) {
                await notifyClientAboutInvoice(invoice, 'sent');
                sentCount++;
            }
        }

        await logActivity({
            userId: req.user._id,
            action: 'invoice_sent',
            description: 'Bulk sent ' + sentCount + ' invoices',
            metadata: { count: sentCount },
        });

        res.json({ message: sentCount + ' invoices sent successfully', count: sentCount });
    } catch (error) {
        res.status(500).json({ message: 'Bulk send failed', error: error.message });
    }
};

const bulkMarkAsPaid = async (req, res) => {
    try {
        const { invoiceIds } = req.body;
        if (!invoiceIds || !Array.isArray(invoiceIds) || invoiceIds.length === 0) {
            return res.status(400).json({ message: 'Please select invoices' });
        }

        let paidCount = 0;
        for (const id of invoiceIds) {
            const invoice = await Invoice.findOneAndUpdate(
                { _id: id, user: req.user._id, status: 'Sent' },
                { status: 'Paid', paidAt: new Date() },
                { new: true }
            );
            if (invoice) paidCount++;
        }

        await logActivity({
            userId: req.user._id,
            action: 'invoice_paid',
            description: 'Bulk marked ' + paidCount + ' invoices as paid',
            metadata: { count: paidCount },
        });

        res.json({ message: paidCount + ' invoices marked as paid', count: paidCount });
    } catch (error) {
        res.status(500).json({ message: 'Bulk operation failed', error: error.message });
    }
};

module.exports = {
    createInvoice,
    getInvoices,
    getInvoice,
    updateInvoice,
    updateInvoiceStatus,
    deleteInvoice,
    getInvoiceStats,
    scheduleInvoice,
    cancelSchedule,
    exportInvoicesCSV,
    exportClientsCSV,
    bulkDeleteInvoices,
    bulkSendInvoices,
    bulkMarkAsPaid,
    exportInvoicesExcel,
};