const cron = require('node-cron');
const nodemailer = require('nodemailer');
const Invoice = require('../models/Invoice');
const User = require('../models/User');

// Configure Nodemailer transporter
const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: process.env.SMTP_PORT,
    secure: false,
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

// Send payment reminder email
const sendPaymentReminder = async (invoice) => {
    try {
        const user = await User.findById(invoice.user);
        await invoice.populate('client', 'name email');

        const mailOptions = {
            from: `"LIA Invoicing" <${process.env.SMTP_USER}>`,
            to: invoice.client.email,
            subject: `Payment Reminder: Invoice #${invoice.invoiceNumber}`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto;">
                    <h2 style="color: #D81B60;">Invoice Payment Reminder</h2>
                    <p>Dear ${invoice.client.name},</p>
                    <p>This is a reminder that payment for invoice <strong>#${invoice.invoiceNumber}</strong> is due on <strong>${new Date(invoice.dueDate).toLocaleDateString()}</strong>.</p>
                    <div style="background: #FFF5F7; padding: 20px; margin: 20px 0; border-left: 4px solid #D81B60;">
                        <p><strong>Amount Due:</strong> $${invoice.grandTotal.toFixed(2)}</p>
                        <p><strong>Status:</strong> ${invoice.status}</p>
                    </div>
                    <p>Please make payment at your earliest convenience.</p>
                    <p>Thank you,<br>${user.companyName}</p>
                </div>
            `
        };

        await transporter.sendMail(mailOptions);
        console.log(`Payment reminder sent for invoice #${invoice.invoiceNumber}`);
    } catch (error) {
        console.error('Error sending payment reminder:', error);
    }
};

// Check for overdue invoices
const checkOverdueInvoices = async () => {
    try {
        const today = new Date();
        
        // Find invoices that are past due date and still 'Sent'
        const overdueInvoices = await Invoice.find({
            status: 'Sent',
            dueDate: { $lt: today }
        });

        // Update status to 'Overdue' and send reminders
        for (let invoice of overdueInvoices) {
            invoice.status = 'Overdue';
            await invoice.save();
            await sendPaymentReminder(invoice);
        }

        console.log(`Updated ${overdueInvoices.length} invoices to overdue`);
    } catch (error) {
        console.error('Error checking overdue invoices:', error);
    }
};

// Generate recurring invoices
const generateRecurringInvoices = async () => {
    try {
        const today = new Date();
        
        const recurringInvoices = await Invoice.find({
            isRecurring: true,
            status: { $in: ['Sent', 'Paid'] },
            dueDate: { $lte: today }
        });

        for (let inv of recurringInvoices) {
            // Clone the invoice for the next period
            const newInvoiceData = inv.toObject();
            delete newInvoiceData._id;
            delete newInvoiceData.invoiceNumber;
            delete newInvoiceData.createdAt;
            delete newInvoiceData.updatedAt;
            delete newInvoiceData.__v;
            
            const count = await Invoice.countDocuments({ user: inv.user });
            newInvoiceData.invoiceNumber = `INV-${String(count + 1).padStart(4, '0')}`;
            newInvoiceData.status = 'Draft';
            newInvoiceData.issueDate = today;
            
            // Calculate next due date based on interval
            let nextDate = new Date(inv.dueDate);
            switch(inv.recurringInterval) {
                case 'weekly':
                    nextDate.setDate(nextDate.getDate() + 7);
                    break;
                case 'monthly':
                    nextDate.setMonth(nextDate.getMonth() + 1);
                    break;
                case 'yearly':
                    nextDate.setFullYear(nextDate.getFullYear() + 1);
                    break;
                default:
                    nextDate.setMonth(nextDate.getMonth() + 1);
            }
            
            newInvoiceData.dueDate = nextDate;
            await Invoice.create(newInvoiceData);
            
            console.log(`Recurring invoice generated for user ${inv.user}`);
        }
        
        console.log(`Generated ${recurringInvoices.length} recurring invoices`);
    } catch (error) {
        console.error('Error generating recurring invoices:', error);
    }
};

// Initialize all cron jobs
const startCronJobs = () => {
    console.log('Starting cron jobs...');
    
    // Check for overdue invoices every day at 8:00 AM
    cron.schedule('0 8 * * *', () => {
        console.log('Running overdue invoice check...');
        checkOverdueInvoices();
    });
    
    // Generate recurring invoices every day at midnight
    cron.schedule('0 0 * * *', () => {
        console.log('Running recurring invoice generation...');
        generateRecurringInvoices();
    });
    
    console.log('Cron jobs scheduled successfully');
};

module.exports = { startCronJobs };