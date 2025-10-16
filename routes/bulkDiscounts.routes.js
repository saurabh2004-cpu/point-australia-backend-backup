import { Router } from "express";
import {
    createBulkDiscount,
    getAllBulkDiscounts,
    getBulkDiscountById,
    updateBulkDiscount,
    deleteBulkDiscount,
    getBulkDiscountsByProduct,
    getBulkDiscountsByCustomer,
    getCustomerByBulkDiscountId,
    removeCustomerFromBulkDiscount
} from "../controllers/bulkDiscounts.controller.js";

const router = Router();

router.route('/create-bulk-discount').post(createBulkDiscount);

router.route('/get-all-bulk-discounts').get(getAllBulkDiscounts);

router.route('/get-bulk-discount/:id').get(getBulkDiscountById);

router.route('/update-bulk-discount/:id').put(updateBulkDiscount);

router.route('/delete-bulk-discount/:id').delete(deleteBulkDiscount);

router.route('/get-bulk-discount-by-product/:productId').get(getBulkDiscountsByProduct);

router.route('/get-bulk-discount-by-customer/:customerId').get(getBulkDiscountsByCustomer);

router.route('/get-customer-by-bulk-discount-id/:bulkDiscountId').get(getCustomerByBulkDiscountId);

router.route('/remove-customer-from-bulk-discount/:bulkDiscountId/:customerId').delete(removeCustomerFromBulkDiscount);

export default router