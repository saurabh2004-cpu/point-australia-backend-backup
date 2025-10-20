import { Router } from "express";
import { getCardByCustomerId, deleteCardBYCustomerId, createSession, ewayResult } from "../controllers/card.controllers.js";
import verifyJwt from "../middlewares/user.middleware.js";

const router = Router();


router.route('/get-card-by-customer-id/:id').get(getCardByCustomerId);

router.route('/delete-card-by-customer-id/:id').delete( deleteCardBYCustomerId);

router.route('/create-session').post(createSession);

router.route('/eway-result/:AccessCode/:id').post(verifyJwt, ewayResult);

export default router