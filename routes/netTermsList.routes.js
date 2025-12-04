import {
    createNetTerm,
    getAllNetTerms,
    getNetTermById,
    updateNetTerm,
    deleteNetTerm,
    getAllNetTermsSimple
} from '../controllers/netTermsList.controller.js';
import express from 'express';
const router = express.Router();

router.route('/create-net-term').post(createNetTerm);

router.route('/get-all-net-terms').get(getAllNetTerms);

router.route('/get-all-net-terms-simple').get(getAllNetTermsSimple);

router.route('/get-net-term/:id').get(getNetTermById);

router.route('/update-net-term/:id').put(updateNetTerm);

router.route('/delete-net-term/:id').delete(deleteNetTerm);

export default router;