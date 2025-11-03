import {
    createContactUs,
    getAllContactUs,
    getContactUsById,
    updateContactUs,
    deleteContactUs,
    bulkDeleteContactUs,
    getContactUsStats,
    exportContactUsData
} from '../controllers/contactUsData.controller.js';

import { Router } from 'express';

const router = Router();

router.route('/create-contact-us').post(createContactUs);

router.route('/get-all-contact-us').get(getAllContactUs);

router.route('/get-contact-us/:id').get(getContactUsById);

router.route('/update-contact-us/:id').put(updateContactUs);

router.route('/delete-contact-us/:id').delete(deleteContactUs);

router.route('/bulk-delete-contact-us').delete(bulkDeleteContactUs);

router.route('/get-contact-us-stats').get(getContactUsStats);

router.route('/export-contact-us-data').get(exportContactUsData);

export default router;