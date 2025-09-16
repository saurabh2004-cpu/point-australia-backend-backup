import { Router } from "express";
import { createSubCategoryTwo, getSubCategoriesTwo, getSubCtegoryTwoById, updateSubCategoryTwo, deleteSubCategoryTwo } from "../controllers/subCategoryTwo.controller.js";

const router = Router();

router.route('/create-sub-category-two').post(createSubCategoryTwo);

router.route('/get-sub-categories-two').get(getSubCategoriesTwo);

router.route('/get-sub-category-two/:id').get(getSubCtegoryTwoById);

router.route('/update-sub-category-two/:id').put(updateSubCategoryTwo);

router.route('/delete-sub-category-two/:id').delete(deleteSubCategoryTwo);

export default router