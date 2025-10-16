// routes/metaData.routes.js
import express from 'express';
import {
    getAllMetaData,
    getMetaDataByPage,
    createMetaData,
    updateMetaData,
    deleteMetaData,
    getBulkMetaData
} from '../controllers/metaData.controller.js';

const router = express.Router();


router.route('/get-all-meta-data').get(getAllMetaData);
router.route('/get-meta-data-by-page/:page').get(getMetaDataByPage);
router.route('/create-meta-data').post(createMetaData);
router.route('/update-meta-data/:id').put(updateMetaData);
router.route('/delete-meta-data/:id').delete(deleteMetaData);
router.route('/get-bulk-meta-data').post(getBulkMetaData);


export default router;