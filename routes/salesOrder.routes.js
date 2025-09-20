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
    updateSalesOrderItem
} from "../controllers/salesOrder.controller.js";
import express from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { upload } from "../middlewares/multer.middleware.js";

const router = express.Router();

router.route('/create-sales-order').post(verifyAdmin, createSalesOrder);

router.route('/get-sales-orders').get(getSalesOrders);

router.route('/get-sales-order/:id').get(getSalesOrder);

router.route('/get-sales-order-by-customer/:customer').get(getSalesOrderByCustomer);

router.route('/get-products-by-sales-document-number/:documentNumber').get(getProductsBySalesOrderNumber);

router.route('/update-sales-order/:id').put(verifyAdmin, updateSalesOrder);

router.route('/delete-sales-order/:id').delete(verifyAdmin, deleteSalesOrder);

router.route('/import-sales-orders').post(verifyAdmin,upload.single('salesOrders'), importSalesOrders);

router.route('/export-sales-orders').get(verifyAdmin, exportSalesOrders);

router.route('/get-sales-stats').get(getSalesStats);

router.route('/update-sales-order-item/:id').put(verifyAdmin, updateSalesOrderItem);



export default router
