import { Router } from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import {
    createBrand,
    getBrands,
    getBrandById,
    updateBrand,
    deleteBrand,
    importCommerceCategories,
    getBrandBySlug,
    getNavigationDataAggregation
} from "../controllers/brand.controller.js";
import { Imageupload, upload } from "../middlewares/multer.middleware.js"

const router = Router();

router.route('/create-brand').post(verifyAdmin, Imageupload.single('brandImg'), createBrand);

router.route('/get-brands-list').get(getBrands);

router.route('/get-brand/:id').get(getBrandById);

router.route('/update-brand/:id').put(verifyAdmin, Imageupload.single('brandImg'), updateBrand);

router.route('/delete-brand/:id').delete(verifyAdmin, deleteBrand);

router.route('/import-commerce-categories').post(verifyAdmin, upload.single('commerce-categories'), importCommerceCategories)

router.route('/get-brand-by-slug/:slug').get(getBrandBySlug)

router.route('/get-navigation-data').get(getNavigationDataAggregation)

export default router