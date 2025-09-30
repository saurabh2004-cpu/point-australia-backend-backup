import {
    createItemBasedDiscount,
    getAllItemBasedDiscounts,
    geItemBasedDiscountById,
    updateItemBasedDiscountDiscount,
    deleteItemBasedDiscountDiscount,
    importItemBasedDiscountDiscounts,
    getUserItemBasedDiscountDiscounts,
    exportItemBasedDiscountCSV,
    getItemBasedDiscountsByCustomerId,
    deleteItemBasedDiscountDiscountByCustomerId
} from "../controllers/itemBasedDiscounts.controller.js";

import { Router } from "express";
import { upload } from "../middlewares/multer.middleware.js";

const router = Router();

router.route('/create-item-based-discount').post(createItemBasedDiscount);

router.route('/get-all-item-based-discounts').get(getAllItemBasedDiscounts);

router.route('/get-items-based-discount/:id').get(geItemBasedDiscountById);

router.route('/get-items-based-discount-by-customer-id/:customerId').get(getItemBasedDiscountsByCustomerId);


router.route('/update-items-based-discount/:id').put(updateItemBasedDiscountDiscount);

router.route('/delete-items-based-discount/:id').delete(deleteItemBasedDiscountDiscount);

router.route('/delete-items-based-discount-by-customer-id/:id').delete(deleteItemBasedDiscountDiscountByCustomerId);

router.route('/import-items-based-discount').post(
    upload.single('discountGroups'),
    importItemBasedDiscountDiscounts
);

router.route('/get-user-items-based-discounts/:customer').get(getUserItemBasedDiscountDiscounts);

router.route('/export-items-based-discount').get(exportItemBasedDiscountCSV);

export default router




