const Invoice = require('../models/Invoice');

// @desc    Mock payment processing
// @route   POST /api/payments/process
// @access  Private
const processPayment = async (req, res) => {
    try {
        const { invoiceId, amount, paymentMethod } = req.body;
        
        const invoice = await Invoice.findOne({ _id: invoiceId, user: req.user._id });
        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }

        // Mock payment processing
        // In production, integrate with Stripe/Razorpay SDK here
        
        const paymentSuccess = Math.random() > 0.1; // 90% success rate for demo
        
        if (paymentSuccess) {
            invoice.status = 'Paid';
            await invoice.save();
            
            res.json({
                success: true,
                message: 'Payment processed successfully',
                invoice: {
                    _id: invoice._id,
                    invoiceNumber: invoice.invoiceNumber,
                    status: invoice.status,
                    amount: amount || invoice.grandTotal
                }
            });
        } else {
            res.status(400).json({
                success: false,
                message: 'Payment failed. Please try again.'
            });
        }
    } catch (error) {
        res.status(500).json({ message: 'Payment processing error', error: error.message });
    }
};

// @desc    Payment webhook (for Stripe/Razorpay)
// @route   POST /api/payments/webhook
// @access  Public (secured by webhook signature in production)
const paymentWebhook = async (req, res) => {
    try {
        // In production, verify webhook signature here
        const event = req.body;
        
        // Handle different payment events
        switch(event.type) {
            case 'payment_intent.succeeded':
                // Find invoice and mark as paid
                const invoiceId = event.data.object.metadata?.invoiceId;
                if (invoiceId) {
                    await Invoice.findByIdAndUpdate(invoiceId, { status: 'Paid' });
                }
                break;
            case 'payment_intent.payment_failed':
                // Handle failed payment
                console.log('Payment failed:', event.data.object.id);
                break;
        }
        
        res.json({ received: true });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
};

module.exports = { processPayment, paymentWebhook };