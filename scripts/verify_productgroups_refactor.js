import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Fix for __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load env vars
dotenv.config({ path: join(__dirname, '../.env') });

// Import Models
import ProductGroup from '../models/productGroups.schema.js';
import BestSeller from '../models/bestSellingProducts.schema.js';
import Brand from '../models/brand.schema.js';
import Category from '../models/category.schema.js';
import SubCategory from '../models/subCategory.schema.js';
import SubCategoryTwo from '../models/subCategoryTwo.schema.js';
import Product from '../models/products.schema.js';

// Import Controllers
import {
    getProductGroupsByCategorySlugs,
    searchProductGroups
} from '../controllers/productGroups.controller.js';

// Mock Response Object
const mockRes = () => {
    const res = {};
    res.status = (code) => {
        res.statusCode = code;
        return res;
    };
    res.json = (data) => {
        res.jsonData = data;
        return res;
    };
    return res;
};

const connectDb = async () => {
    try {
        await mongoose.connect(process.env.MONGO_DB_URI);
        console.log("MongoDB connected");
    } catch (error) {
        console.error("DB Connection Error:", error);
        process.exit(1);
    }
};

const verifyRefactor = async () => {
    console.log("Starting ProductGroups Verification...");

    try {
        // 1. Get Test Data (Brand/Category)
        const brand = await Brand.findOne().select('slug name');
        const category = await Category.findOne().select('slug name');

        console.log(`Test Data: Brand=${brand?.name} (${brand?.slug}), Category=${category?.name} (${category?.slug})`);

        // ---------------------------------------------------------
        // TEST 1: getProductGroupsByCategorySlugs (BestSeller)
        // ---------------------------------------------------------
        console.log("\n--- TEST 1: getProductGroupsByCategorySlugs (BestSeller) ---");
        const req1 = {
            query: {
                brandSlug: brand?.slug || 'unknown',
                categorySlug: category?.slug, // Optional
                sortBy: 'BestSeller',
                page: 1,
                limit: 5
            }
        };
        const res1 = mockRes();
        await getProductGroupsByCategorySlugs(req1, res1);

        const data1 = res1.jsonData?.data || res1.jsonData?.products; // Check both structures as wrapper might differ
        // ApiResponse wrapper usually puts data in `data` property, but my controller put it in `response` object which is passed to ApiResponse.
        // Let's check ApiResponse structure: `new ApiResponse(200, response, ...)` -> `this.data = response`.
        // So `res1.jsonData.data` should hold the object with `products`, `pagination`.

        if (!res1.jsonData?.data?.products) {
            console.error("FAIL: No products array in response", res1.jsonData);
        } else {
            console.log(`Returned ${res1.jsonData.data.products.length} products.`);
            // Verify Sort
            const products = res1.jsonData.data.products;
            // Check image normalization
            if (products.length > 0) {
                const first = products[0];
                console.log("First Product Image:", first.images);
                if (first.images && !first.images.startsWith('https://d2x8')) {
                    console.warn("WARNING: Image URL might not be normalized correctly:", first.images);
                } else {
                    console.log("Image URL Normalized verified.");
                }
            }
        }

        // ---------------------------------------------------------
        // TEST 2: searchProductGroups (BestSeller)
        // ---------------------------------------------------------
        console.log("\n--- TEST 2: searchProductGroups (BestSeller) ---");
        const req2 = {
            query: {
                sortBy: 'BestSeller',
                limit: 5
            }
        };
        const res2 = mockRes();
        await searchProductGroups(req2, res2);


        // Controller: `const response = { ... data: productGroupsProcessed ... }`
        // `res.status(200).json(response)` (Not wrapped in ApiResponse in my code? checking...)
        // In searchProductGroups replacement: `return res.status(200).json(response);`
        // Response object has `data`.
        // So `res2.jsonData.data` is the array? Or `res2.jsonData` IS the response?
        // `res.json(response)` sets `res.jsonData = response`.
        // So `res2.jsonData.data` should be the array.

        if (!res2.jsonData?.data) {
            console.error("FAIL: No data in response", res2.jsonData);
        } else {
            const products = res2.jsonData.data;
            console.log(`Returned ${products.length} BestSeller products from Search.`);
            if (products.length > 0) {
                // Check BestSeller sort (indirectly via logging)
                console.log(`Top 3 items:`);
                console.log(products.slice(0, 3).map(p => ` - ${p.name} (Qty: ${p.sellingQuantity}, BS: ${p.isBestSeller}, Img: ${p.images})`).join('\n'));
                if (products[0].images === null) console.error("WARNING: First item has NULL images!");
                if (products[0].allImages.length === 0) console.error("WARNING: First item has EMPTY allImages!");
            }
        }

        // ---------------------------------------------------------
        // TEST 3: searchProductGroups (Text Search)
        // ---------------------------------------------------------
        console.log("\n--- TEST 3: searchProductGroups (Text: 'apple') ---");
        const req3 = {
            query: {
                q: 'apple', // Common test term
                limit: 5
            }
        };
        const res3 = mockRes();
        await searchProductGroups(req3, res3);

        if (res3.jsonData?.data) {
            console.log(`Returned ${res3.jsonData.data.length} results for 'apple'.`);
            res3.jsonData.data.slice(0, 3).forEach(p => console.log(` - ${p.ProductName || p.name}`));
        } else {
            console.log("No results for 'apple'.");
        }

    } catch (error) {
        console.error("Verification Test Failed:", error);
    } finally {
        await mongoose.connection.close();
    }
};

await connectDb();
await verifyRefactor();
