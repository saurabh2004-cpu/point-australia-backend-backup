import { Router } from "express";
import { getCardByCustomerId, deleteCardBYCustomerId, createSession, ewayResult } from "../controllers/card.controllers.js";

const router = Router();


router.route('/get-card-by-customer-id/:id').get(getCardByCustomerId);

router.route('/delete-card-by-customer-id/:id').delete(deleteCardBYCustomerId);

router.route('/create-session').post(createSession);

router.route('/eway-result').post(ewayResult);

export default router