import {
    signup,
    loginAdmin,
    logout,
    refreshAccessToken,
    changeCurrentPassword,
    getCurrentAdmin,
    importUsers,
    getAllUsers,
    createSingleUser,
    deleteUser,
    getUser,
    updateUserDetails,
    exportUsersToCSV,
    changeUsersPassword,
    createNewAdmin,
    getUserByCustomerId,
    getUserAddresses,
    changePassword,
    sendPasswordResetEmail,
    getUnappriovedCustomers,
    addNewShippingAddress,
    addNewBillingAddress,
    removeShippingAddress,
    removeBillingAddress,
    updateShippingAddress,
    updateBillingAddress,
    approveCustomer,
    getAllAdmins,
    getAdminById,
    UpdateAdmin,
    deleteAdmin,
    exportUnapprovedCustomersToCSV,
    sendEmailOpt,
    verifyOtp,
    getLatestCustomerId,
    changeDefaultShippingAddress,
    changeDefaultBillingAddress,
    changeUserStatus,
    sendResetEMailToAllCustomers,
    getUsersCreatedOn5Jan2026,
    deletMarkupDiscount
} from "../controllers/admin.controller.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { Router } from "express";
import { upload } from "../middlewares/multer.middleware.js";
import verfyMasterAdmin from "../middlewares/masterAdminMiddleware.js";
import verifyJwt from "../middlewares/user.middleware.js";

const router = Router();

router.route('/signup').post(signup);

router.route('/login').post(loginAdmin);

router.route('/logout').post(verifyAdmin, logout);

router.route('/refresh-access-token').post(refreshAccessToken);

// router.route('/change-password').patch(verifyAdmin, changeCurrentPassword);

router.route('/get-current-admin').get(verifyAdmin, getCurrentAdmin);



router.route('/create-new-admin').post(verfyMasterAdmin, createNewAdmin);


router.route('/import-users').post(
    verifyAdmin,
    upload.single('users'),
    importUsers
);

router.route('/export-users').get(verifyAdmin, exportUsersToCSV);

router.route('/delete-user/:id').delete(verifyAdmin, deleteUser);

router.route('/get-user/:id').get(verifyAdmin, getUser);

router.route('/get-user-by-customerId/:customerId').get(getUserByCustomerId);

router.route('/update-user-details/:id').put(verifyAdmin, updateUserDetails);

router.route('/update-user-status/:id').put(verifyAdmin, changeUserStatus);

router.route('/create-single-user').post(verifyAdmin, createSingleUser);

router.route('/get-all-users').get(getAllUsers);

router.route('/chnage-user-password/:id').patch(verifyAdmin, changeUsersPassword);

router.route('/customer-addresses/:customerId').get(verifyAdmin, getUserAddresses);

router.route('/change-password').put(verifyJwt, changePassword);

router.route('/send-password-email').post(verifyAdmin, sendPasswordResetEmail);

router.route('/get-unapproved-customers').get(verifyAdmin, getUnappriovedCustomers);

router.route('/add-shipping-address/:id').post(verifyJwt, addNewShippingAddress);

router.route('/add-billing-address/:id').post(verifyJwt, addNewBillingAddress);

router.route('/remove-shipping-address/:id/:addressId').delete(verifyJwt, removeShippingAddress);

router.route('/remove-billing-address/:id/:addressId').delete(verifyJwt, removeBillingAddress);

router.route('/update-shipping-address/:id/:addressId').put(verifyJwt, updateShippingAddress);

router.route('/update-billing-address/:id/:addressId').put(verifyJwt, updateBillingAddress);

router.route('/approve-customer/:id').put(verifyAdmin, approveCustomer);

router.route('/get-all-admins').get(verifyAdmin, getAllAdmins);

router.route('/delete-admin/:id').delete(verifyAdmin, deleteAdmin);

router.route('/get-admin-by-id/:id').get(verifyAdmin, getAdminById);

router.route('/update-admin/:id').put(verifyAdmin, UpdateAdmin);

router.route('/export-unapproved-customers').get(verifyAdmin, exportUnapprovedCustomersToCSV);

router.route('/send-email-opt').post(sendEmailOpt);

router.route('/verify-otp').post(verifyOtp);

router.route('/get-latest-customer-id').get(getLatestCustomerId);

router.route('/change-default-shipping-address/:addressId').put(verifyJwt, changeDefaultShippingAddress);

router.route('/change-default-billing-address/:addressId').put(verifyJwt, changeDefaultBillingAddress);

router.route('/send-reset-email-to-all-customers').post(verifyAdmin, sendResetEMailToAllCustomers);

router.route('/delete-markup-discount/:customerId/:pricingGroupId').delete(verifyAdmin, deletMarkupDiscount);

export default router
