import { Router } from "express";
import {
    createCustomerSpecificAmount,
    getAllCustomerSpecificAmounts,
    getCustomerSpecificAmountCustomerId,
    updateCustomerSpecificAmount,
    deleteCustomerSpecificAmount,
    deleteMultipleCustomerSpecificAmounts,
    getCustomerSpecificAmountsByCustomerId,
    addCustomersToCustomerSpecificAmount,
    getCustomersOfCustomerSpecificAmount,
    removeCustomerFromCustomerSpecificAmount,
    getCustomerSpecificAmountsById,
    importCustomerSpecificAmounts,
    exportCustomerSpecificAmounts
} from "../controllers/CustomersSpecificAmounts.controller.js";
import verifyUSer from "../middlewares/user.middleware.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { upload } from "../middlewares/multer.middleware.js";

const router = Router();

router.route('/create-customer-specific-amount').post(createCustomerSpecificAmount);

router.route('/get-all-customer-specific-amounts').get(getAllCustomerSpecificAmounts);

router.route('/get-customer-specific-amount').get(verifyUSer, getCustomerSpecificAmountCustomerId);

router.route('/update-customer-specific-amount/:id').put(updateCustomerSpecificAmount);

router.route('/delete-customer-specific-amount/:id').delete(deleteCustomerSpecificAmount);

router.route('/delete-multiple-customer-specific-amounts').delete(deleteMultipleCustomerSpecificAmounts);

router.route('/get-customer-specific-amounts-by-customer-id/:customerId').get(getCustomerSpecificAmountsByCustomerId);

router.route('/add-customers-to-customer-specific-amount').post(addCustomersToCustomerSpecificAmount);

router.route('/get-customers-of-customer-specific-amount/:id').get(getCustomersOfCustomerSpecificAmount);

router.route('/remove-customer-from-customer-specific-amount/:groupId/:customerId').post(removeCustomerFromCustomerSpecificAmount);

router.route('/get-customer-specific-amount-by-id/:id').get(getCustomerSpecificAmountsById);

router.route('/import-customer-specific-amounts').post(
    verifyAdmin,
    upload.single('customerSpecificAmounts'),
    importCustomerSpecificAmounts
);

router.route('/export-customer-specific-amounts').get(verifyAdmin, exportCustomerSpecificAmounts);


export default router