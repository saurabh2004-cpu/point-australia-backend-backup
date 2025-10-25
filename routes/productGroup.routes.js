import { Router } from "express";
import {
    createProductGroup,
    updateProductGroup,
    getProductGroupById,
    getProductGroupBySlug,
    getAllProductGroups,
    deleteProductGroup,
    getProductsOfProductGroup,
    removeProductFromProductGroup,
    searchProductGroups
} from "../controllers/productGroups.controller.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { Imageupload, upload } from "../middlewares/multer.middleware.js";



const router = Router();

router.route('/create-product-group').post(
    verifyAdmin,
    Imageupload.single('productGroupThumbnail'),
    createProductGroup
);

router.route('/update-product-group/:id').put(
    verifyAdmin,
    Imageupload.single('productGroupThumbnail'),
    updateProductGroup);

router.route('/get-product-group/:id').get(getProductGroupById);

router.route('/get-product-group-by-slug/:slug').get(getProductGroupBySlug);

router.route('/get-all-product-groups').get(getAllProductGroups);

router.route('/delete-product-group/:id').delete(deleteProductGroup);

router.route('/get-products-of-product-group/:id').get(getProductsOfProductGroup);

router.route('/remove-product-from-product-group/:id/:productId').delete(removeProductFromProductGroup);

router.route('/search-product-groups').get(searchProductGroups);

export default router