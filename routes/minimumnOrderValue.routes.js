import {
    upsertMinimumOrderValue,
    getMinimumOrderValue,
    deleteMinimumOrderValue,
} from "../controllers/minimumOrderValue.controller.js";
import express from "express";


const router = express.Router();

router.route('/upsert-minimum-order-value').post(upsertMinimumOrderValue);

router.route('/get-minimum-order-value').get(getMinimumOrderValue);

router.route('/delete-minimum-order-value').delete(deleteMinimumOrderValue);

export default router