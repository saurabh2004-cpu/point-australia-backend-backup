import { Router } from "express";
import {
    getNetTermsByMonth,
    getAllNetTerms,
    getNetTermsByYear,
    getNetTermsByWeek,
    getOverdueNetTerms
} from "../controllers/netTerms.controller.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";

const router = Router();

router.route('/get-net-terms-by-month/:month/:year').get(verifyAdmin, getNetTermsByMonth);

router.get('/get-all-net-terms', getAllNetTerms);
router.get('/get-net-terms-by-year/:year', getNetTermsByYear);
router.get('/get-net-terms-by-week', getNetTermsByWeek);
router.get('/get-overdue-net-terms', getOverdueNetTerms);

export default router
