import { Router } from "express";
import { createSubCategoryTwo, getSubCategoriesTwo, getSubCtegoryTwoById, updateSubCategoryTwo, deleteSubCategoryTwo, getSubCategoriesTwoByCategoryId } from "../controllers/subCategoryTwo.controller.js";
import verifyJwt from "../middlewares/user.middleware.js";

const router = Router();

router.route('/create-sub-category-two').post(createSubCategoryTwo);

router.route('/get-sub-categories-two').get(getSubCategoriesTwo);

router.route('/get-sub-category-two/:id').get(getSubCtegoryTwoById);

router.route('/update-sub-category-two/:id').put(updateSubCategoryTwo);

router.route('/delete-sub-category-two/:id').delete(deleteSubCategoryTwo);

router.route('/get-sub-categories-two-by-category-id/:id').get(verifyJwt, getSubCategoriesTwoByCategoryId)

export default router