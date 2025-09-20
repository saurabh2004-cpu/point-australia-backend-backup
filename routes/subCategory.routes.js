import { Router } from "express";
import {
    createSubCategory,
    getSubCategories,
    getSubCtegoryById,
    updateSubCategory,
    deleteSubCategory,
    getSubCategoriesByCategoryId
} from "../controllers/subCategory.routes.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";

const router = Router();

router.route('/create-sub-category').post(verifyAdmin, createSubCategory);

router.route('/get-sub-categories').get(getSubCategories);

router.route('/get-sub-category/:id').get(getSubCtegoryById);

router.route('/update-sub-category/:id').put(verifyAdmin, updateSubCategory);

router.route('/delete-sub-category/:id').delete(verifyAdmin, deleteSubCategory);

router.route('/get-sub-categories-by-category-id/:id').get(verifyAdmin, getSubCategoriesByCategoryId)

export default router