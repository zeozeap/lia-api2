const express = require('express');
const router = express.Router();
const {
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
} = require('../controllers/invoiceController');
const { protect } = require('../middlewares/authMiddleware');

router.use(protect);

router.get('/stats', getInvoiceStats);
router.get('/export/csv', exportInvoicesCSV);
router.get('/export/clients-csv', exportClientsCSV);
router.get('/export/excel', protect, exportInvoicesExcel);

router.post('/bulk-delete', bulkDeleteInvoices);
router.post('/bulk-send', bulkSendInvoices);
router.post('/bulk-paid', bulkMarkAsPaid);

router.route('/')
    .get(getInvoices)
    .post(createInvoice);

router.route('/:id')
    .get(getInvoice)
    .put(updateInvoice)
    .delete(deleteInvoice);

router.patch('/:id/status', updateInvoiceStatus);
router.post('/:id/schedule', scheduleInvoice);
router.post('/:id/cancel-schedule', cancelSchedule);

module.exports = router;