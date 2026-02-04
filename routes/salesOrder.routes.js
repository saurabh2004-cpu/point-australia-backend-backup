import {
    createSalesOrder,
    getSalesOrders,
    getSalesOrderByCustomer,
    getProductsBySalesOrderNumber,
    getSalesOrder,
    updateSalesOrder,
    deleteSalesOrder,
    importSalesOrders,
    getSalesStats,
    exportSalesOrders,
    updateSalesOrderItem,
    getLatestDocumentNumber,
    getRecentPurchasesByCustomer,
    getSalesOrderByDocumentNumber,
    getSalesOrderByDateFrame,
    exportSalesOrdersByDateFrame,
    createBulkSalesOrder,
    getSalesOrdersByDocumentNumber,
    exportSalesOrdersByDocumentNumber,
    AddProductToSalesOrder,
    getProductsBySalesOrderNumberDashboard,
    createPayment,
    // importBulkSalesOrdersm,
    deleteSalesOrderById,
    importBulkSalesOrders,
    createBulkSalesOrderAdmin,
    downloadSalesOrderPdf,
    toggleOrderStatus
} from "../controllers/salesOrder.controller.js";
import express from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { upload } from "../middlewares/multer.middleware.js";
import verifyJwt from "../middlewares/user.middleware.js";

const router = express.Router();

router.route('/create-sales-order').post(createSalesOrder);

router.route('/get-sales-orders').get(getSalesOrders);

router.route('/get-sales-order/:id').get(getSalesOrder);

router.route('/get-sales-order-by-customer/:customer').get(getSalesOrderByCustomer);

router.route('/get-products-by-sales-document-number/:documentNumber').get(getProductsBySalesOrderNumber);

router.route('/get-products-by-sales-document-number-dashboard/:documentNumber').get(getProductsBySalesOrderNumberDashboard);

router.route('/update-sales-order/:id').put(verifyAdmin, updateSalesOrder);

router.route('/delete-sales-order/:documentNumber').delete(verifyAdmin, deleteSalesOrder);


router.route('/import-sales-orders').post(verifyAdmin, upload.single('salesOrders'), importBulkSalesOrders);

router.route('/export-sales-orders').get(verifyAdmin, exportSalesOrders);

router.route('/get-sales-stats').get(getSalesStats);

router.route('/update-sales-order-item/:id/:documentNumber').put(verifyAdmin, updateSalesOrderItem);

router.route('/get-latest-document-number').get(getLatestDocumentNumber);

router.route('/get-recent-purchases-by-customer').get(verifyJwt, getRecentPurchasesByCustomer);

router.route('/get-sales-order-by-document-number/:documentNumber').get(getSalesOrderByDocumentNumber);

router.route('/get-sales-orders-by-document-number/:documentNumber').get(getSalesOrdersByDocumentNumber);

router.route('/get-sales-order-by-date-frame').get(getSalesOrderByDateFrame);

router.route('/export-sales-orders-by-date-frame').get(exportSalesOrdersByDateFrame);

router.route('/create-bulk-sales-order').post(verifyJwt, createBulkSalesOrder);

router.route('/create-bulk-sales-order-admin').post(verifyAdmin, createBulkSalesOrderAdmin);

router.route('/export-sales-orders-by-document-number').get(exportSalesOrdersByDocumentNumber);

router.route('/add-product-to-sales-order').post(verifyAdmin, AddProductToSalesOrder);

router.route('/create-payment').post(verifyJwt, createPayment);

router.route('/delete-sales-order-by-id/:id/:documentNumber').delete(verifyAdmin, deleteSalesOrderById);

router.route('/download-sales-order-pdf/:documentNumber').get(downloadSalesOrderPdf);

router.route('/toggle-order-status/:documentNumber').put(verifyAdmin, toggleOrderStatus);

export default router
