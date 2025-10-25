import {
    createPricingGroupsDiscount,
    getPricingGroupsDiscountById,
    allPricingGroupsDiscounts,
    updatePricingGroupsDiscount,
    deletePricingGroupsDiscount,
    importPricingGroupDiscounts,
    exportPricingGroupDiscounts,
    getPricingGroupsDiscopuntsBYCustomerId,
    getAllUniquePricingGroupsDiscounts,
    deleteCustomersAllPricingGroupsDiscount,
    getCustomersByPricingGroup,
    removeCustomerFromPricingGroupDiscount,
    updateCustomersPercentage,
    getPricingGroupDiscountByCustomerIdAndDiscountId
} from "../controllers/pricingGroupsDiscounts.controller.js";

import express from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { upload } from "../middlewares/multer.middleware.js";

const router = express.Router();

router.route('/create-pricing-group-discount').post(verifyAdmin, createPricingGroupsDiscount);

router.route('/get-all-pricing-group-discounts').get(getAllUniquePricingGroupsDiscounts);

router.route('/all-pricing-group-discounts').get(allPricingGroupsDiscounts);

router.route('/get-pricing-group-discounts-by-customer-id/:customerId').get(getPricingGroupsDiscopuntsBYCustomerId);

router.route('/get-pricing-group-discount/:id').get(getPricingGroupsDiscountById);

router.route('/update-pricing-group-discount/:id').put(verifyAdmin, updatePricingGroupsDiscount);

router.route('/delete-pricing-group-discount/:id').delete(verifyAdmin, deletePricingGroupsDiscount);

router.route('/delete-customer-all-pricing-group-discount/:id').delete(verifyAdmin, deleteCustomersAllPricingGroupsDiscount);

router.route('/import-pricing-groups-discounts').post(
    verifyAdmin,
    upload.single('pricingGroupsDiscounts'),
    importPricingGroupDiscounts
);

router.route('/export-pricing-group-discounts').get(verifyAdmin, exportPricingGroupDiscounts);

router.route('/get-customers-by-pricing-group-id/:id').get(verifyAdmin, getCustomersByPricingGroup);

router.route('/remove-customer-from-pricingGroup-discount/:customerId/:pricingGroupDiscountId').delete(
    verifyAdmin,
    removeCustomerFromPricingGroupDiscount
);

router.route('/update-customers-percentage/:customerId/:pricingGroupDiscountId').put(
    verifyAdmin,
    updateCustomersPercentage
);

router.route('/get-pricing-group-discount-by-customerId-and-discountId/:customerId/:pricingGroupDiscountId').get(
    verifyAdmin,
    getPricingGroupDiscountByCustomerIdAndDiscountId
);



export default router