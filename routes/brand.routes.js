import { Router } from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import {
    createBrand,
    getBrands,
    getBrandById,
    updateBrand,
    deleteBrand,
    importCommerceCategories,
} from "../controllers/brand.controller.js";
import { upload } from "../middlewares/multer.middleware.js"

const router = Router();

router.route('/create-brand').post(verifyAdmin, upload.single('brandImg'), createBrand);

router.route('/get-brands-list').get(getBrands);

router.route('/get-brand/:id').get(getBrandById);

router.route('/update-brand/:id').put(verifyAdmin, upload.single('brandImg'), updateBrand);

router.route('/delete-brand/:id').delete(verifyAdmin, deleteBrand);

router.route('/import-commerce-categories').post(verifyAdmin, upload.single('commerce-categories'), importCommerceCategories)

export default router