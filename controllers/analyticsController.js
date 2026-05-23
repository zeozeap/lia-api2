const Invoice = require('../models/Invoice');
const Client = require('../models/Client');

// @desc    Get dashboard analytics
// @route   GET /api/analytics/dashboard
// @access  Private
const getDashboardAnalytics = async (req, res) => {
    try {
        const today = new Date();
        const sixMonthsAgo = new Date(today.getFullYear(), today.getMonth() - 6, 1);

        // Revenue over time (last 6 months)
        const revenueOverTime = await Invoice.aggregate([
            {
                $match: {
                    user: req.user._id,
                    status: 'Paid',
                    updatedAt: { $gte: sixMonthsAgo }
                }
            },
            {
                $group: {
                    _id: {
                        year: { $year: '$updatedAt' },
                        month: { $month: '$updatedAt' }
                    },
                    revenue: { $sum: '$grandTotal' },
                    count: { $sum: 1 }
                }
            },
            {
                $sort: { '_id.year': 1, '_id.month': 1 }
            },
            {
                $project: {
                    _id: 0,
                    month: {
                        $concat: [
                            { $toString: '$_id.year' },
                            '-',
                            { $cond: [{ $lt: ['$_id.month', 10] }, { $concat: ['0', { $toString: '$_id.month' }] }, { $toString: '$_id.month' }] }
                        ]
                    },
                    revenue: 1,
                    count: 1
                }
            }
        ]);

        // Invoice status distribution
        const invoiceStatus = await Invoice.aggregate([
            { $match: { user: req.user._id } },
            {
                $group: {
                    _id: '$status',
                    value: { $sum: 1 }
                }
            },
{
  $project: {
    _id: 0,
    name: {
      $switch: {
        branches: [
          { case: { $eq: ['$_id', 'Paid'] }, then: 'Paid' },
          { case: { $eq: ['$_id', 'Sent'] }, then: 'Outstanding' },
          { case: { $eq: ['$_id', 'Draft'] }, then: 'Draft' },
          { case: { $eq: ['$_id', 'Overdue'] }, then: 'Overdue' },
          { case: { $eq: ['$_id', 'Cancelled'] }, then: 'Cancelled' },
          { case: { $eq: ['$_id', 'Scheduled'] }, then: 'Scheduled' },
        ],
        default: '$_id'
      }
    },
    value: 1
  }
}
        ]);

        // Top clients by revenue
        const topClients = await Invoice.aggregate([
            { $match: { user: req.user._id, status: 'Paid' } },
            {
                $group: {
                    _id: '$client',
                    totalRevenue: { $sum: '$grandTotal' },
                    invoiceCount: { $sum: 1 }
                }
            },
            { $sort: { totalRevenue: -1 } },
            { $limit: 5 },
            {
                $lookup: {
                    from: 'clients',
                    localField: '_id',
                    foreignField: '_id',
                    as: 'clientInfo'
                }
            },
            { $unwind: '$clientInfo' },
            {
                $project: {
                    _id: 0,
                    name: '$clientInfo.name',
                    totalRevenue: 1,
                    invoiceCount: 1
                }
            }
        ]);

        // Accounts receivable aging
        const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
        const sixtyDaysAgo = new Date(today.getTime() - 60 * 24 * 60 * 60 * 1000);
        const ninetyDaysAgo = new Date(today.getTime() - 90 * 24 * 60 * 60 * 1000);

        const agingReceivables = [
            {
                period: '0-30 days',
                amount: (await Invoice.aggregate([
                    { $match: { user: req.user._id, status: { $in: ['Sent', 'Overdue'] }, dueDate: { $gte: thirtyDaysAgo } } },
                    { $group: { _id: null, total: { $sum: '$grandTotal' } } }
                ]))[0]?.total || 0
            },
            {
                period: '31-60 days',
                amount: (await Invoice.aggregate([
                    { $match: { user: req.user._id, status: { $in: ['Sent', 'Overdue'] }, dueDate: { $lt: thirtyDaysAgo, $gte: sixtyDaysAgo } } },
                    { $group: { _id: null, total: { $sum: '$grandTotal' } } }
                ]))[0]?.total || 0
            },
            {
                period: '61-90 days',
                amount: (await Invoice.aggregate([
                    { $match: { user: req.user._id, status: { $in: ['Sent', 'Overdue'] }, dueDate: { $lt: sixtyDaysAgo, $gte: ninetyDaysAgo } } },
                    { $group: { _id: null, total: { $sum: '$grandTotal' } } }
                ]))[0]?.total || 0
            },
            {
                period: '90+ days',
                amount: (await Invoice.aggregate([
                    { $match: { user: req.user._id, status: { $in: ['Sent', 'Overdue'] }, dueDate: { $lt: ninetyDaysAgo } } },
                    { $group: { _id: null, total: { $sum: '$grandTotal' } } }
                ]))[0]?.total || 0
            }
        ];

        // Summary cards
        const totalInvoices = await Invoice.countDocuments({ user: req.user._id });
        const paidInvoices = await Invoice.countDocuments({ user: req.user._id, status: 'Paid' });
        const overdueInvoices = await Invoice.countDocuments({ user: req.user._id, status: 'Overdue' });
        const totalClients = await Client.countDocuments({ user: req.user._id });

        const totalRevenue = (await Invoice.aggregate([
            { $match: { user: req.user._id, status: 'Paid' } },
            { $group: { _id: null, total: { $sum: '$grandTotal' } } }
        ]))[0]?.total || 0;

        const outstandingAmount = (await Invoice.aggregate([
            { $match: { user: req.user._id, status: { $in: ['Sent', 'Overdue'] } } },
            { $group: { _id: null, total: { $sum: '$grandTotal' } } }
        ]))[0]?.total || 0;

        res.json({
            revenueOverTime,
            invoiceStatus,
            topClients,
            agingReceivables,
            summary: {
                totalInvoices,
                paidInvoices,
                overdueInvoices,
                totalClients,
                totalRevenue,
                outstandingAmount
            }
        });
    } catch (error) {
        res.status(500).json({ message: 'Server error', error: error.message });
    }
};

module.exports = { getDashboardAnalytics };