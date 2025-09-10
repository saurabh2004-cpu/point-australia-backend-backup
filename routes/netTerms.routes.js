import { Router } from "express";
import { getCustomerNetTermsSummary, getNetTermsByDay, getNetTermsByMonth, getPendingNetTerms, } from "../controllers/netTerms.controller.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";

const router = Router();

router.route('/get-net-term-by-day').post(verifyAdmin, getNetTermsByDay);

router.route('/get-net-terms-by-month').get(verifyAdmin, getNetTermsByMonth);

router.route('/get-pending-net-terms').get(verifyAdmin, getPendingNetTerms);

router.route('/get-customer-net-terms-details').put(verifyAdmin, getCustomerNetTermsSummary);

export default router
