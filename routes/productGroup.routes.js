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
    searchProductGroups,
    getProductGroupsByFilters,
    checkProductGroupsBulkStock,
    getProductGroupsByCategorySlugs,
    getProductGroupByName,
    getProductGroupsBySkus
} from "../controllers/productGroups.controller.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { Imageupload, upload } from "../middlewares/multer.middleware.js";



const router = Router();

router.route('/create-product-group').post(
    verifyAdmin,
    Imageupload.fields([
        { name: "productGroupThumbnail", maxCount: 1 },
        { name: "images" }
    ]),
    createProductGroup
);

router.route('/update-product-group/:id').put(
    verifyAdmin,
    Imageupload.fields([
        { name: "productGroupThumbnail", maxCount: 1 },
        { name: "images" }
    ]),
    updateProductGroup);

router.route('/get-product-group/:id').get(getProductGroupById);

router.route('/get-product-group-by-slug/:slug').get(getProductGroupBySlug);

router.route('/get-all-product-groups').get(getAllProductGroups);

router.route('/delete-product-group/:id').delete(deleteProductGroup);

router.route('/get-products-of-product-group/:id').get(getProductsOfProductGroup);

router.route('/remove-product-from-product-group/:id/:productId').delete(removeProductFromProductGroup);

router.route('/search-product-groups').get(searchProductGroups);

router.route('/get-product-groups-by-filters').get(getProductGroupsByFilters);

router.route('/check-bulk-stock').post(checkProductGroupsBulkStock)

router.route('/get-product-groups-by-category-slugs').get(getProductGroupsByCategorySlugs);

router.route('/get-product-group-by-name').post(getProductGroupByName);

router.route('/get-product-group-by-skus').post(getProductGroupsBySkus);


export default router