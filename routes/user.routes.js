import { Router } from "express";
import verifyUser from "../middlewares/user.middleware.js";
import {
    userSignup,
    login,
    logout,
    refreshAccessToken,
    changeCurrentPassword,
    getCurrentUser,
    updateContactPhoneAndStoreName,
    sendPasswordResetEmail,
    changePassword,
    changeEmailAddresses,
    getUserByCustomerId
} from "../controllers/user.comntroller.js";


const router = Router();

router.route('/user-signup').post(userSignup);

router.route('/login').post(login);

router.route('/logout').post(verifyUser, logout);

router.route('/refresh-access-token').post(refreshAccessToken);

router.route('/change-password').post(verifyUser, changeCurrentPassword);

router.route('/get-current-user').get(verifyUser, getCurrentUser);

router.route('/update-contact-phone-and-store-name').put(verifyUser, updateContactPhoneAndStoreName);

router.route('/send-password-reset-email').post(sendPasswordResetEmail);

router.route('/change-password').put(verifyUser, changePassword);

router.route('/change-email-addresses').put(verifyUser, changeEmailAddresses);

router.route('/get-user-by-customer-id/:customerId').get(getUserByCustomerId);



export default router