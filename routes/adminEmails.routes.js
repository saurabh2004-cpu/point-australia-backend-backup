// routes.js - Updated
import {
    getAllAdminEmails,
    addAdminEmail,
    updateAdminEmail,
    removeAdminEmail,
    checkAdminEmail,
    bulkAddAdminEmails
} from "../controllers/adminEmail.controller.js";
import express from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";

const router = express.Router();

router.route('/get-all-admin-emails').get(getAllAdminEmails);

router.route('/add-admin-email').post( addAdminEmail);  

router.route('/update-admin-email/:oldEmail').put( updateAdminEmail);

router.route('/remove-admin-email/:email').delete( removeAdminEmail);

router.route('/check-admin-email').post( checkAdminEmail);

router.route('/bulk-add-admin-emails').post( bulkAddAdminEmails);

export default router;