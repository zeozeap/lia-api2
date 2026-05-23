const mongoose = require('mongoose');

const lineItemSchema = new mongoose.Schema({
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    description: { type: String, required: true },
    quantity: { type: Number, required: true, default: 1, min: 1 },
    rate: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0, max: 100 },
    tax: { type: Number, default: 0, min: 0, max: 100 },
});

const invoiceSchema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    client: { type: mongoose.Schema.Types.ObjectId, ref: 'Client', required: true },
    invoiceNumber: { type: String, unique: true, index: true },
    status: {
        type: String,
        enum: ['Draft', 'Scheduled', 'Sent', 'Paid', 'Overdue', 'Cancelled'],
        default: 'Draft',
        index: true,
    },
    template: { type: String, enum: ['modern-minimal', 'classic-elegant', 'bold-compact'], default: 'modern-minimal' },
    issueDate: { type: Date, default: Date.now },
    dueDate: { type: Date, required: true },
    lineItems: [lineItemSchema],
    notes: { type: String, default: '' },
    terms: { type: String, default: 'Net 30' },
    subtotal: { type: Number, default: 0 },
    totalTax: { type: Number, default: 0 },
    totalDiscount: { type: Number, default: 0 },
    grandTotal: { type: Number, default: 0 },
    isRecurring: { type: Boolean, default: false },
    currency: { type: String, default: 'USD' },
    recurringInterval: { type: String, enum: ['weekly', 'monthly', 'yearly'] },
    paidAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    scheduledSend: { type: Date, default: null },
    isScheduled: { type: Boolean, default: false },
    paymentMethod: { type: String, default: null },
    paymentTransactionId: { type: String, default: null },
    paymentNote: { type: String, default: null },
}, { timestamps: true });

invoiceSchema.pre('save', function(next) {
    let subtotal = 0;
    let totalTax = 0;
    let totalDiscount = 0;

    this.lineItems.forEach(item => {
        const itemTotal = item.quantity * item.rate;
        const itemDiscount = itemTotal * (item.discount / 100);
        const taxableAmount = itemTotal - itemDiscount;
        const itemTax = taxableAmount * (item.tax / 100);

        subtotal += itemTotal;
        totalDiscount += itemDiscount;
        totalTax += itemTax;
    });

    this.subtotal = subtotal;
    this.totalTax = totalTax;
    this.totalDiscount = totalDiscount;
    this.grandTotal = subtotal - totalDiscount + totalTax;

    next();
});

module.exports = mongoose.model('Invoice', invoiceSchema);