import {
    createCategory,
    getCategories,
    getCategoryById,
    updateCategory,
    deleteCategory,
    getCategoryByBrandId,
    getCategoryBySlug,
    getCategoryByBrandSlug
} from "../controllers/category.controller.js";
import express from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import verifyJwt from "../middlewares/user.middleware.js";

const router = express.Router();

router.route('/create-category').post(verifyAdmin, createCategory);

router.route('/get-categories').get(getCategories);

router.route('/get-category/:id').get(getCategoryById);

router.route('/update-category/:id').put(verifyAdmin, updateCategory);

router.route('/delete-category/:id').delete(verifyAdmin, deleteCategory);

router.route('/get-categories-by-brand-id/:id').get(getCategoryByBrandId)

router.route('/get-category-by-slug').get(getCategoryBySlug)

router.route('/get-category-by-brand-slug/:slug').get(getCategoryByBrandSlug)

export default router