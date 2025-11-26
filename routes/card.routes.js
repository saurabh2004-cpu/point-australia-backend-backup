import { Router } from "express";
import {
    getCardByCustomerId,
    deleteCardById,
    // createSession,
    // ewayResult,
    addNewCard,
    editCardDetails,
    getCardById
} from "../controllers/card.controllers.js";
import verifyJwt from "../middlewares/user.middleware.js";

const router = Router();



router.route('/get-card-by-customer-id/:id').get(getCardByCustomerId);

router.route('/delete-card-by-id/:cardId').delete(verifyJwt, deleteCardById);

router.route('/add-new-card').post(verifyJwt, addNewCard);

router.route('/edit-card-details/:cardId').put(verifyJwt, editCardDetails);

router.route('/get-card-by-id/:cardId').get(verifyJwt, getCardById);

export default router