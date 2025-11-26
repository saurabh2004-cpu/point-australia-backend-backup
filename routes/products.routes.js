import {
    createProduct,
    getAllProducts,
    getProductById,
    getProductBySku,
    updateProduct,
    deleteProduct,
    importProducts,
    exportProductsCSV,
    getProductsPackTypes,
    importProductsImages,
    getAllProductsDashboard,
    getProductsByFilters,
    getSearchSuggestions,
    searchProducts,
    checkBulkStock,
    exportProductsByCategories,
    getProductsByCategorySlugs,
    getProductByName,
    changeProductStatus
} from "../controllers/product.controller.js";
import { Router } from "express";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { Imageupload, upload } from "../middlewares/multer.middleware.js";

const router = Router();

router.route('/create-product').post(
    verifyAdmin,
    Imageupload.fields([
        { name: "thumbnail", maxCount: 1 },
        { name: "images", maxCount: 10 }
    ]),
    createProduct
);

router.route('/get-all-products').get(getAllProducts);

router.route('/get-all-products-dashboard').get(getAllProductsDashboard);

router.route('/get-product/:id').get(getProductById);

router.route('/get-product-by-sku/:sku').get(getProductBySku);

router.route('/update-product/:id').put(
    verifyAdmin,
    Imageupload.fields([
        { name: 'thumbnail', maxCount: 1 },
        { name: 'images', maxCount: 10 },
        // Dynamic fields for replacement images
        { name: 'replaceImage_0', maxCount: 1 },
        { name: 'replaceImage_1', maxCount: 1 },
        { name: 'replaceImage_2', maxCount: 1 },
        { name: 'replaceImage_3', maxCount: 1 },
        { name: 'replaceImage_4', maxCount: 1 },
        { name: 'replaceImage_5', maxCount: 1 },
        { name: 'replaceImage_6', maxCount: 1 },
        { name: 'replaceImage_7', maxCount: 1 },
        { name: 'replaceImage_8', maxCount: 1 },
        { name: 'replaceImage_9', maxCount: 1 },
        { name: 'replaceImage_10', maxCount: 1 }
    ]),
    updateProduct
);

router.route('/delete-product/:id').delete(verifyAdmin, deleteProduct);

router.route('/get-products-pack-types/:sku').get(getProductsPackTypes);

router.route('/import-products').post(
    verifyAdmin,
    upload.single('products'),
    importProducts
);

router.route('/import-product-images').post(
    verifyAdmin,
    upload.array('images'),
    importProductsImages
);

router.route('/export-products').get(verifyAdmin, exportProductsCSV);

router.route('/get-products-by-filters').get(getProductsByFilters)

router.route('/get-search-suggestions').get(getSearchSuggestions)

router.route('/search-products').get(searchProducts)

router.route('/check-bulk-stock').post(checkBulkStock)

router.route('/export-products-by-categories').get(verifyAdmin, exportProductsByCategories);

router.route('/get-products-by-category-slugs').get(getProductsByCategorySlugs);

router.route('/get-product-by-name').post(getProductByName);

router.route('/change-product-status').post(changeProductStatus)

export default router
