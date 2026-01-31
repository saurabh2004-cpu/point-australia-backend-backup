// controllers/productController.js
import Product from "../models/products.schema.js";
import PricingGroups from "../models/pricingGroups.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import PacksType from "../models/packsTypes.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import csv from "csv-parser";
import fs from "fs";
import mongoose from "mongoose";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import BestSeller from "../models/bestSellingProducts.schema.js";
import ProductGroup from "../models/productGroups.schema.js";
import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import ItemBadge from "../models/badge.schema.js";
import { s3 } from '../app.js';
import { getProductImagesPaths, getSignedImageUrl } from "../utils/helper.js";
import { getExtensionFromMime } from "../utils/helper.js";
import Tax from "../models/tax.schema.js";
import { compare } from "bcrypt";
import CSVProcessor from "../utils/csvProcessor.js";
import { invalidateImageFromCloudFront } from "../utils/helper.js";


// Create a new product
const createProduct = async (req, res) => {
    try {
        const {
            sku,
            ProductName,
            eachPrice,
            stockLevel,
            typesOfPacks,
            pricingGroup,
            commerceCategoriesOne,
            commerceCategoriesTwo,
            commerceCategoriesThree,
            commerceCategoriesFour,
            storeDescription,
            pageTitle,
            eachBarcodes,
            packBarcodes,
            taxable,
            comparePrice,
            sequence
        } = req.body;

        console.log("Creating product:", req.body);
        console.log("Files received:", req.files);

        // Validate required fields
        if (!sku || !ProductName || eachPrice === undefined) {
            throw new ApiError(400, "SKU, Product Name, and Each Price are required");
        }

        // Check if product with same SKU already exists
        const existingProduct = await Product.findOne({
            sku: sku.toUpperCase()?.trim()
        });

        if (existingProduct) {
            throw new ApiError(400, "Product with this SKU already exists");
        }

        // Validate referenced documents exist
        let pricingGroupId = null;
        if (pricingGroup && pricingGroup !== "") {
            const pricingGroupExists = await PricingGroups.findById(pricingGroup);
            if (!pricingGroupExists) {
                throw new ApiError(400, "Pricing Group not found");
            }
            pricingGroupId = pricingGroupExists._id;
        }

        // Validate commerce categories arrays
        const validateCategoryArray = async (categoryIds, Model, fieldName) => {
            if (!categoryIds || categoryIds.length === 0) return [];

            const ids = Array.isArray(categoryIds) ? categoryIds : [categoryIds];
            const validIds = [];

            for (const id of ids) {
                if (id && id !== "") {
                    if (!mongoose.Types.ObjectId.isValid(id)) {
                        throw new ApiError(400, `Invalid ${fieldName} ID: ${id}`);
                    }

                    const exists = await Model.findById(id);
                    if (!exists) {
                        throw new ApiError(400, `${fieldName} not found: ${id}`);
                    }
                    validIds.push(id);
                }
            }

            return validIds;
        };

        // Validate all commerce categories
        const validBrandIds = await validateCategoryArray(commerceCategoriesOne, Brand, "Brand");
        const validCategoryIds = await validateCategoryArray(commerceCategoriesTwo, Category, "Category");
        const validSubCategoryIds = await validateCategoryArray(commerceCategoriesThree, SubCategory, "Sub Category");
        const validSubCategoryTwoIds = await validateCategoryArray(commerceCategoriesFour, SubCategoryTwo, "Sub Category Two");

        // Handle typesOfPacks array
        let packTypesObjects = [];
        if (typesOfPacks) {
            const packsArray = Array.isArray(typesOfPacks) ? typesOfPacks : [typesOfPacks];
            for (const pack of packsArray) {
                if (pack && pack !== "") {
                    const objectId = mongoose.Types.ObjectId.isValid(pack) ? pack : null;
                    if (!objectId) {
                        throw new ApiError(400, `Invalid pack type ID: ${pack}`);
                    }
                    const packsTypeExists = await PacksType.findById(objectId);
                    if (!packsTypeExists) {
                        throw new ApiError(400, `Packs Type not found: ${pack}`);
                    }
                    packTypesObjects.push(packsTypeExists._id);
                }
            }
        }

        const imageUrls = [];

        // Handle thumbnail upload
        if (req.files?.thumbnail?.[0]) {
            const thumbnailFile = req.files.thumbnail[0];
            const ext = getExtensionFromMime(thumbnailFile.mimetype);
            const thumbnailKey = `product-images/${sku.toUpperCase().trim()}_1.${ext}`;

            const thumbnailCommand = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: thumbnailKey,
                Body: thumbnailFile.buffer,
                ContentType: thumbnailFile.mimetype,
            });

            await s3.send(thumbnailCommand);
            thumbnailFile.buffer = null;
            const thumbnailUrl = `${sku.toUpperCase().trim()}_1.${ext}`;
            if (thumbnailUrl) {
                imageUrls.push(thumbnailUrl);
            }
        }

        // Handle additional images upload
        if (req.files?.images) {
            const imageFiles = req.files.images;
            for (let i = 0; i < imageFiles.length; i++) {
                const file = imageFiles[i];
                const ext = getExtensionFromMime(file.mimetype);
                const key = `product-images/${sku.toUpperCase().trim()}_${i + 2}.${ext}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                file.buffer = null;
                const fileUrl = `${sku.toUpperCase().trim()}_${i + 2}.${ext}`;
                console.log("Image uploaded to S3:", fileUrl);
                imageUrls.push(fileUrl);
            }
        }

        // Create new product with arrays
        const product = await Product.create({
            sku: sku.toUpperCase().trim(),
            ProductName: ProductName.trim(),
            eachPrice: parseFloat(eachPrice),
            stockLevel: parseInt(stockLevel) || 0,
            typesOfPacks: packTypesObjects,
            pricingGroup: pricingGroupId || null,
            commerceCategoriesOne: validBrandIds,
            commerceCategoriesTwo: validCategoryIds,
            commerceCategoriesThree: validSubCategoryIds,
            commerceCategoriesFour: validSubCategoryTwoIds,
            storeDescription: storeDescription?.trim() || '',
            pageTitle: pageTitle?.trim() || '',
            eachBarcodes: eachBarcodes?.trim() || '',
            packBarcodes: packBarcodes?.trim() || '',
            images: imageUrls,
            comparePrice: comparePrice || null,
            sequence: sequence || null,
            taxable: taxable || false,
            taxPercentages: 0 // Will be updated if taxable is true
        });

        // Handle tax if taxable
        if (taxable) {
            const taxExists = await Tax.find({});
            if (taxExists.length > 0) {
                product.taxable = true;
                product.taxPercentages = taxExists[0]?.percentage || 0;
                await product.save();
            }
        }

        // Populate references for response
        await product.populate([
            { path: 'pricingGroup' },
            { path: 'commerceCategoriesOne' },
            { path: 'commerceCategoriesTwo' },
            { path: 'commerceCategoriesThree' },
            { path: 'commerceCategoriesFour' },
            { path: 'typesOfPacks' }
        ]);

        res.status(201).json(
            new ApiResponse(200, product, "Product created successfully")
        );

    } catch (error) {
        console.error("Error creating product:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get all products with pagination and filtering frontend
const getAllProducts = async (req, res) => {

    try {
        // Get query parameters with defaults
        const page = parseInt(req.query.page) || 1
        const limit = parseInt(req.query.limit) || 12
        const sortBy = req.query.sortBy || 'createdAt'
        const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1

        // Calculate skip value for pagination
        const skip = (page - 1) * limit

        // Build sort object
        const sortOptions = {}
        sortOptions[sortBy] = sortOrder

        // Get total count for pagination
        const totalProducts = await Product.countDocuments({})

        // Get products with pagination and sorting
        const products = await Product.find({})
            .populate([
                { path: "pricingGroup" },
                { path: "commerceCategoriesOne" },
                { path: "commerceCategoriesTwo" },
                { path: "commerceCategoriesThree" },
                { path: "typesOfPacks" },
            ])
            .sort(sortOptions)
            .skip(skip)
            .limit(limit)

        if (!products || products.length === 0) {
            return res
                .status(404)
                .json(new ApiResponse(404, null, "Products not found"))
        }

        // Attach S3 URLs
        const productsWithImageUrls = await Promise.all(
            products.map(async (p) => {
                const obj = p.toObject();

                const sku1Images = p.images.filter(img => img.includes("_1"));

                if (sku1Images.length > 0) {
                    obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`
                } else {
                    obj.images = [];
                }

                return obj;
            })
        );

        // Calculate pagination info
        const totalPages = Math.ceil(totalProducts / limit)
        const hasNextPage = page < totalPages
        const hasPrevPage = page > 1

        const responseData = {
            products: productsWithImageUrls,
            pagination: {
                currentPage: page,
                totalPages: totalPages,
                totalProducts: totalProducts,
                hasNextPage: hasNextPage,
                hasPrevPage: hasPrevPage,
                limit: limit
            }
        }

        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    responseData,
                    "Products fetched successfully"
                )
            );
    } catch (error) {
        throw new ApiError(
            error.statusCode || 500,
            error.message || "Internal server error"
        );
    }
};

const getAllProductsDashboard = async (req, res) => {
    // await Product.deleteMany({});
    // return res.status(200).json(new ApiResponse(200, null, "Products deleted successfully"));
    try {
        // Get sorting parameters (optional)
        const sortBy = req.query.sortBy || 'createdAt'
        const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1

        // Build sort object
        const sortOptions = {}
        sortOptions[sortBy] = sortOrder

        // Get all products with sorting
        const products = await Product.find({})
            .populate([
                { path: "pricingGroup" },
                { path: "commerceCategoriesOne" },
                { path: "commerceCategoriesTwo" },
                { path: "commerceCategoriesThree" },
                { path: "commerceCategoriesFour" },
                { path: "typesOfPacks" },
                { path: "badge" }
            ])
            .sort(sortOptions)

        if (!products || products.length === 0) {
            return res
                .json(new ApiResponse(404, null, "Products not found"))
        }

        // Attach S3 URLs for thumbnail images
        const productsWithImageUrls = await Promise.all(
            products.map(async (p) => {
                const obj = p.toObject();

                const sku1Images = p.images.filter(img => img.includes("_1"));

                if (sku1Images.length > 0) {
                    obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`
                } else {
                    obj.images = [];
                }

                return obj;
            })
        );

        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    productsWithImageUrls,
                    "Products fetched successfully"
                )
            );
    } catch (error) {
        throw new ApiError(
            error.statusCode || 500,
            error.message || "Internal server error"
        );
    }
};

//get product by id
const getProductById = async (req, res) => {
    try {
        const { id } = req.params;

        const product = await Product.findById(id)
            .populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('typesOfPacks')
            .populate('commerceCategoriesFour')
            .populate('badge');

        if (!product) {
            throw new ApiError(404, "Product not found");
        }



        // Convert product to plain object and add full S3 URLs
        const productObj = product.toObject();

        if (productObj.images && productObj.images.length > 0) {
            productObj.images = productObj.images.map(
                (img) =>
                    `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
            );
        } else {
            productObj.images = [];
        }

        res.status(200).json(
            new ApiResponse(200, productObj, "Product retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getProductByName = async (req, res) => {
    try {
        const { name } = req.body;

        console.log("Original name param:", name);

        if (!name) {
            throw new ApiError(400, "Product name is required");
        }

        // Decode URL parameter
        const decodedName = decodeURIComponent(name);

        // Replace hyphens with spaces for the search
        const searchName = decodedName.replace(/-/g, ' ').trim();

        console.log("Search name:", searchName);

        // First, try exact match with the decoded name (case insensitive)
        let product = await Product.findOne({
            ProductName: {
                $regex: `^${searchName}$`,
                $options: "i"
            }
        })
            .populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('commerceCategoriesFour')
            .populate('typesOfPacks')
            .populate('badge');

        console.log("Exact match result:", product ? "Found" : "Not found");

        // If not found, try with the original hyphenated name
        if (!product) {
            console.log("Trying with original hyphenated name...");
            product = await Product.findOne({
                ProductName: {
                    $regex: `^${decodedName}$`,
                    $options: "i"
                }
            })
                .populate('pricingGroup', 'name slug')
                .populate('commerceCategoriesOne', 'name slug')
                .populate('commerceCategoriesTwo', 'name slug')
                .populate('commerceCategoriesThree', 'name slug')
                .populate('commerceCategoriesFour')
                .populate('typesOfPacks')
                .populate('badge');

            console.log("Hyphenated match result:", product ? "Found" : "Not found");
        }

        // If still not found, try partial matching without regex escaping
        if (!product) {
            console.log("Trying partial match without regex escaping...");
            product = await Product.findOne({
                ProductName: {
                    $regex: searchName,
                    $options: "i"
                }
            })
                .populate('pricingGroup', 'name slug')
                .populate('commerceCategoriesOne', 'name slug')
                .populate('commerceCategoriesTwo', 'name slug')
                .populate('commerceCategoriesThree', 'name slug')
                .populate('commerceCategoriesFour')
                .populate('typesOfPacks')
                .populate('badge');

            console.log("Partial match result:", product ? "Found" : "Not found");
        }

        // If still not found, try with special characters handled differently
        if (!product) {
            console.log("Trying with special character handling...");

            // Create a search pattern that handles special characters literally
            const literalSearch = searchName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

            product = await Product.findOne({
                ProductName: {
                    $regex: `^${literalSearch}$`,
                    $options: "i"
                }
            })
                .populate('pricingGroup', 'name slug')
                .populate('commerceCategoriesOne', 'name slug')
                .populate('commerceCategoriesTwo', 'name slug')
                .populate('commerceCategoriesThree', 'name slug')
                .populate('commerceCategoriesFour')
                .populate('typesOfPacks')
                .populate('badge');

            console.log("Literal match result:", product ? "Found" : "Not found");
        }

        // If still not found, try word-by-word matching
        if (!product) {
            console.log("Trying word-by-word matching...");

            const words = searchName.split(/\s+/).filter(word => word.length > 0);

            if (words.length > 0) {
                // Build a query that matches all words in any order
                const wordPatterns = words.map(word => ({
                    ProductName: { $regex: word, $options: "i" }
                }));

                product = await Product.findOne({
                    $and: wordPatterns
                })
                    .populate('pricingGroup', 'name slug')
                    .populate('commerceCategoriesOne', 'name slug')
                    .populate('commerceCategoriesTwo', 'name slug')
                    .populate('commerceCategoriesThree', 'name slug')
                    .populate('commerceCategoriesFour')
                    .populate('typesOfPacks')
                    .populate('badge');

                console.log("Word-by-word result:", product ? "Found" : "Not found");
            }
        }

        // Final attempt: try with MongoDB text search if you have text index
        if (!product) {
            console.log("Trying text search...");

            try {
                product = await Product.findOne({
                    $text: { $search: searchName }
                })
                    .populate('pricingGroup', 'name slug')
                    .populate('commerceCategoriesOne', 'name slug')
                    .populate('commerceCategoriesTwo', 'name slug')
                    .populate('commerceCategoriesThree', 'name slug')
                    .populate('commerceCategoriesFour')
                    .populate('typesOfPacks')
                    .populate('badge');

                console.log("Text search result:", product ? "Found" : "Not found");
            } catch (textSearchError) {
                console.log("Text search not available or failed:", textSearchError.message);
            }
        }

        if (!product) {
            // Debug: log all products to see what's in the database
            console.log("Searching in all products...");
            const allProducts = await Product.find({}, 'ProductName sku').limit(10);
            console.log("Sample products in database:", allProducts.map(p => ({
                name: p.ProductName,
                sku: p.sku
            })));

            throw new ApiError(404, `Product not found: ${searchName}`);
        }

        // Convert to plain JS object to manipulate fields
        const productObj = product.toObject();

        // console.log("product by the name", productObj);

        if (productObj.typesOfPacks && productObj.typesOfPacks.length > 0) {
            productObj.typesOfPacks.sort((a, b) => {
                const quantityA = parseInt(a.quantity) || 0;
                const quantityB = parseInt(b.quantity) || 0;
                return quantityA - quantityB;
            });
        }

        // Add full image URLs if exist
        if (productObj.images && productObj.images.length > 0) {
            productObj.images = productObj.images.map(
                (img) =>
                    `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
            );
        } else {
            productObj.images = [];
        }

        res.status(200).json(
            new ApiResponse(200, productObj, "Product retrieved successfully")
        );

    } catch (error) {
        console.error("Error in getProductByName:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


// Get product by SKU
const getProductBySku = async (req, res) => {
    try {
        const { sku } = req.params;

        const product = await Product.findOne({ sku: sku.toUpperCase() })
            .populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('typesOfPacks', 'name');

        if (!product) {
            // throw new ApiError(404, "Product not found");
            return new ApiResponse(404, null, "Product not found");
        }

        if (productObj.typesOfPacks && productObj.typesOfPacks.length > 0) {
            productObj.typesOfPacks.sort((a, b) => {
                const quantityA = parseInt(a.quantity) || 0;
                const quantityB = parseInt(b.quantity) || 0;
                return quantityA - quantityB;
            });
        }

        res.status(200).json(
            new ApiResponse(200, product, "Product retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// const updateProduct = async (req, res) => {
//     try {
//         const { id } = req.params;
//         const updateData = req.body;

//         console.log("Update data received:", updateData);

//         // Find product
//         const product = await Product.findById(id);
//         if (!product) {
//             throw new ApiError(404, "Product not found");
//         }

//         // **FIX: Handle empty commerce categories properly**
//         // Check for empty array markers and convert to empty arrays
//         const commerceCategoryFields = [
//             'commerceCategoriesOne',
//             'commerceCategoriesTwo',
//             'commerceCategoriesThree',
//             'commerceCategoriesFour'
//         ];

//         commerceCategoryFields.forEach(field => {
//             // If field exists in updateData
//             if (field in updateData) {
//                 // Check if it's an array
//                 if (Array.isArray(updateData[field])) {
//                     // Already an array, keep as is
//                     return;
//                 }

//                 // Check if it's a string representation of empty array
//                 if (typeof updateData[field] === 'string') {
//                     if (updateData[field] === '[]' || updateData[field] === '') {
//                         updateData[field] = [];
//                     } else if (updateData[field].startsWith('[') && updateData[field].endsWith(']')) {
//                         // Try to parse JSON array
//                         try {
//                             const parsed = JSON.parse(updateData[field]);
//                             if (Array.isArray(parsed)) {
//                                 updateData[field] = parsed;
//                             }
//                         } catch (error) {
//                             console.warn(`Could not parse ${field} as JSON:`, updateData[field]);
//                             // If it's a single value, convert to array
//                             updateData[field] = [updateData[field]];
//                         }
//                     } else {
//                         // Single value, convert to array
//                         updateData[field] = [updateData[field]];
//                     }
//                 }
//             } else {
//                 // Field not provided, remove it from updateData to keep existing value
//                 delete updateData[field];
//             }
//         });

//         console.log("Processed commerce categories:", {
//             catOne: updateData.commerceCategoriesOne,
//             catTwo: updateData.commerceCategoriesTwo,
//             catThree: updateData.commerceCategoriesThree,
//             catFour: updateData.commerceCategoriesFour
//         });

//         // **FIX: Convert empty strings to null for ObjectId fields**
//         const objectIdFields = ['pricingGroup', 'badge'];

//         objectIdFields.forEach(field => {
//             if (updateData[field] === '' || updateData[field] === 'null') {
//                 updateData[field] = null;
//             }
//         });

//         // Check for duplicate SKU if SKU is being updated
//         if (updateData.sku && updateData.sku !== product.sku) {
//             const existingProduct = await Product.findOne({
//                 sku: updateData.sku.toUpperCase().trim(),
//                 _id: { $ne: id }
//             });

//             if (existingProduct) {
//                 throw new ApiError(400, "Product with this SKU already exists");
//             }
//         }

//         // Validate referenced documents - only if they have values
//         if (updateData.pricingGroup && updateData.pricingGroup !== 'null') {
//             const pricingGroupExists = await PricingGroups.findById(updateData.pricingGroup);
//             if (!pricingGroupExists) {
//                 throw new ApiError(400, "Pricing Group not found");
//             }
//         }

//         // ✅ UPDATED: Validate commerce categories arrays
//         const validateCategoryArray = async (categoryIds, Model, fieldName) => {
//             // If categoryIds is undefined, return undefined (don't update)
//             if (categoryIds === undefined) {
//                 return undefined;
//             }

//             // If it's an empty array, return empty array (remove all)
//             if (Array.isArray(categoryIds) && categoryIds.length === 0) {
//                 return [];
//             }

//             // Handle both string (single value) and array
//             const ids = Array.isArray(categoryIds) ? categoryIds : [categoryIds];
//             const validIds = [];

//             for (const id of ids) {
//                 if (id && id !== '' && id !== 'null') {
//                     if (!mongoose.Types.ObjectId.isValid(id)) {
//                         throw new ApiError(400, `Invalid ${fieldName} ID: ${id}`);
//                     }

//                     const exists = await Model.findById(id);
//                     if (!exists) {
//                         throw new ApiError(400, `${fieldName} not found: ${id}`);
//                     }
//                     validIds.push(id);
//                 }
//             }

//             return validIds;
//         };

//         // ✅ FIXED: Always validate commerce categories if they exist in updateData
//         // This ensures empty arrays are properly set
//         if ('commerceCategoriesOne' in updateData) {
//             updateData.commerceCategoriesOne = await validateCategoryArray(
//                 updateData.commerceCategoriesOne,
//                 Brand,
//                 "Brand"
//             );
//         }

//         if ('commerceCategoriesTwo' in updateData) {
//             updateData.commerceCategoriesTwo = await validateCategoryArray(
//                 updateData.commerceCategoriesTwo,
//                 Category,
//                 "Category"
//             );
//         }

//         if ('commerceCategoriesThree' in updateData) {
//             updateData.commerceCategoriesThree = await validateCategoryArray(
//                 updateData.commerceCategoriesThree,
//                 SubCategory,
//                 "Sub Category"
//             );
//         }

//         if ('commerceCategoriesFour' in updateData) {
//             updateData.commerceCategoriesFour = await validateCategoryArray(
//                 updateData.commerceCategoriesFour,
//                 SubCategoryTwo,
//                 "Sub Category Two"
//             );
//         }

//         // Validate badge
//         if (updateData.badge && updateData.badge !== 'null') {
//             const badgeExists = await ItemBadge.findById(updateData.badge);
//             if (!badgeExists) {
//                 throw new ApiError(400, "Badge not found");
//             }
//         }

//         // ✅ FIXED: Handle typesOfPacks array - allow empty array
//         if (updateData.typesOfPacks !== undefined) {
//             let packTypesObjects = [];

//             // Check if it's an empty array marker
//             if (updateData.typesOfPacks === '[]' || updateData.typesOfPacks === '') {
//                 packTypesObjects = [];
//             } else if (updateData.typesOfPacks && updateData.typesOfPacks.length > 0) {
//                 const packsArray = Array.isArray(updateData.typesOfPacks)
//                     ? updateData.typesOfPacks
//                     : [updateData.typesOfPacks];

//                 for (const pack of packsArray) {
//                     if (pack && pack !== '' && pack !== 'null') {
//                         const objectId = mongoose.Types.ObjectId.isValid(pack) ? pack : null;
//                         if (!objectId) {
//                             throw new ApiError(400, `Invalid pack type ID: ${pack}`);
//                         }
//                         const packsTypeExists = await PacksType.findById(objectId);
//                         if (!packsTypeExists) {
//                             throw new ApiError(400, `Packs Type not found: ${pack}`);
//                         }
//                         packTypesObjects.push(packsTypeExists._id);
//                     }
//                 }
//             }

//             updateData.typesOfPacks = packTypesObjects;
//         }

//         // Handle taxable field and tax percentages
//         if (updateData.taxable !== undefined) {
//             if (typeof updateData.taxable === 'string') {
//                 updateData.taxable = updateData.taxable.toLowerCase() === 'true';
//             }

//             if (updateData.taxable) {
//                 const taxExists = await Tax.findOne({});
//                 if (!taxExists) {
//                     updateData.taxable = false;
//                     updateData.taxPercentages = 0;
//                 } else {
//                     updateData.taxPercentages = taxExists?.percentage;
//                 }
//             } else {
//                 updateData.taxPercentages = 0;
//                 updateData.taxable = false;
//             }
//         }

//         // Handle sequence field
//         if (updateData.sequence !== undefined) {
//             if (updateData.sequence === '' || updateData.sequence === null || updateData.sequence === 'null') {
//                 updateData.sequence = null;
//             } else {
//                 updateData.sequence = parseInt(updateData.sequence);
//             }
//         }

//         // Handle image deletions and uploads (keep your existing code)
//         // ... [Your existing image handling code] ...

//         // Clean and format update data
//         if (updateData.sku) updateData.sku = updateData.sku.toUpperCase().trim();
//         if (updateData.ProductName) updateData.ProductName = updateData.ProductName.trim();
//         if (updateData.eachPrice) updateData.eachPrice = parseFloat(updateData.eachPrice);
//         if (updateData.stockLevel) updateData.stockLevel = parseInt(updateData.stockLevel);
//         if (updateData.comparePrice !== undefined) {
//             updateData.comparePrice = updateData.comparePrice === '' ? null : parseFloat(updateData.comparePrice);
//         }

//         // Remove temporary fields
//         delete updateData.imagesToDelete;

//         console.log("Final update data before save:", updateData);

//         // ✅ FIXED: Use findByIdAndUpdate with $set to properly update arrays
//         const updatedProduct = await Product.findByIdAndUpdate(
//             id,
//             { $set: updateData },
//             {
//                 new: true,
//                 runValidators: true,
//                 // This ensures empty arrays are properly saved
//                 setDefaultsOnInsert: true
//             }
//         ).populate([
//             { path: 'pricingGroup', select: 'name slug' },
//             { path: 'commerceCategoriesOne', select: 'name slug' },
//             { path: 'commerceCategoriesTwo', select: 'name slug' },
//             { path: 'commerceCategoriesThree', select: 'name slug' },
//             { path: 'commerceCategoriesFour', select: 'name slug' },
//             { path: 'typesOfPacks', select: 'name' },
//             { path: 'badge', select: 'name text' }
//         ]);

//         res.status(200).json(
//             new ApiResponse(200, updatedProduct, "Product updated successfully")
//         );

//     } catch (error) {
//         console.error("Error updating product:", error);
//         throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
//     }
// };


const updateProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const updateData = req.body;

        // console.log("Update data received:", updateData);
        // console.log("Files received:", req.files);

        // Find product
        const product = await Product.findById(id);
        if (!product) {
            throw new ApiError(404, "Product not found");
        }

        // **FIX: Handle empty commerce categories properly**
        const commerceCategoryFields = [
            'commerceCategoriesOne',
            'commerceCategoriesTwo',
            'commerceCategoriesThree',
            'commerceCategoriesFour'
        ];

        commerceCategoryFields.forEach(field => {
            if (field in updateData) {
                if (Array.isArray(updateData[field])) {
                    return;
                }

                if (typeof updateData[field] === 'string') {
                    if (updateData[field] === '[]' || updateData[field] === '') {
                        updateData[field] = [];
                    } else if (updateData[field].startsWith('[') && updateData[field].endsWith(']')) {
                        try {
                            const parsed = JSON.parse(updateData[field]);
                            if (Array.isArray(parsed)) {
                                updateData[field] = parsed;
                            }
                        } catch (error) {
                            console.warn(`Could not parse ${field} as JSON:`, updateData[field]);
                            updateData[field] = [updateData[field]];
                        }
                    } else {
                        updateData[field] = [updateData[field]];
                    }
                }
            }
        });

        console.log("Processed commerce categories:", {
            catOne: updateData.commerceCategoriesOne,
            catTwo: updateData.commerceCategoriesTwo,
            catThree: updateData.commerceCategoriesThree,
            catFour: updateData.commerceCategoriesFour
        });

        const objectIdFields = ['pricingGroup', 'badge'];

        objectIdFields.forEach(field => {
            if (updateData[field] === '' || updateData[field] === 'null') {
                updateData[field] = null;
            }
        });

        // Check for duplicate SKU
        if (updateData.sku && updateData.sku !== product.sku) {
            const existingProduct = await Product.findOne({
                sku: updateData.sku.toUpperCase().trim(),
                _id: { $ne: id }
            });

            if (existingProduct) {
                throw new ApiError(400, "Product with this SKU already exists");
            }
        }

        // Validate pricing group
        if (updateData.pricingGroup && updateData.pricingGroup !== 'null') {
            const pricingGroupExists = await PricingGroups.findById(updateData.pricingGroup);
            if (!pricingGroupExists) {
                throw new ApiError(400, "Pricing Group not found");
            }
        }

        // Validate commerce categories arrays
        const validateCategoryArray = async (categoryIds, Model, fieldName) => {
            if (categoryIds === undefined) {
                return undefined;
            }

            if (Array.isArray(categoryIds) && categoryIds.length === 0) {
                return [];
            }

            const ids = Array.isArray(categoryIds) ? categoryIds : [categoryIds];
            const validIds = [];

            for (const id of ids) {
                if (id && id !== '' && id !== 'null') {
                    if (!mongoose.Types.ObjectId.isValid(id)) {
                        throw new ApiError(400, `Invalid ${fieldName} ID: ${id}`);
                    }

                    const exists = await Model.findById(id);
                    if (!exists) {
                        throw new ApiError(400, `${fieldName} not found: ${id}`);
                    }
                    validIds.push(id);
                }
            }

            return validIds;
        };

        if ('commerceCategoriesOne' in updateData) {
            updateData.commerceCategoriesOne = await validateCategoryArray(
                updateData.commerceCategoriesOne,
                Brand,
                "Brand"
            );
        }

        if ('commerceCategoriesTwo' in updateData) {
            updateData.commerceCategoriesTwo = await validateCategoryArray(
                updateData.commerceCategoriesTwo,
                Category,
                "Category"
            );
        }

        if ('commerceCategoriesThree' in updateData) {
            updateData.commerceCategoriesThree = await validateCategoryArray(
                updateData.commerceCategoriesThree,
                SubCategory,
                "Sub Category"
            );
        }

        if ('commerceCategoriesFour' in updateData) {
            updateData.commerceCategoriesFour = await validateCategoryArray(
                updateData.commerceCategoriesFour,
                SubCategoryTwo,
                "Sub Category Two"
            );
        }

        // Validate badge
        if (updateData.badge && updateData.badge !== 'null') {
            const badgeExists = await ItemBadge.findById(updateData.badge);
            if (!badgeExists) {
                throw new ApiError(400, "Badge not found");
            }
        }

        // Handle typesOfPacks array
        if (updateData.typesOfPacks !== undefined) {
            let packTypesObjects = [];

            if (updateData.typesOfPacks === '[]' || updateData.typesOfPacks === '') {
                packTypesObjects = [];
            } else if (updateData.typesOfPacks && updateData.typesOfPacks.length > 0) {
                const packsArray = Array.isArray(updateData.typesOfPacks)
                    ? updateData.typesOfPacks
                    : [updateData.typesOfPacks];

                for (const pack of packsArray) {
                    if (pack && pack !== '' && pack !== 'null') {
                        const objectId = mongoose.Types.ObjectId.isValid(pack) ? pack : null;
                        if (!objectId) {
                            throw new ApiError(400, `Invalid pack type ID: ${pack}`);
                        }
                        const packsTypeExists = await PacksType.findById(objectId);
                        if (!packsTypeExists) {
                            throw new ApiError(400, `Packs Type not found: ${pack}`);
                        }
                        packTypesObjects.push(packsTypeExists._id);
                    }
                }
            }

            updateData.typesOfPacks = packTypesObjects;
        }

        // Handle taxable field
        if (updateData.taxable !== undefined) {
            if (typeof updateData.taxable === 'string') {
                updateData.taxable = updateData.taxable.toLowerCase() === 'true';
            }

            if (updateData.taxable) {
                const taxExists = await Tax.findOne({});
                if (!taxExists) {
                    updateData.taxable = false;
                    updateData.taxPercentages = 0;
                } else {
                    updateData.taxPercentages = taxExists?.percentage;
                }
            } else {
                updateData.taxPercentages = 0;
                updateData.taxable = false;
            }
        }

        // Handle sequence field
        if (updateData.sequence !== undefined) {
            if (updateData.sequence === '' || updateData.sequence === null || updateData.sequence === 'null') {
                updateData.sequence = null;
            } else {
                updateData.sequence = parseInt(updateData.sequence);
            }
        }

        // Helper function to get next image number
        const getNextImageNumber = (images) => {
            if (!images || images.length === 0) return 1;

            const numbers = [];
            images.forEach(img => {
                const match = img.match(/_(\d+)\./);
                if (match) {
                    numbers.push(parseInt(match[1]));
                }
            });

            if (numbers.length === 0) return 1;
            return Math.max(...numbers) + 1;
        };

        // STEP 1: Handle image deletions
        let imageUrls = [...product.images];
        console.log("Current images in DB:", imageUrls);

        if (updateData.imagesToDelete) {
            const imagesToDeleteArray = Array.isArray(updateData.imagesToDelete)
                ? updateData.imagesToDelete
                : [updateData.imagesToDelete];

            console.log("Processing images to delete:", imagesToDeleteArray);

            for (const imageUrlOrFilename of imagesToDeleteArray) {
                try {
                    let filename = imageUrlOrFilename;

                    if (imageUrlOrFilename.includes('http') || imageUrlOrFilename.includes('cloudfront')) {
                        const urlParts = imageUrlOrFilename.split('/');
                        filename = urlParts[urlParts.length - 1];
                    }

                    const imageKey = `product-images/${filename}`;

                    const deleteCommand = new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: imageKey,
                    });

                    await s3.send(deleteCommand);
                    console.log(`Deleted image from S3: ${imageKey}`);

                    await invalidateImageFromCloudFront(imageKey);

                    imageUrls = imageUrls.filter(url => {
                        const urlFilename = url.includes('http') || url.includes('cloudfront')
                            ? url.split('/').pop()
                            : url;
                        return urlFilename !== filename;
                    });

                    console.log(`Removed ${filename} from images array`);
                } catch (error) {
                    console.error(`Error deleting image ${imageUrlOrFilename}:`, error);
                }
            }

            console.log("Current images after deletions:", imageUrls);
        }

        // STEP 2: Handle image uploads
        if (req.files) {
            const sku = updateData.sku || product.sku;

            // ✅ CRITICAL FIX: Handle thumbnail update properly
            if (req.files.thumbnail && req.files.thumbnail.length > 0) {
                const thumbnailFile = req.files.thumbnail[0];
                const ext = getExtensionFromMime(thumbnailFile.mimetype);

                // Delete old thumbnail if it exists
                if (imageUrls.length > 0 && imageUrls[0]) {
                    const oldFilename = imageUrls[0].includes('http') || imageUrls[0].includes('cloudfront')
                        ? imageUrls[0].split('/').pop()
                        : imageUrls[0];
                    const oldKey = `product-images/${oldFilename}`;

                    try {
                        await s3.send(new DeleteObjectCommand({
                            Bucket: process.env.S3_BUCKET_NAME,
                            Key: oldKey,
                        }));
                        console.log(`Deleted old thumbnail: ${oldKey}`);
                        await invalidateImageFromCloudFront(oldKey);
                    } catch (err) {
                        console.error('Error deleting old thumbnail:', err);
                    }
                }

                // Upload new thumbnail with _1 naming
                const thumbnailKey = `product-images/${sku.toUpperCase().trim()}_1.${ext}`;
                const thumbnailCommand = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: thumbnailKey,
                    Body: thumbnailFile.buffer,
                    ContentType: thumbnailFile.mimetype,
                });

                await s3.send(thumbnailCommand);
                console.log(`Uploaded new thumbnail: ${thumbnailKey}`);
                await invalidateImageFromCloudFront(thumbnailKey);

                // Clear buffer
                thumbnailFile.buffer = null;

                // ✅ FIX: Create the filename (not full URL)
                const thumbnailUrl = `${sku.toUpperCase().trim()}_1.${ext}`;

                // ✅ FIX: Always set the first element to the new thumbnail
                if (imageUrls.length === 0) {
                    imageUrls.push(thumbnailUrl);
                } else {
                    imageUrls[0] = thumbnailUrl;
                }

                console.log(`Updated thumbnail in array: ${thumbnailUrl}`);
            }

            // Handle replacement images
            const replacementKeys = Object.keys(req.files)
                .filter(key => key.startsWith('replaceImage_'))
                .sort((a, b) => parseInt(a.split('_')[1]) - parseInt(b.split('_')[1]));

            console.log("Processing replacement keys:", replacementKeys);

            for (const key of replacementKeys) {
                const imageIndex = parseInt(key.split('_')[1]);
                const file = req.files[key][0];

                console.log(`Processing replacement at index ${imageIndex}`);

                if (file && imageIndex >= 0 && imageIndex < imageUrls.length) {
                    const ext = getExtensionFromMime(file.mimetype);
                    const oldImage = imageUrls[imageIndex];

                    if (oldImage) {
                        const oldFilename = oldImage.includes('http') || oldImage.includes('cloudfront')
                            ? oldImage.split('/').pop()
                            : oldImage;
                        const oldKey = `product-images/${oldFilename}`;

                        try {
                            await s3.send(new DeleteObjectCommand({
                                Bucket: process.env.S3_BUCKET_NAME,
                                Key: oldKey,
                            }));
                            console.log(`Deleted old image for replacement: ${oldKey}`);
                            await invalidateImageFromCloudFront(oldKey);
                        } catch (err) {
                            console.error('Error deleting old image:', err);
                        }

                        const match = oldFilename.match(/_(\d+)\./);
                        const imageNumber = match ? match[1] : (imageIndex + 1);
                        const replaceKey = `product-images/${sku.toUpperCase().trim()}_${imageNumber}.${ext}`;

                        const command = new PutObjectCommand({
                            Bucket: process.env.S3_BUCKET_NAME,
                            Key: replaceKey,
                            Body: file.buffer,
                            ContentType: file.mimetype,
                        });

                        await s3.send(command);
                        console.log(`Uploaded replacement image: ${replaceKey}`);
                        await invalidateImageFromCloudFront(replaceKey);

                        file.buffer = null;
                        imageUrls[imageIndex] = `${sku.toUpperCase().trim()}_${imageNumber}.${ext}`;
                    }
                }
            }

            // Handle additional new images
            if (req.files.images && req.files.images.length > 0) {
                const imageFiles = req.files.images;
                let nextNumber = getNextImageNumber(imageUrls);

                console.log(`Adding ${imageFiles.length} new images starting from number ${nextNumber}`);

                for (let i = 0; i < imageFiles.length; i++) {
                    const file = imageFiles[i];
                    const ext = getExtensionFromMime(file.mimetype);
                    const imageNumber = nextNumber + i;
                    const key = `product-images/${sku.toUpperCase().trim()}_${imageNumber}.${ext}`;

                    const command = new PutObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: key,
                        Body: file.buffer,
                        ContentType: file.mimetype,
                    });

                    await s3.send(command);
                    console.log(`Uploaded new image: ${key}`);
                    await invalidateImageFromCloudFront(key);

                    file.buffer = null;
                    imageUrls.push(`${sku.toUpperCase().trim()}_${imageNumber}.${ext}`);
                }
            }

            updateData.images = imageUrls;
        } else if (updateData.imagesToDelete) {
            // If only deletions, update images array
            updateData.images = imageUrls;
        }

        // Clean and format update data
        if (updateData.sku) updateData.sku = updateData.sku.toUpperCase().trim();
        if (updateData.ProductName) updateData.ProductName = updateData.ProductName.trim();
        if (updateData.eachPrice) updateData.eachPrice = parseFloat(updateData.eachPrice);
        if (updateData.stockLevel) updateData.stockLevel = parseInt(updateData.stockLevel);
        if (updateData.comparePrice !== undefined) {
            updateData.comparePrice = updateData.comparePrice === '' ? null : parseFloat(updateData.comparePrice);
        }

        delete updateData.imagesToDelete;

        // console.log("Final update data before save:", updateData);
        // console.log("Final images array:", updateData.images);

        // Use $set to properly update arrays
        const updatedProduct = await Product.findByIdAndUpdate(
            id,
            { $set: updateData },
            {
                new: true,
                runValidators: true,
                setDefaultsOnInsert: true
            }
        ).populate([
            { path: 'pricingGroup', select: 'name slug' },
            { path: 'commerceCategoriesOne', select: 'name slug' },
            { path: 'commerceCategoriesTwo', select: 'name slug' },
            { path: 'commerceCategoriesThree', select: 'name slug' },
            { path: 'commerceCategoriesFour', select: 'name slug' },
            { path: 'typesOfPacks', select: 'name' },
            { path: 'badge', select: 'name text' }
        ]);

        res.status(200).json(
            new ApiResponse(200, updatedProduct, "Product updated successfully")
        );

    } catch (error) {
        console.error("Error updating product:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Delete product
const deleteProduct = async (req, res) => {
    try {
        const { id } = req.params;

        const product = await Product.findByIdAndDelete(id);

        if (!product) {
            throw new ApiError(404, "Product not found");
        }

        res.status(200).json(
            new ApiResponse(200, null, "Product deleted successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getProductsPackTypes = async (req, res) => {

    try {
        const packTypes = await Product.findOne({ sku: req.params.sku })
            .populate('typesOfPacks');

        console.log("Pack types:", packTypes);

        if (!packTypes) {
            return res.json(new ApiResponse(400, null, "Product not found "))
        }


        res.status(200).json(new ApiResponse(200, packTypes.typesOfPacks, "Pack types retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const extractQuantityFromPackType = (packTypeString) => {
    if (!packTypeString) return 1;

    // Convert to lowercase for easier matching
    const lowerStr = packTypeString.toLowerCase().trim();

    // Remove common prefixes and clean the string
    const cleanStr = lowerStr.replace(/^(pack of |carton of |box of |case of )/i, '');

    // Extract number using regex
    const numberMatch = cleanStr.match(/(\d+)/);

    if (numberMatch) {
        return parseInt(numberMatch[1], 10);
    }

    // Default cases
    if (lowerStr.includes('each')) return 1;
    if (lowerStr.includes('dozen')) return 12;
    if (lowerStr.includes('pair')) return 2;

    return 1; // Default quantity
};

// Function to parse multiple pack types from comma-separated string
const parsePackTypes = async (typesOfPacksString) => {
    if (!typesOfPacksString) return [];

    const packTypes = [];
    const packStrings = typesOfPacksString.split(',').map(s => s.trim()).filter(s => s);

    for (const packString of packStrings) {
        if (!packString) continue;

        const quantity = extractQuantityFromPackType(packString);
        const cleanName = packString.trim();

        // Check if pack type already exists
        let packTypeDoc = await PacksType.findOne({
            name: { $regex: new RegExp(`^${cleanName}$`, "i") }
        });

        if (!packTypeDoc) {
            // Create new pack type
            packTypeDoc = await PacksType.create({
                name: cleanName,
                quantity: quantity
            });
            console.log(`Created new pack type: ${cleanName} (Quantity: ${quantity})`);
        } else if (packTypeDoc.quantity !== quantity) {
            // Update quantity if different
            packTypeDoc.quantity = quantity;
            await packTypeDoc.save();
            console.log(`Updated pack type quantity: ${cleanName} -> ${quantity}`);
        }

        packTypes.push(packTypeDoc._id);
    }

    return packTypes;
};

// Import products from CSV (Simplified version for reference structure)
// const importProducts = async (req, res) => {
//     const file = req.file;

//     if (!file) {
//         throw new ApiError(400, "No file uploaded");
//     }

//     try {
//         const results = [];
//         const importStats = {
//             totalRows: 0,
//             processed: 0,
//             created: 0,
//             updated: 0,
//             skipped: 0,
//             errors: 0,
//             errorDetails: []
//         };

//         // Read the CSV file manually to handle the specific format
//         const fileContent = fs.readFileSync(file.path, 'utf8');
//         console.log("Raw file content:", fileContent); // DEBUG

//         const lines = fileContent.split('\n').filter(line => line.trim() !== '');
//         console.log("All lines:", lines); // DEBUG
//         console.log("Total lines:", lines.length); // DEBUG

//         // Skip the first two header rows
//         const dataRows = lines.slice(2);
//         console.log("Data rows to process:", dataRows); // DEBUG
//         console.log("Number of data rows:", dataRows.length); // DEBUG

//         for (const [index, row] of dataRows.entries()) {
//             try {
//                 console.log(`Processing row ${index + 3}: "${row}"`); // DEBUG

//                 // Parse CSV row manually (since your CSV has quoted fields with commas)
//                 const columns = [];
//                 let currentColumn = '';
//                 let inQuotes = false;

//                 for (let i = 0; i < row.length; i++) {
//                     const char = row[i];

//                     if (char === '"') {
//                         inQuotes = !inQuotes;
//                     } else if (char === ',' && !inQuotes) {
//                         columns.push(currentColumn.trim());
//                         currentColumn = '';
//                     } else {
//                         currentColumn += char;
//                     }
//                 }
//                 columns.push(currentColumn.trim());

//                 console.log("Parsed columns:", columns); // DEBUG
//                 console.log("Number of columns:", columns.length); // DEBUG

//                 // Skip empty rows or header rows
//                 if (columns.length < 5 || !columns[2] || columns[2] === 'Name') {
//                     console.log(`Skipping row ${index + 3} - insufficient columns or header row`);
//                     continue;
//                 }

//                 // CORRECTED COLUMN MAPPING
//                 // const sequence = columns[0];
//                 // const internalId = columns[1];
//                 // const sku = columns[2];
//                 // const productName = columns[3];
//                 // const eachPrice = columns[4];
//                 // const type = columns[5];
//                 // const primaryUnitsType = columns[6];
//                 // const sellingUOMUnit = columns[7];
//                 // const stockLevel = columns[8];
//                 // const typesOfPacks = columns[9];
//                 // const excludedUnitsOnStore = columns[10];
//                 // const pricingGroupName = columns[11];
//                 // const displayInWebsite = columns[12];
//                 // const inactive = columns[13];
//                 // const commerceLevel1 = columns[14];
//                 // const commerceLevel2 = columns[15];
//                 // const commerceLevel3 = columns[16];
//                 // const commerceLevel4 = columns[17];
//                 // const storeDescription = columns[18];
//                 // const pageTitle = columns[19];
//                 // const eachBarcodes = columns[20];
//                 // const packBarcodes = columns[21];
//                 // const taxable = columns[22];
//                 // const comparePrice = columns[23];

//                 const internalId = columns[0];
//                 const sku = columns[1];
//                 const productName = columns[2];
//                 const eachPrice = columns[3];
//                 const type = columns[4];
//                 const primaryUnitsType = columns[5];
//                 const sellingUOMUnit = columns[6];
//                 const stockLevel = columns[7];
//                 const typesOfPacks = columns[8];
//                 const excludedUnitsOnStore = columns[9];
//                 const pricingGroupName = columns[10];
//                 const displayInWebsite = columns[11];
//                 const inactive = columns[12];
//                 const commerceLevel1 = columns[13];
//                 const commerceLevel2 = columns[14];
//                 const commerceLevel3 = columns[15];
//                 const commerceLevel4 = columns[16];
//                 const storeDescription = columns[17];
//                 const pageTitle = columns[18];
//                 const eachBarcodes = columns[19];
//                 const packBarcodes = columns[20];
//                 const taxable = columns[21];
//                 const comparePrice = columns[22];

//                 // console.log("sequence", sequence);
//                 console.log("sku", sku);
//                 console.log("productName", productName);
//                 console.log("comparePrice", comparePrice);

//                 importStats.totalRows++;

//                 // Skip empty rows
//                 if (!sku || !productName) {
//                     console.log(`Skipping row ${index + 3} - missing SKU or product name`);
//                     importStats.skipped++;
//                     continue;
//                 }

//                 // Clean values
//                 const cleanSku = sku.trim().toUpperCase();
//                 const cleanProductName = productName.trim();
//                 const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
//                 const cleanStockLevel = parseInt(stockLevel) || 0;
//                 const cleanInactive = inactive?.toLowerCase() === "yes";
//                 const cleanDisplayInWebsite = displayInWebsite?.toLowerCase() === "yes";
//                 const cleanTaxable = taxable?.toLowerCase() === "taxable";

//                 // Generate path from product name (as per schema)
//                 const cleanPath = cleanProductName
//                     .toLowerCase()
//                     .replace(/[^a-z0-9]+/g, '-')
//                     .replace(/(^-|-$)/g, '');

//                 console.log(`Processing: ${cleanSku} - ${cleanProductName}`);

//                 // --- FIND OR CREATE REFERENCES ---

//                 // Pricing group
//                 let pricingGroupDoc = null;
//                 if (pricingGroupName) {
//                     pricingGroupDoc = await PricingGroups.findOne({
//                         name: { $regex: new RegExp(pricingGroupName.trim(), "i") }
//                     });

//                     if (!pricingGroupDoc) {
//                         pricingGroupDoc = await PricingGroups.create({
//                             name: pricingGroupName.trim(),
//                             slug: pricingGroupName.toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new pricing group: ${pricingGroupName}`);
//                     }
//                 }

//                 // Brand (Commerce Category - Level 1)
//                 let brandDoc = null;
//                 if (commerceLevel1) {
//                     brandDoc = await Brand.findOne({
//                         name: { $regex: new RegExp(commerceLevel1.trim(), "i") }
//                     });

//                     if (!brandDoc) {
//                         brandDoc = await Brand.create({
//                             name: commerceLevel1.trim(),
//                             slug: commerceLevel1.toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new brand: ${commerceLevel1}`);
//                     }
//                 }

//                 // Category (Commerce Category - Level 2)
//                 let categoryDoc = null;
//                 if (commerceLevel2) {
//                     categoryDoc = await Category.findOne({
//                         name: { $regex: new RegExp(commerceLevel2.trim(), "i") }
//                     });

//                     if (!categoryDoc) {
//                         categoryDoc = await Category.create({
//                             name: commerceLevel2.trim(),
//                             slug: commerceLevel2.toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new category: ${commerceLevel2}`);
//                     }
//                 }

//                 // SubCategory (Commerce Category - Level 3)
//                 let subCategoryDoc = null;
//                 if (commerceLevel3) {
//                     subCategoryDoc = await SubCategory.findOne({
//                         name: { $regex: new RegExp(commerceLevel3.trim(), "i") }
//                     });

//                     if (!subCategoryDoc) {
//                         subCategoryDoc = await SubCategory.create({
//                             name: commerceLevel3.trim(),
//                             slug: commerceLevel3.toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new subcategory: ${commerceLevel3}`);
//                     }
//                 }

//                 // SubCategoryTwo (Commerce Category - Level 4)
//                 let subCategoryTwoDoc = null;
//                 if (commerceLevel4) {
//                     subCategoryTwoDoc = await SubCategoryTwo.findOne({
//                         name: { $regex: new RegExp(commerceLevel4.trim(), "i") }
//                     });

//                     if (!subCategoryTwoDoc) {
//                         subCategoryTwoDoc = await SubCategoryTwo.create({
//                             name: commerceLevel4.trim(),
//                             slug: commerceLevel4.toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new subcategory two: ${commerceLevel4}`);
//                     }
//                 }

//                 // Enhanced Types of packs parsing - Handle multiple pack types
//                 let packsTypeDocs = [];
//                 if (typesOfPacks) {
//                     console.log(`Processing pack types: ${typesOfPacks}`);
//                     packsTypeDocs = await parsePackTypes(typesOfPacks);
//                 }

//                 // Excluded units
//                 const excludedUnitsDocs = [];
//                 if (excludedUnitsOnStore) {
//                     const units = excludedUnitsOnStore.split(",").map(u => u.trim()).filter(u => u);
//                     for (const unitName of units) {
//                         const unitDoc = await PacksType.findOne({
//                             name: { $regex: new RegExp(unitName, "i") }
//                         });

//                         if (!unitDoc) {
//                             const newUnitDoc = await PacksType.create({
//                                 name: unitName,
//                                 quantity: unitName
//                             });
//                             excludedUnitsDocs.push(newUnitDoc._id);
//                             console.log(`Created new packs type for excluded unit: ${unitName}`);
//                         } else {
//                             excludedUnitsDocs.push(unitDoc._id);
//                         }
//                     }
//                 }

//                 // --- UPSERT PRODUCT ---
//                 const existingProduct = await Product.findOne({ sku: cleanSku });

//                 // Get the images paths from AWS S3
//                 const imagePaths = await getProductImagesPaths(cleanSku);
//                 console.log("imagePaths", imagePaths);

//                 // Clean compare price - handle empty strings and convert to number
//                 let cleanComparePrice = null;
//                 if (comparePrice && comparePrice.trim() !== '') {
//                     cleanComparePrice = parseFloat(comparePrice.toString().replace(/[^\d.]/g, "")) || null;
//                 }

//                 // Calculate tax percentages based on taxable status
//                 const taxPercentages = cleanTaxable ? 10 : 0;

//                 if (existingProduct) {
//                     // Update existing product
//                     existingProduct.internalId = internalId || '';
//                     existingProduct.ProductName = cleanProductName;
//                     existingProduct.eachPrice = cleanEachPrice;
//                     existingProduct.type = type || "Inventory Item";
//                     existingProduct.primaryUnitsType = primaryUnitsType || '';
//                     existingProduct.pricingGroup = pricingGroupDoc?._id;
//                     existingProduct.sellingUOMUnit = sellingUOMUnit || '';
//                     existingProduct.stockLevel = cleanStockLevel;
//                     existingProduct.typesOfPacks = packsTypeDocs.map(doc => doc._id);
//                     existingProduct.excludedUnitsOnStore = excludedUnitsDocs;
//                     existingProduct.displayInWebsite = cleanDisplayInWebsite;
//                     existingProduct.inactive = cleanInactive;
//                     existingProduct.commerceCategoriesOne = brandDoc?._id;
//                     existingProduct.commerceCategoriesTwo = categoryDoc?._id;
//                     existingProduct.commerceCategoriesThree = subCategoryDoc?._id;
//                     existingProduct.commerceCategoriesFour = subCategoryTwoDoc?._id;
//                     existingProduct.storeDescription = storeDescription || '';
//                     existingProduct.pageTitle = pageTitle || '';
//                     existingProduct.eachBarcodes = eachBarcodes || '';
//                     existingProduct.packBarcodes = packBarcodes || '';
//                     existingProduct.images = imagePaths;
//                     existingProduct.path = cleanPath;
//                     existingProduct.taxable = cleanTaxable;
//                     existingProduct.taxPercentages = taxPercentages;
//                     // existingProduct.sequence = sequence ? parseInt(sequence) : null;
//                     existingProduct.comparePrice = cleanComparePrice;

//                     await existingProduct.save();
//                     importStats.updated++;
//                     console.log(`✓ Updated: ${cleanSku}`);
//                 } else {
//                     // Create new product
//                     const newProduct = await Product.create({
//                         internalId: internalId || '',
//                         sku: cleanSku,
//                         ProductName: cleanProductName,
//                         eachPrice: cleanEachPrice,
//                         type: type || "Inventory Item",
//                         primaryUnitsType: primaryUnitsType || '',
//                         pricingGroup: pricingGroupDoc?._id,
//                         sellingUOMUnit: sellingUOMUnit || '',
//                         stockLevel: cleanStockLevel,
//                         typesOfPacks: packsTypeDocs.map(doc => doc._id),
//                         excludedUnitsOnStore: excludedUnitsDocs,
//                         displayInWebsite: cleanDisplayInWebsite,
//                         inactive: cleanInactive,
//                         commerceCategoriesOne: brandDoc?._id,
//                         commerceCategoriesTwo: categoryDoc?._id,
//                         commerceCategoriesThree: subCategoryDoc?._id,
//                         commerceCategoriesFour: subCategoryTwoDoc?._id,
//                         storeDescription: storeDescription || '',
//                         pageTitle: pageTitle || '',
//                         eachBarcodes: eachBarcodes || '',
//                         packBarcodes: packBarcodes || '',
//                         images: imagePaths,
//                         path: cleanPath,
//                         taxable: cleanTaxable,
//                         taxPercentages: taxPercentages,
//                         // sequence: sequence ? parseInt(sequence) : null,
//                         comparePrice: cleanComparePrice
//                     });

//                     importStats.created++;
//                     console.log(`✓ Created: ${cleanSku}`);
//                 }

//                 importStats.processed++;

//             } catch (error) {
//                 console.error(`❌ Error in row ${index + 3}:`, error.message);
//                 importStats.errors++;
//                 importStats.errorDetails.push({
//                     row: index + 3,
//                     error: error.message
//                 });
//             }
//         }

//         // Clean up uploaded file
//         fs.unlinkSync(file.path);

//         console.log("=== IMPORT FINISHED ===", importStats);
//         res.status(200).json(new ApiResponse(200, { importStats }, "Import completed"));

//     } catch (error) {
//         // Clean up uploaded file in case of error
//         if (file && fs.existsSync(file.path)) {
//             fs.unlinkSync(file.path);
//         }
//         throw new ApiError(error.statusCode || 500, error.message);
//     }
// };

const importProducts = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        console.log(`Starting parallel CSV import for: ${file.originalname}`);
        console.log(`File size: ${file.size} bytes`);

        const processor = new CSVProcessor();
        const importStats = await processor.processFile(file.path);

        // Clean up uploaded file
        fs.unlinkSync(file.path);

        console.log("=== FINAL IMPORT SUMMARY ===");
        console.log(`Total Processed: ${importStats.totalProcessed}`);
        console.log(`Products Created: ${importStats.totalCreated}`);
        console.log(`Products Updated: ${importStats.totalUpdated}`);
        console.log(`Rows Skipped: ${importStats.totalSkipped}`);
        console.log(`Errors: ${importStats.totalErrors}`);

        if (importStats.errors && importStats.errors.length > 0) {
            console.log("=== ERROR DETAILS ===");
            importStats.errors.forEach(err => {
                console.log(`Chunk ${err.chunk}, Row ${err.row || 'N/A'}, SKU: ${err.sku || 'N/A'}, Error: ${err.error}`);
            });
        }

        res.status(200).json(new ApiResponse(200, {
            importStats,
            message: `Import completed: ${importStats.totalCreated} created, ${importStats.totalUpdated} updated, ${importStats.totalErrors} errors, ${importStats.totalSkipped} skipped`
        }, "Import completed successfully"));

    } catch (error) {
        // Clean up uploaded file in case of error
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        console.error("Import failed:", error);
        throw new ApiError(error.statusCode || 500, error.message);
    }
};


// const importProducts = async (req, res) => {
//     const file = req.file;

//     if (!file) {
//         throw new ApiError(400, "No file uploaded");
//     }

//     try {
//         const results = [];
//         const importStats = {
//             totalRows: 0,
//             processed: 0,
//             created: 0,
//             updated: 0,
//             skipped: 0,
//             errors: 0,
//             errorDetails: []
//         };

//         let dataRows = [];

//         // Determine file type and parse accordingly
//         const fileExtension = file.originalname.toLowerCase().split('.').pop();

//         if (fileExtension === 'csv') {
//             // Parse CSV file
//             dataRows = parseCSVFile(file.path);
//         } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
//             // Parse XLSX file
//             dataRows = parseXLSXFile(file.path);
//         } else {
//             throw new ApiError(400, "Unsupported file format. Please upload CSV or XLSX files only.");
//         }

//         // Process each row
//         for (const [index, rowData] of dataRows.entries()) {
//             try {
//                 // Skip empty rows or header rows
//                 if (!rowData || rowData.length < 5 || !rowData[1] || rowData[1] === 'Name') {
//                     continue;
//                 }

//                 const internalId = rowData[0];
//                 const sku = rowData[1];
//                 const productName = rowData[2];
//                 const eachPrice = rowData[3];
//                 const type = rowData[4];
//                 const primaryUnitsType = rowData[5];
//                 const sellingUOMUnit = rowData[6];
//                 const stockLevel = rowData[7];
//                 const typesOfPacks = rowData[8];
//                 const excludedUnitsOnStore = rowData[9];
//                 const pricingGroupName = rowData[10];
//                 const displayInWebsite = rowData[11];
//                 const inactive = rowData[12];
//                 const commerceLevel1 = rowData[13];
//                 const commerceLevel2 = rowData[14];
//                 const commerceLevel3 = rowData[15];
//                 const storeDescription = rowData[16];
//                 const pageTitle = rowData[17];
//                 const eachBarcodes = rowData[18];
//                 const packBarcodes = rowData[19];

//                 importStats.totalRows++;

//                 // Skip empty rows
//                 if (!sku || !productName) {
//                     console.log(`Skipping row ${index + 1} - missing SKU or product name`);
//                     importStats.skipped++;
//                     continue;
//                 }

//                 // Clean values
//                 const cleanSku = sku.toString().trim().toUpperCase();
//                 const cleanProductName = productName.toString().trim();
//                 const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
//                 const cleanStockLevel = parseInt(stockLevel) || 0;
//                 const cleanInactive = inactive?.toString().toLowerCase() === "yes";
//                 const cleanDisplayInWebsite = displayInWebsite?.toString().toLowerCase() === "yes";

//                 console.log(`Processing: ${cleanSku} - ${cleanProductName}`);

//                 // --- FIND OR CREATE REFERENCES ---

//                 // Pricing group
//                 let pricingGroupDoc = null;
//                 if (pricingGroupName) {
//                     pricingGroupDoc = await PricingGroups.findOne({
//                         name: { $regex: new RegExp(pricingGroupName.toString().trim(), "i") }
//                     });

//                     if (!pricingGroupDoc) {
//                         pricingGroupDoc = await PricingGroups.create({
//                             name: pricingGroupName.toString().trim(),
//                             slug: pricingGroupName.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new pricing group: ${pricingGroupName}`);
//                     }
//                 }

//                 // Brand (Commerce Category - Level 1)
//                 let brandDoc = null;
//                 if (commerceLevel1) {
//                     brandDoc = await Brand.findOne({
//                         name: { $regex: new RegExp(commerceLevel1.toString().trim(), "i") }
//                     });

//                     if (!brandDoc) {
//                         brandDoc = await Brand.create({
//                             name: commerceLevel1.toString().trim(),
//                             slug: commerceLevel1.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new brand: ${commerceLevel1}`);
//                     }
//                 }

//                 // Category (Commerce Category - Level 2)
//                 let categoryDoc = null;
//                 if (commerceLevel2) {
//                     categoryDoc = await Category.findOne({
//                         name: { $regex: new RegExp(commerceLevel2.toString().trim(), "i") }
//                     });

//                     if (!categoryDoc) {
//                         categoryDoc = await Category.create({
//                             name: commerceLevel2.toString().trim(),
//                             slug: commerceLevel2.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new category: ${commerceLevel2}`);
//                     }
//                 }

//                 // SubCategory (Commerce Category - Level 3)
//                 let subCategoryDoc = null;
//                 if (commerceLevel3) {
//                     subCategoryDoc = await SubCategory.findOne({
//                         name: { $regex: new RegExp(commerceLevel3.toString().trim(), "i") }
//                     });

//                     if (!subCategoryDoc) {
//                         subCategoryDoc = await SubCategory.create({
//                             name: commerceLevel3.toString().trim(),
//                             slug: commerceLevel3.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new subcategory: ${commerceLevel3}`);
//                     }
//                 }

//                 // Enhanced Types of packs parsing - Handle multiple pack types
//                 let packsTypeDocs = [];
//                 if (typesOfPacks) {
//                     console.log(`Processing pack types: ${typesOfPacks}`);
//                     packsTypeDocs = await parsePackTypes(typesOfPacks.toString());
//                 }

//                 // Excluded units
//                 const excludedUnitsDocs = [];
//                 if (excludedUnitsOnStore) {
//                     const units = excludedUnitsOnStore.toString().split(",").map(u => u.trim()).filter(u => u);
//                     for (const unitName of units) {
//                         const unitDoc = await PacksType.findOne({
//                             name: { $regex: new RegExp(unitName, "i") }
//                         });

//                         if (!unitDoc) {
//                             const newUnitDoc = await PacksType.create({
//                                 name: unitName,
//                                 quantity: unitName
//                             });
//                             excludedUnitsDocs.push(newUnitDoc._id);
//                             console.log(`Created new packs type for excluded unit: ${unitName}`);
//                         } else {
//                             excludedUnitsDocs.push(unitDoc._id);
//                         }
//                     }
//                 }

//                 // --- UPSERT PRODUCT ---
//                 const existingProduct = await Product.findOne({ sku: cleanSku });

//                 if (existingProduct) {
//                     // Update existing product
//                     existingProduct.internalId = internalId;
//                     existingProduct.ProductName = cleanProductName;
//                     existingProduct.eachPrice = cleanEachPrice;
//                     existingProduct.type = type || "Inventory Item";
//                     existingProduct.primaryUnitsType = primaryUnitsType;
//                     existingProduct.pricingGroup = pricingGroupDoc?._id;
//                     existingProduct.sellingUOMUnit = sellingUOMUnit;
//                     existingProduct.stockLevel = cleanStockLevel;
//                     existingProduct.typesOfPacks = packsTypeDocs.map(doc => doc._id);
//                     existingProduct.excludedUnitsOnStore = excludedUnitsDocs;
//                     existingProduct.displayInWebsite = cleanDisplayInWebsite;
//                     existingProduct.inactive = cleanInactive;
//                     existingProduct.commerceCategoriesOne = brandDoc?._id;
//                     existingProduct.commerceCategoriesTwo = categoryDoc?._id;
//                     existingProduct.commerceCategoriesThree = subCategoryDoc?._id;
//                     existingProduct.storeDescription = storeDescription;
//                     existingProduct.pageTitle = pageTitle;
//                     existingProduct.eachBarcodes = eachBarcodes;
//                     existingProduct.packBarcodes = packBarcodes;

//                     await existingProduct.save();
//                     importStats.updated++;
//                     console.log(`✓ Updated: ${cleanSku}`);
//                 } else {
//                     // Create new product
//                     const newProduct = await Product.create({
//                         internalId: internalId,
//                         sku: cleanSku,
//                         ProductName: cleanProductName,
//                         eachPrice: cleanEachPrice,
//                         type: type || "Inventory Item",
//                         primaryUnitsType: primaryUnitsType,
//                         pricingGroup: pricingGroupDoc?._id,
//                         sellingUOMUnit: sellingUOMUnit,
//                         stockLevel: cleanStockLevel,
//                         typesOfPacks: packsTypeDocs.map(doc => doc._id),
//                         excludedUnitsOnStore: excludedUnitsDocs,
//                         displayInWebsite: cleanDisplayInWebsite,
//                         inactive: cleanInactive,
//                         commerceCategoriesOne: brandDoc?._id,
//                         commerceCategoriesTwo: categoryDoc?._id,
//                         commerceCategoriesThree: subCategoryDoc?._id,
//                         storeDescription: storeDescription,
//                         pageTitle: pageTitle,
//                         eachBarcodes: eachBarcodes,
//                         packBarcodes: packBarcodes
//                     });

//                     importStats.created++;
//                     console.log(`✓ Created: ${cleanSku}`);
//                 }

//                 importStats.processed++;

//             } catch (error) {
//                 console.error(`❌ Error in row ${index + 1}:`, error.message);
//                 importStats.errors++;
//                 importStats.errorDetails.push({
//                     row: index + 1,
//                     error: error.message
//                 });
//             }
//         }

//         // Clean up uploaded file
//         fs.unlinkSync(file.path);

//         console.log("=== IMPORT FINISHED ===", importStats);
//         res.status(200).json(new ApiResponse(200, { importStats }, "Import completed"));

//     } catch (error) {
//         // Clean up uploaded file in case of error
//         if (file && fs.existsSync(file.path)) {
//             fs.unlinkSync(file.path);
//         }
//         throw new ApiError(error.statusCode || 500, error.message);
//     }
// };

// Helper function to parse CSV files
// function parseCSVFile(filePath) {
//     const fileContent = fs.readFileSync(filePath, 'utf8');
//     const lines = fileContent.split('\n').filter(line => line.trim() !== '');

//     // Skip the first two header rows as per your original logic
//     const dataRows = lines.slice(2);
//     const parsedRows = [];

//     for (const row of dataRows) {
//         // Parse CSV row manually (handling quoted fields with commas)
//         const columns = [];
//         let currentColumn = '';
//         let inQuotes = false;

//         for (let i = 0; i < row.length; i++) {
//             const char = row[i];

//             if (char === '"') {
//                 inQuotes = !inQuotes;
//             } else if (char === ',' && !inQuotes) {
//                 columns.push(currentColumn.trim());
//                 currentColumn = '';
//             } else {
//                 currentColumn += char;
//             }
//         }
//         columns.push(currentColumn.trim());

//         if (columns.length > 0) {
//             parsedRows.push(columns);
//         }
//     }

//     return parsedRows;
// }

// // Helper function to parse XLSX files
// function parseXLSXFile(filePath) {
//     try {
//         const workbook = XLSX.readFile(filePath);
//         const sheetName = workbook.SheetNames[0]; // Use the first sheet
//         const worksheet = workbook.Sheets[sheetName];

//         // Convert sheet to JSON array
//         const jsonData = XLSX.utils.sheet_to_json(worksheet, {
//             header: 1, // Return arrays instead of objects
//             raw: false, // Get formatted text values
//             defval: '' // Default value for empty cells
//         });

//         // Skip the first two header rows as per your original logic
//         return jsonData.slice(2);

//     } catch (error) {
//         console.error('Error parsing XLSX file:', error);
//         throw new ApiError(500, `Failed to parse XLSX file: ${error.message}`);
//     }
// }



// Export products to CSV

const exportProductsCSV = async (req, res) => {
    try {
        // Fetch all products with populated references
        const products = await Product.find({})
            .populate('pricingGroup')
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('typesOfPacks')
            .populate('excludedUnitsOnStore')
            .sort({ sequence: 1 });

        // Create CSV header rows (exactly matching the import format)
        const headerRow1 = ',,SKU,Product Description,Each Price,,,,Stock Level,Types of Packs,,Discount Category group name,,,,,,,,';
        const headerRow2 = ',,,,,,,,,,,,,,,,,,,';
        // const headerRow3 = 'sequence,Internal ID,Name,Description,Each Price of Base Price,Type,Primary Units Type,Selling UOM unit,Available,,Excluded Units on Store,Pricing Group,Display in Web Site,Inactive,Commerce Category - Level 1,Commerce Category - Level 2,Commerce Category - Level 3,Commerce Category - Level 4,Store Description,Page Title,Each Barcodes,Pack Barcodes,taxable,compare price';
        const headerRow3 = 'Internal ID,Name,Description,Each Price of Base Price,Type,Primary Units Type,Selling UOM unit,Available,,Excluded Units on Store,Pricing Group,Display in Web Site,Inactive,Commerce Category - Level 1,Commerce Category - Level 2,Commerce Category - Level 3,Commerce Category - Level 4,Store Description,Page Title,Each Barcodes,Pack Barcodes,taxable,compare price';



        // Prepare CSV content
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add product rows
        for (const product of products) {
            const row = [
                // product.sequence || '',
                product.internalId || '',
                product.sku || '',
                product.ProductName || '',
                product.eachPrice ? product.eachPrice.toFixed(2) + ' ' : '0.00 ',
                product.type || 'Inventory Item',
                product.primaryUnitsType || '',
                product.sellingUOMUnit || '',
                product.stockLevel?.toString() || '0',
                product.typesOfPacks?.map(pack => pack.name).join(',') || '',
                product.excludedUnitsOnStore?.map(unit => unit.name).join(',') || '',
                product.pricingGroup?.name || '',
                product.displayInWebsite ? 'Yes' : 'No',
                product.inactive ? 'Yes' : 'No',
                product.commerceCategoriesOne?.map((category) => category.name).join(', ') || '',
                product.commerceCategoriesTwo.map((category) => category.name).join(', ') || '',
                product.commerceCategoriesThree?.map((category) => category.name).join(', ') || '',
                product.commerceCategoriesFour?.map((category) => category.name).join(', ') || '',
                product.storeDescription || '',
                product.pageTitle || '',
                product.eachBarcodes || '',
                product.packBarcodes || '',
                product.taxable ? 'Taxable' : 'Non Taxable',
                product.comparePrice
            ];

            // Convert all fields to strings and escape fields that contain commas by wrapping in quotes
            const escapedRow = row.map(field => {
                const fieldString = String(field || '');
                if (fieldString.includes(',') || fieldString.includes('"') || fieldString.includes('\n')) {
                    return `"${fieldString.replace(/"/g, '""')}"`;
                }
                return fieldString;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=products_export.csv');

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting products:', error);
        throw new ApiError(500, 'Failed to export products');
    }
};

const exportProductsByCategories = async (req, res) => {
    try {
        const { brandId, categoryId, subCategoryId, subCategoryTwoId } = req.query;

        // Build filter object based on provided categories
        const filter = {};

        if (brandId) {
            filter.commerceCategoriesOne = brandId;
        }

        if (categoryId) {
            filter.commerceCategoriesTwo = categoryId;
        }

        if (subCategoryId) {
            filter.commerceCategoriesThree = subCategoryId;
        }

        if (subCategoryTwoId) {
            filter.commerceCategoriesFour = subCategoryTwoId;
        }

        console.log("Export filter:", filter);

        // Fetch products with populated references based on filter
        const products = await Product.find(filter)
            .populate('pricingGroup')
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('commerceCategoriesFour')
            .populate('typesOfPacks')
            .populate('excludedUnitsOnStore')
            .sort({ sequence: 1 });

        console.log(`Found ${products.length} products for export`);

        // Create CSV header rows (exactly matching the import format)
        const headerRow1 = ',,SKU,Product Description,Each Price,,,,Stock Level,Types of Packs,,Discount Category group name,,,,,,,,';
        const headerRow2 = ',,,,,,,,,,,,,,,,,,,';
        // const headerRow3 = 'sequence,Internal ID,Name,Description,Each Price of Base Price,Type,Primary Units Type,Selling UOM unit,Available,,Excluded Units on Store,Pricing Group,Display in Web Site,Inactive,Commerce Category - Level 1,Commerce Category - Level 2,Commerce Category - Level 3,Commerce Category - Level 4,Store Description,Page Title,Each Barcodes,Pack Barcodes,taxable,compare price';
        const headerRow3 = 'Internal ID,Name,Description,Each Price of Base Price,Type,Primary Units Type,Selling UOM unit,Available,,Excluded Units on Store,Pricing Group,Display in Web Site,Inactive,Commerce Category - Level 1,Commerce Category - Level 2,Commerce Category - Level 3,Commerce Category - Level 4,Store Description,Page Title,Each Barcodes,Pack Barcodes,taxable,compare price';

        // Prepare CSV content
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add product rows
        for (const product of products) {
            const row = [
                // product.sequence || '',
                product.internalId || '',
                product.sku || '',
                product.ProductName || '',
                product.eachPrice ? product.eachPrice.toFixed(2) + ' ' : '0.00 ',
                product.type || 'Inventory Item',
                product.primaryUnitsType || '',
                product.sellingUOMUnit || '',
                product.stockLevel?.toString() || '0',
                product.typesOfPacks?.map(pack => pack?.name).join(',') || '',
                product.excludedUnitsOnStore?.map(unit => unit?.name).join(',') || '',
                product.pricingGroup?.name || '',
                product.displayInWebsite ? 'Yes' : 'No',
                product.inactive ? 'Yes' : 'No',
                product.commerceCategoriesOne?.map((category) => category.name).join(', ') || '',
                product.commerceCategoriesTwo.map((category) => category.name).join(', ') || '',
                product.commerceCategoriesThree?.map((category) => category.name).join(', ') || '',
                product.commerceCategoriesFour?.map((category) => category.name).join(', ') || '',
                product.storeDescription || '',
                product.pageTitle || '',
                product.eachBarcodes || '',
                product.packBarcodes || '',
                product.taxable ? 'Taxable' : 'Non Taxable',
                product.comparePrice || ''
            ];

            // Convert all fields to strings and escape fields that contain commas by wrapping in quotes
            const escapedRow = row.map(field => {
                const fieldString = String(field || '');
                if (fieldString.includes(',') || fieldString.includes('"') || fieldString.includes('\n')) {
                    return `"${fieldString.replace(/"/g, '""')}"`;
                }
                return fieldString;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Generate filename based on selected categories
        let filename = 'products_export';
        if (brandId) {
            const brand = await Brand.findById(brandId);
            filename += `_${brand?.name || 'brand'}`;
        }
        if (categoryId) {
            const category = await Category.findById(categoryId);
            filename += `_${category?.name || 'category'}`;
        }
        if (subCategoryId) {
            const subCategory = await SubCategory.findById(subCategoryId);
            filename += `_${subCategory?.name || 'subcategory'}`;
        }
        if (subCategoryTwoId) {
            const subCategoryTwo = await SubCategoryTwo.findById(subCategoryTwoId);
            filename += `_${subCategoryTwo?.name || 'subcategorytwo'}`;
        }
        filename += '.csv';

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=${filename}`);

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting products by categories:', error);
        throw new ApiError(500, 'Failed to export products');
    }
};

const importProductsImages = async (req, res) => {
    const files = req.files;

    if (!files || files.length === 0) {
        throw new ApiError(400, "No files uploaded");
    }

    try {
        // Create a map to group images by SKU
        const skuImageMap = new Map();
        const uploadResults = [];

        const s3 = new S3Client({
            region: process.env.AWS_REGION,
            credentials: {
                accessKeyId: process.env.AWS_ACCESS_KEY_ID,
                secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
            },
        });

        // Helper function to check if file exists in S3
        const checkFileExists = async (key) => {
            try {
                const headCommand = new HeadObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                });
                await s3.send(headCommand);
                return true;
            } catch (error) {
                if (error.name === 'NotFound' || error.$metadata?.httpStatusCode === 404) {
                    return false;
                }
                throw error;
            }
        };

        // First, process all files and upload to S3
        for (let i = 0; i < files.length; i++) {
            const file = files[i];

            // Extract SKU and image number from filename
            const fileName = file.originalname;
            const nameWithoutExt = fileName.replace(/\.[^/.]+$/, "");
            const skuMatch = nameWithoutExt.match(/^(.+)_(\d+)$/);

            if (!skuMatch) {
                console.warn(`Skipping file ${fileName}: Invalid filename format. Expected format: sku_number`);
                continue; // Skip invalid files instead of throwing error
            }

            const sku = skuMatch[1].toUpperCase();
            const imageNumber = skuMatch[2];

            // Create S3 key
            const key = `product-images/${sku}_${imageNumber}`;

            try {
                // Check if file already exists in S3
                const fileExists = await checkFileExists(key);

                if (fileExists) {
                    console.log(`File ${key} already exists. Updating with new image...`);
                } else {
                    console.log(`Uploading new file ${key}...`);
                }

                // Upload to S3
                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);

                // Create the file URL
                const fileUrl = `${process.env.CLAUDE_FRONT_URL}/${key}`;
                console.log(`File ${fileExists ? 'updated' : 'uploaded'} to S3:`, fileUrl);

                // Add to SKU map
                if (!skuImageMap.has(sku)) {
                    skuImageMap.set(sku, []);
                }
                skuImageMap.get(sku).push({
                    url: fileUrl,
                    imageNumber: parseInt(imageNumber),
                    fileName: fileName
                });

                uploadResults.push({
                    sku,
                    fileName,
                    url: fileUrl,
                    status: fileExists ? 'updated' : 'uploaded'
                });

            } catch (uploadError) {
                console.error(`Error uploading file ${fileName}:`, uploadError);
                uploadResults.push({
                    sku,
                    fileName,
                    status: 'failed',
                    error: uploadError.message
                });
            }
        }

        // Now update all products in database
        const productUpdateResults = [];
        const skusNotFound = [];
        const skusUpdated = [];

        for (const [sku, imageData] of skuImageMap) {
            try {
                const product = await Product.findOne({ sku: sku });

                if (!product) {
                    console.warn(`Product with SKU ${sku} not found`);
                    skusNotFound.push(sku);
                    continue;
                }

                // Sort images by image number to maintain order
                const sortedImages = imageData.sort((a, b) => a.imageNumber - b.imageNumber);
                const imageUrls = sortedImages.map(img => img.url);

                // Update product with new images
                product.images = imageUrls;
                await product.save();

                skusUpdated.push(sku);
                productUpdateResults.push({
                    sku,
                    imagesCount: imageUrls.length,
                    imageUrls,
                    status: 'success'
                });

                console.log(`Updated product ${sku} with ${imageUrls.length} images`);

            } catch (dbError) {
                console.error(`Error updating product ${sku}:`, dbError);
                productUpdateResults.push({
                    sku,
                    status: 'failed',
                    error: dbError.message
                });
            }
        }

        // Prepare response summary
        const summary = {
            totalFilesProcessed: files.length,
            totalFilesUploaded: uploadResults.filter(r => r.status === 'uploaded').length,
            totalFilesUpdated: uploadResults.filter(r => r.status === 'updated').length,
            totalFilesFailed: uploadResults.filter(r => r.status === 'failed').length,
            uniqueSkusProcessed: skuImageMap.size,
            skusUpdated: skusUpdated.length,
            skusNotFound: skusNotFound.length,
            skusNotFoundList: skusNotFound,
            productUpdateResults,
            uploadResults
        };

        // Determine response status
        let responseMessage = "Product images processed";
        let statusCode = 200;

        if (skusUpdated.length === 0 && skusNotFound.length > 0) {
            responseMessage = "No products were updated - all SKUs not found";
            statusCode = 404;
        } else if (skusUpdated.length > 0 && skusNotFound.length > 0) {
            responseMessage = `Partially successful - ${skusUpdated.length} products updated, ${skusNotFound.length} SKUs not found`;
        } else if (skusUpdated.length > 0) {
            responseMessage = `Successfully updated ${skusUpdated.length} products with images`;
        }

        res.status(statusCode).json(new ApiResponse(statusCode, summary, responseMessage));

    } catch (error) {
        console.error("Error in importProductsImages:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getProductsByFilters = async (req, res) => {
    try {
        const {
            categoryId,
            subCategoryId,
            subCategoryTwoId,
            brandId,
            page = 1,
            limit = 12,
            sortBy = "bestSeller",
            sortOrder = "desc"
        } = req.query;

        console.log("req.query", req.query);

        console.log("Filter parameterss:", {
            categoryId,
            subCategoryId,
            subCategoryTwoId,
            brandId
        });

        // Build filter object
        const filter = {
            inactive: { $ne: true }
        };

        // Add category filters - CORRECTED FOR ARRAYS
        if (brandId) {
            filter.commerceCategoriesOne = { $in: [brandId] };
        }

        if (categoryId) {
            filter.commerceCategoriesTwo = { $in: [categoryId] };
        }

        if (subCategoryId) {
            filter.commerceCategoriesThree = { $in: [subCategoryId] };
        }

        if (subCategoryTwoId) {
            filter.commerceCategoriesFour = { $in: [subCategoryTwoId] };
        }

        console.log("Final filterss:", JSON.stringify(filter, null, 2));

        // Validate pagination
        const pageNum = parseInt(page);
        const limitNum = parseInt(limit);
        const skip = (pageNum - 1) * limitNum;

        if (pageNum < 1 || limitNum < 1) {
            throw new ApiError(400, "Invalid pagination parameters");
        }

        // Build sort object
        const sortOptions = {};
        switch (sortBy) {
            case "eachPrice":
                sortOptions.eachPrice = sortOrder === "asc" ? 1 : -1;
                break;
            case "createdAt":
                sortOptions.createdAt = sortOrder === "asc" ? 1 : -1;
                break;
            case "bestSeller":
            default:
                sortOptions.createdAt = -1;
                break;
        }

        // Execute query with population
        const products = await Product.find(filter)
            .populate([
                { path: 'pricingGroup', select: 'name' },
                { path: 'commerceCategoriesOne', select: 'name slug' },
                { path: 'commerceCategoriesTwo', select: 'name slug' },
                { path: 'commerceCategoriesThree', select: 'name slug' },
                { path: 'commerceCategoriesFour', select: 'name slug' },
                { path: 'typesOfPacks', select: 'name quantity' },
                { path: 'badge', }
            ])
            .sort(sortOptions)
            .skip(skip)
            .limit(limitNum)
            .lean();

        console.log("Products fetched from DB:", products.length);

        // Get total count for pagination
        const totalProducts = await Product.countDocuments(filter);
        const totalPages = Math.ceil(totalProducts / limitNum);

        console.log(`Found ${products.length} products out of ${totalProducts} total`);

        // Debug: Log the first product's categories to verify
        if (products.length > 0) {
            console.log("First product categories:", {
                catOne: products[0].commerceCategoriesOne,
                catTwo: products[0].commerceCategoriesTwo,
                catThree: products[0].commerceCategoriesThree
            });
        }

        // Process images and generate S3 URLs
        const productsWithImageUrls = products.map(product => {
            // Create a copy of the product object
            const productObj = { ...product };

            // Process images array to generate S3 URLs
            if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                // Find the first image that ends with _1 (primary image)
                const sku1Images = product.images.filter(img => img.includes("_1"));

                if (sku1Images.length > 0) {
                    // Use the first _1 image as the primary image URL
                    productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${sku1Images[0]}`;
                } else {
                    // If no _1 image found, use the first available image
                    productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${product.images[0]}`;
                }

                // Also keep the original images array if needed for other purposes
                productObj.allImages = product.images.map(img =>
                    `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${img}`
                );
            } else {
                // If no images, set to empty array or null
                productObj.images = [];
                productObj.allImages = [];
            }

            return productObj;
        });

        // Format response with null checks for arrays
        const response = {
            products: productsWithImageUrls.map(product => ({
                _id: product._id,
                sku: product.sku,
                ProductName: product.ProductName,
                eachPrice: product.eachPrice,
                stockLevel: product.stockLevel,
                type: product.type,
                primaryUnitsType: product.primaryUnitsType,
                sellingUOMUnit: product.sellingUOMUnit,
                typesOfPacks: product.typesOfPacks?.sort((a, b) => a.quantity - b.quantity) || [],
                pricingGroup: product.pricingGroup,
                commerceCategoriesOne: product.commerceCategoriesOne || [],
                commerceCategoriesTwo: product.commerceCategoriesTwo || [],
                commerceCategoriesThree: product.commerceCategoriesThree || [],
                commerceCategoriesFour: product.commerceCategoriesFour || [],
                storeDescription: product.storeDescription,
                pageTitle: product.pageTitle,
                eachBarcodes: product.eachBarcodes,
                packBarcodes: product.packBarcodes,
                images: product.images,
                allImages: product.allImages,
                badge: product.badge,
                taxable: product.taxable,
                taxPercentages: product.taxPercentages,
                sequence: product.sequence,
                createdAt: product.createdAt,
                updatedAt: product.updatedAt,
                comparePrice: product.comparePrice
            })),
            pagination: {
                currentPage: pageNum,
                totalPages: totalPages,
                totalProducts: totalProducts,
                hasNext: pageNum < totalPages,
                hasPrev: pageNum > 1
            }
        };

        res.status(200).json(
            new ApiResponse(200, response, "Products fetched successfully")
        );

    } catch (error) {
        console.error("Error fetching products by filters:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

//get product by the category slugs -old function 
const getProductsByCategorySlugs = async (req, res) => {
    try {
        const {
            brandSlug,
            categorySlug,
            subCategorySlug,
            subCategoryTwoSlug,
            page = 1,
            limit = 12,
            sortBy = "createdAt",
            sortOrder = "desc"
        } = req.query;

        // console.log("Query parameters received sort by :", req.query.sortBy);
        // console.log("Query parameters received sort order :", req.query.sortOrder);

        console.log("Slug parameters received:", {
            brandSlug,
            categorySlug,
            subCategorySlug,
            subCategoryTwoSlug
        });

        // Build filter object
        const filter = {
            inactive: { $ne: true }
        };

        // Fetch category IDs from slugs
        const categoryPromises = [];

        // For brand
        if (brandSlug && brandSlug !== 'null' && brandSlug !== 'undefined' && brandSlug !== '') {
            const cleanBrandSlug = brandSlug.split('/')[0];
            categoryPromises.push(
                Brand.findOne({ slug: cleanBrandSlug }).select('_id name slug').lean()
            );
        } else {
            categoryPromises.push(Promise.resolve(null));
        }

        // For category
        if (categorySlug && categorySlug !== 'null' && categorySlug !== 'undefined' && categorySlug !== '') {
            categoryPromises.push(
                Category.findOne({ slug: categorySlug }).select('_id name slug').lean()
            );
        } else {
            categoryPromises.push(Promise.resolve(null));
        }

        // For subcategory
        if (subCategorySlug && subCategorySlug !== 'null' && subCategorySlug !== 'undefined' && subCategorySlug !== '') {
            categoryPromises.push(
                SubCategory.findOne({ slug: subCategorySlug }).select('_id name slug').lean()
            );
        } else {
            categoryPromises.push(Promise.resolve(null));
        }

        // For subcategory two
        if (subCategoryTwoSlug && subCategoryTwoSlug !== 'null' && subCategoryTwoSlug !== 'undefined' && subCategoryTwoSlug !== '') {
            categoryPromises.push(
                SubCategoryTwo.findOne({ slug: subCategoryTwoSlug }).select('_id name slug').lean()
            );
        } else {
            categoryPromises.push(Promise.resolve(null));
        }

        // Wait for all category lookups
        const [brand, category, subCategory, subCategoryTwo] = await Promise.all(categoryPromises);

        console.log("Found categories:", {
            brand: brand ? { _id: brand._id, name: brand.name, slug: brand.slug } : null,
            category: category ? { _id: category._id, name: category.name, slug: category.slug } : null,
            subCategory: subCategory ? { _id: subCategory._id, name: subCategory.name, slug: subCategory.slug } : null,
            subCategoryTwo: subCategoryTwo ? { _id: subCategoryTwo._id, name: subCategoryTwo.name, slug: subCategoryTwo.slug } : null
        });

        // Check if any category slug was provided
        const anyCategorySlugProvided =
            (brandSlug && brandSlug !== 'null' && brandSlug !== 'undefined' && brandSlug !== '') ||
            (categorySlug && categorySlug !== 'null' && categorySlug !== 'undefined' && categorySlug !== '') ||
            (subCategorySlug && subCategorySlug !== 'null' && subCategorySlug !== 'undefined' && subCategorySlug !== '') ||
            (subCategoryTwoSlug && subCategoryTwoSlug !== 'null' && subCategoryTwoSlug !== 'undefined' && subCategoryTwoSlug !== '');

        // If any category slug was provided but none were found, return empty array
        if (anyCategorySlugProvided && !brand && !category && !subCategory && !subCategoryTwo) {
            console.log("Category slugs provided but no matching categories found. Returning empty array.");

            return res.status(200).json(
                new ApiResponse(200, {
                    products: [],
                    pagination: {
                        currentPage: parseInt(page),
                        totalPages: 0,
                        totalProducts: 0,
                        hasNext: false,
                        hasPrev: false
                    },
                    appliedFilters: {
                        brandSlug,
                        categorySlug,
                        subCategorySlug,
                        subCategoryTwoSlug
                    },
                    categoryInfo: {
                        brand: null,
                        category: null,
                        subCategory: null,
                        subCategoryTwo: null
                    }
                }, "No products found for the specified categories")
            );
        }

        // Add filters based on found categories - CORRECTED FOR ARRAYS
        if (brand) {
            filter.commerceCategoriesOne = { $in: [brand._id] };
        }

        if (category) {
            filter.commerceCategoriesTwo = { $in: [category._id] };
        }

        if (subCategory) {
            filter.commerceCategoriesThree = { $in: [subCategory._id] };
        }

        if (subCategoryTwo) {
            filter.commerceCategoriesFour = { $in: [subCategoryTwo._id] };
        }

        console.log("Final MongoDB filter:", JSON.stringify(filter, null, 2));

        // Validate pagination
        const pageNum = parseInt(page);
        const limitNum = parseInt(limit);
        const skip = (pageNum - 1) * limitNum;

        if (pageNum < 1 || limitNum < 1) {
            throw new ApiError(400, "Invalid pagination parameters");
        }

        // Build sort object
        const sortOptions = {};
        switch (sortBy) {
            case "sku":
                sortOptions.sku = sortOrder === "asc" ? 1 : -1;
                break;
            case "eachPrice":
                sortOptions.eachPrice = sortOrder === "asc" ? 1 : -1;
                break;
            case "createdAt":
                sortOptions.createdAt = sortOrder === "asc" ? 1 : -1;
                break;
            case "bestSeller":
            default:
                sortOptions.createdAt = -1;
                break;
        }


        // Execute query with population
        const products = await Product.find(filter)
            .populate([
                { path: 'pricingGroup', select: 'name' },
                { path: 'commerceCategoriesOne', select: 'name slug' },
                { path: 'commerceCategoriesTwo', select: 'name slug' },
                { path: 'commerceCategoriesThree', select: 'name slug' },
                { path: 'commerceCategoriesFour', select: 'name slug description descriptionColour' },
                { path: 'typesOfPacks', select: 'name quantity' },
                { path: 'badge' }
            ])
            .sort(sortOptions)
            .skip(skip)
            .limit(limitNum)
            .lean();

        // Get total count for pagination
        const totalProducts = await Product.countDocuments(filter);
        const totalPages = Math.ceil(totalProducts / limitNum);

        console.log(`Found ${products.length} products out of ${totalProducts} total`);

        // Process images and generate S3 URLs
        const productsWithImageUrls = products.map(product => {
            const productObj = { ...product };

            if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                const sku1Images = product.images.filter(img => img.includes("_1"));

                if (sku1Images.length > 0) {
                    productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${sku1Images[0]}`;
                } else {
                    productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${product.images[0]}`;
                }

                productObj.allImages = product.images.map(img =>
                    `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${img}`
                );
            } else {
                productObj.images = [];
                productObj.allImages = [];
            }

            return productObj;
        });

        // Format response with null checks
        const response = {
            products: productsWithImageUrls.map(product => ({
                _id: product._id,
                sku: product.sku,
                ProductName: product.ProductName,
                eachPrice: product.eachPrice,
                stockLevel: product.stockLevel,
                type: product.type,
                primaryUnitsType: product.primaryUnitsType,
                sellingUOMUnit: product.sellingUOMUnit,
                typesOfPacks: product.typesOfPacks?.sort((a, b) => a.quantity - b.quantity) || [],
                pricingGroup: product.pricingGroup,
                commerceCategoriesOne: product.commerceCategoriesOne || [],
                commerceCategoriesTwo: product.commerceCategoriesTwo || [],
                commerceCategoriesThree: product.commerceCategoriesThree || [],
                commerceCategoriesFour: product.commerceCategoriesFour || [],
                storeDescription: product.storeDescription,
                pageTitle: product.pageTitle,
                eachBarcodes: product.eachBarcodes,
                packBarcodes: product.packBarcodes,
                images: product.images,
                allImages: product.allImages,
                badge: product.badge,
                taxable: product.taxable,
                taxPercentages: product.taxPercentages,
                sequence: product.sequence,
                createdAt: product.createdAt,
                updatedAt: product.updatedAt,
                comparePrice: product.comparePrice,
                inactive: product.inactive
            })),
            pagination: {
                currentPage: pageNum,
                totalPages: totalPages,
                totalProducts: totalProducts,
                hasNext: pageNum < totalPages,
                hasPrev: pageNum > 1
            },
            appliedFilters: {
                brandSlug,
                categorySlug,
                subCategorySlug,
                subCategoryTwoSlug
            },
            categoryInfo: {
                brand: brand || null,
                category: category || null,
                subCategory: subCategory || null,
                subCategoryTwo: subCategoryTwo || null
            }
        };

        res.status(200).json(
            new ApiResponse(200, response, "Products fetched successfully")
        );

    } catch (error) {
        console.error("Error fetching products by category slugs:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// new function get products by the category slugs with best seller filter
// const getProductsByCategorySlugs = async (req, res) => {
//     try {
//         const {
//             brandSlug,
//             categorySlug,
//             subCategorySlug,
//             subCategoryTwoSlug,
//             page = 1,
//             limit = 12,
//             sortBy = "createdAt",
//             sortOrder = "desc"
//         } = req.query;

//         console.log("Query parameters received sort by :", req.query.sortBy);
//         // console.log("Query parameters received sort order :", req.query.sortOrder);

//         console.log("Slug parameters received:", {
//             brandSlug,
//             categorySlug,
//             subCategorySlug,
//             subCategoryTwoSlug
//         });

//         // Resolve categories
//         const categoryPromises = [];

//         // For brand
//         if (brandSlug && brandSlug !== 'null' && brandSlug !== 'undefined' && brandSlug !== '') {
//             const cleanBrandSlug = brandSlug.split('/')[0];
//             categoryPromises.push(
//                 Brand.findOne({ slug: cleanBrandSlug }).select('_id name slug').lean()
//             );
//         } else {
//             categoryPromises.push(Promise.resolve(null));
//         }

//         // For category
//         if (categorySlug && categorySlug !== 'null' && categorySlug !== 'undefined' && categorySlug !== '') {
//             categoryPromises.push(
//                 Category.findOne({ slug: categorySlug }).select('_id name slug').lean()
//             );
//         } else {
//             categoryPromises.push(Promise.resolve(null));
//         }

//         // For subcategory
//         if (subCategorySlug && subCategorySlug !== 'null' && subCategorySlug !== 'undefined' && subCategorySlug !== '') {
//             categoryPromises.push(
//                 SubCategory.findOne({ slug: subCategorySlug }).select('_id name slug').lean()
//             );
//         } else {
//             categoryPromises.push(Promise.resolve(null));
//         }

//         // For subcategory two
//         if (subCategoryTwoSlug && subCategoryTwoSlug !== 'null' && subCategoryTwoSlug !== 'undefined' && subCategoryTwoSlug !== '') {
//             categoryPromises.push(
//                 SubCategoryTwo.findOne({ slug: subCategoryTwoSlug }).select('_id name slug').lean()
//             );
//         } else {
//             categoryPromises.push(Promise.resolve(null));
//         }

//         // Wait for all category lookups
//         const [brand, category, subCategory, subCategoryTwo] = await Promise.all(categoryPromises);

//         console.log("Found categories:", {
//             brand: brand ? { _id: brand._id, name: brand.name, slug: brand.slug } : null,
//             category: category ? { _id: category._id, name: category.name, slug: category.slug } : null,
//             subCategory: subCategory ? { _id: subCategory._id, name: subCategory.name, slug: subCategory.slug } : null,
//             subCategoryTwo: subCategoryTwo ? { _id: subCategoryTwo._id, name: subCategoryTwo.name, slug: subCategoryTwo.slug } : null
//         });

//         // ---------------------------------------------------------
//         // BEST SELLER LOGIC START
//         // ---------------------------------------------------------
//         if (sortBy === 'BestSeller') {
//             console.log("SortBy is bestSeller, attempting to fetch from BestSeller collection...");

//             const bsFilter = {};

//             // Map resolved categories to BestSeller logic
//             // Using $in validation as per user requirement to match array fields
//             if (brand) bsFilter.commerceCategoriesOne = { $in: [brand._id] };
//             if (category) bsFilter.commerceCategoriesTwo = { $in: [category._id] };
//             if (subCategory) bsFilter.commerceCategoriesThree = { $in: [subCategory._id] };
//             if (subCategoryTwo) bsFilter.commerceCategoriesFour = { $in: [subCategoryTwo._id] };

//             console.log("BestSeller Filter:", JSON.stringify(bsFilter, null, 2));

//             // Pagination setup
//             const pageNum = parseInt(page);
//             const limitNum = parseInt(limit);
//             const skip = (pageNum - 1) * limitNum;

//             if (pageNum < 1 || limitNum < 1) {
//                 throw new ApiError(400, "Invalid pagination parameters");
//             }

//             // Count total best sellers
//             const totalBestSellers = await BestSeller.countDocuments(bsFilter);
//             console.log(`Found ${totalBestSellers} best sellers matching filter`);

//             // Only proceed if best sellers found, otherwise fallback
//             if (totalBestSellers > 0) {
//                 // Fetch Best Sellers
//                 const bestSellers = await BestSeller.find(bsFilter)
//                     .sort({ sellingQuantity: -1 })
//                     .skip(skip)
//                     .limit(limitNum)
//                     .populate({
//                         path: 'product',
//                         populate: [
//                             { path: 'pricingGroup', select: 'name' },
//                             { path: 'commerceCategoriesOne', select: 'name slug' },
//                             { path: 'commerceCategoriesTwo', select: 'name slug' },
//                             { path: 'commerceCategoriesThree', select: 'name slug' },
//                             { path: 'commerceCategoriesFour', select: 'name slug description descriptionColour' },
//                             { path: 'typesOfPacks', select: 'name quantity' },
//                             { path: 'badge' }
//                         ]
//                     })
//                     .populate('productGroup')
//                     .lean();

//                 // Extract products and filter out nulls
//                 // Deduplicate products based on _id to prevent the same product appearing multiple times
//                 // caused by multiple entries in BestSeller collection
//                 const uniqueProductIds = new Set();
//                 const products = bestSellers
//                     .map(bs => bs.product)
//                     .filter(p => {
//                         if (!p) return false;
//                         if (uniqueProductIds.has(p._id.toString())) return false;
//                         uniqueProductIds.add(p._id.toString());
//                         return true;
//                     });

//                 console.log(`Extracted ${products.length} valid products from best sellers`);

//                 if (products.length > 0) {
//                     // Generate S3 URLs (Reused Logic)
//                     const productsWithImageUrls = products.map(product => {
//                         const productObj = { ...product };
//                         // Process images
//                         if (product.images && Array.isArray(product.images) && product.images.length > 0) {
//                             const sku1Images = product.images.filter(img => img.includes("_1"));
//                             if (sku1Images.length > 0) {
//                                 productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${sku1Images[0]}`;
//                             } else {
//                                 productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${product.images[0]}`;
//                             }
//                             productObj.allImages = product.images.map(img =>
//                                 `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${img}`
//                             );
//                         } else {
//                             productObj.images = [];
//                             productObj.allImages = [];
//                         }
//                         return productObj;
//                     });

//                     const totalPages = Math.ceil(totalBestSellers / limitNum);

//                     // Construct Response
//                     const response = {
//                         products: productsWithImageUrls.map(product => ({
//                             _id: product._id,
//                             sku: product.sku,
//                             ProductName: product.ProductName,
//                             eachPrice: product.eachPrice,
//                             stockLevel: product.stockLevel,
//                             type: product.type,
//                             primaryUnitsType: product.primaryUnitsType,
//                             sellingUOMUnit: product.sellingUOMUnit,
//                             typesOfPacks: product.typesOfPacks?.sort((a, b) => a.quantity - b.quantity) || [],
//                             pricingGroup: product.pricingGroup,
//                             commerceCategoriesOne: product.commerceCategoriesOne || [],
//                             commerceCategoriesTwo: product.commerceCategoriesTwo || [],
//                             commerceCategoriesThree: product.commerceCategoriesThree || [],
//                             commerceCategoriesFour: product.commerceCategoriesFour || [],
//                             storeDescription: product.storeDescription,
//                             pageTitle: product.pageTitle,
//                             eachBarcodes: product.eachBarcodes,
//                             packBarcodes: product.packBarcodes,
//                             images: product.images,
//                             allImages: product.allImages,
//                             badge: product.badge,
//                             taxable: product.taxable,
//                             taxPercentages: product.taxPercentages,
//                             sequence: product.sequence,
//                             createdAt: product.createdAt,
//                             updatedAt: product.updatedAt,
//                             comparePrice: product.comparePrice,
//                             inactive: product.inactive
//                         })),
//                         pagination: {
//                             currentPage: pageNum,
//                             totalPages: totalPages,
//                             totalProducts: totalBestSellers,
//                             hasNext: pageNum < totalPages,
//                             hasPrev: pageNum > 1
//                         },
//                         appliedFilters: {
//                             brandSlug,
//                             categorySlug,
//                             subCategorySlug,
//                             subCategoryTwoSlug
//                         },
//                         categoryInfo: {
//                             brand: brand || null,
//                             category: category || null,
//                             subCategory: subCategory || null,
//                             subCategoryTwo: subCategoryTwo || null
//                         }
//                     };

//                     return res.status(200).json(
//                         new ApiResponse(200, response, "Best Seller products fetched successfully")
//                     );
//                 } else {
//                     console.log("Best sellers found but no valid products linked. Falling back.");
//                 }
//             } else {
//                 console.log("No best sellers found. Falling back to normal product query.");
//             }
//         }
//         // ---------------------------------------------------------
//         // BEST SELLER LOGIC END
//         // ---------------------------------------------------------

//         // Check if any category slug was provided
//         const anyCategorySlugProvided =
//             (brandSlug && brandSlug !== 'null' && brandSlug !== 'undefined' && brandSlug !== '') ||
//             (categorySlug && categorySlug !== 'null' && categorySlug !== 'undefined' && categorySlug !== '') ||
//             (subCategorySlug && subCategorySlug !== 'null' && subCategorySlug !== 'undefined' && subCategorySlug !== '') ||
//             (subCategoryTwoSlug && subCategoryTwoSlug !== 'null' && subCategoryTwoSlug !== 'undefined' && subCategoryTwoSlug !== '');

//         // If any category slug was provided but none were found, return empty array
//         if (anyCategorySlugProvided && !brand && !category && !subCategory && !subCategoryTwo) {
//             console.log("Category slugs provided but no matching categories found. Returning empty array.");

//             return res.status(200).json(
//                 new ApiResponse(200, {
//                     products: [],
//                     pagination: {
//                         currentPage: parseInt(page),
//                         totalPages: 0,
//                         totalProducts: 0,
//                         hasNext: false,
//                         hasPrev: false
//                     },
//                     appliedFilters: {
//                         brandSlug,
//                         categorySlug,
//                         subCategorySlug,
//                         subCategoryTwoSlug
//                     },
//                     categoryInfo: {
//                         brand: null,
//                         category: null,
//                         subCategory: null,
//                         subCategoryTwo: null
//                     }
//                 }, "No products found for the specified categories")
//             );
//         }

//         // Build filter object for Product collection
//         const filter = {
//             inactive: { $ne: true }
//         };

//         // Add filters based on found categories - CORRECTED FOR ARRAYS
//         if (brand) {
//             filter.commerceCategoriesOne = { $in: [brand._id] };
//         }

//         if (category) {
//             filter.commerceCategoriesTwo = { $in: [category._id] };
//         }

//         if (subCategory) {
//             filter.commerceCategoriesThree = { $in: [subCategory._id] };
//         }

//         if (subCategoryTwo) {
//             filter.commerceCategoriesFour = { $in: [subCategoryTwo._id] };
//         }

//         console.log("Final MongoDB filter:", JSON.stringify(filter, null, 2));

//         // Validate pagination
//         const pageNum = parseInt(page);
//         const limitNum = parseInt(limit);
//         const skip = (pageNum - 1) * limitNum;

//         if (pageNum < 1 || limitNum < 1) {
//             throw new ApiError(400, "Invalid pagination parameters");
//         }

//         // Build sort object
//         const sortOptions = {};
//         switch (sortBy) {
//             case "sku":
//                 sortOptions.sku = sortOrder === "asc" ? 1 : -1;
//                 break;
//             case "eachPrice":
//                 sortOptions.eachPrice = sortOrder === "asc" ? 1 : -1;
//                 break;
//             case "createdAt":
//                 sortOptions.createdAt = sortOrder === "asc" ? 1 : -1;
//                 break;
//             case "bestSeller":
//             default:
//                 sortOptions.createdAt = -1;
//                 break;
//         }


//         // Execute query with population
//         const products = await Product.find(filter)
//             .populate([
//                 { path: 'pricingGroup', select: 'name' },
//                 { path: 'commerceCategoriesOne', select: 'name slug' },
//                 { path: 'commerceCategoriesTwo', select: 'name slug' },
//                 { path: 'commerceCategoriesThree', select: 'name slug' },
//                 { path: 'commerceCategoriesFour', select: 'name slug description descriptionColour' },
//                 { path: 'typesOfPacks', select: 'name quantity' },
//                 { path: 'badge' }
//             ])
//             .sort(sortOptions)
//             .skip(skip)
//             .limit(limitNum)
//             .lean();

//         // Get total count for pagination
//         const totalProducts = await Product.countDocuments(filter);
//         const totalPages = Math.ceil(totalProducts / limitNum);

//         console.log(`Found ${products.length} products out of ${totalProducts} total`);

//         // Process images and generate S3 URLs
//         const productsWithImageUrls = products.map(product => {
//             const productObj = { ...product };

//             if (product.images && Array.isArray(product.images) && product.images.length > 0) {
//                 const sku1Images = product.images.filter(img => img.includes("_1"));

//                 if (sku1Images.length > 0) {
//                     productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${sku1Images[0]}`;
//                 } else {
//                     productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${product.images[0]}`;
//                 }

//                 productObj.allImages = product.images.map(img =>
//                     `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${img}`
//                 );
//             } else {
//                 productObj.images = [];
//                 productObj.allImages = [];
//             }

//             return productObj;
//         });

//         // Format response with null checks
//         const response = {
//             products: productsWithImageUrls.map(product => ({
//                 _id: product._id,
//                 sku: product.sku,
//                 ProductName: product.ProductName,
//                 eachPrice: product.eachPrice,
//                 stockLevel: product.stockLevel,
//                 type: product.type,
//                 primaryUnitsType: product.primaryUnitsType,
//                 sellingUOMUnit: product.sellingUOMUnit,
//                 typesOfPacks: product.typesOfPacks?.sort((a, b) => a.quantity - b.quantity) || [],
//                 pricingGroup: product.pricingGroup,
//                 commerceCategoriesOne: product.commerceCategoriesOne || [],
//                 commerceCategoriesTwo: product.commerceCategoriesTwo || [],
//                 commerceCategoriesThree: product.commerceCategoriesThree || [],
//                 commerceCategoriesFour: product.commerceCategoriesFour || [],
//                 storeDescription: product.storeDescription,
//                 pageTitle: product.pageTitle,
//                 eachBarcodes: product.eachBarcodes,
//                 packBarcodes: product.packBarcodes,
//                 images: product.images,
//                 allImages: product.allImages,
//                 badge: product.badge,
//                 taxable: product.taxable,
//                 taxPercentages: product.taxPercentages,
//                 sequence: product.sequence,
//                 createdAt: product.createdAt,
//                 updatedAt: product.updatedAt,
//                 comparePrice: product.comparePrice,
//                 inactive: product.inactive
//             })),
//             pagination: {
//                 currentPage: pageNum,
//                 totalPages: totalPages,
//                 totalProducts: totalProducts,
//                 hasNext: pageNum < totalPages,
//                 hasPrev: pageNum > 1
//             },
//             appliedFilters: {
//                 brandSlug,
//                 categorySlug,
//                 subCategorySlug,
//                 subCategoryTwoSlug
//             },
//             categoryInfo: {
//                 brand: brand || null,
//                 category: category || null,
//                 subCategory: subCategory || null,
//                 subCategoryTwo: subCategoryTwo || null
//             }
//         };

//         res.status(200).json(
//             new ApiResponse(200, response, "Products fetched successfully")
//         );

//     } catch (error) {
//         console.error("Error fetching products by category slugs:", error);
//         throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
//     }
// };


//old serach products function 
const searchProducts = async (req, res) => {
    try {
        const {
            q: searchQuery,
            brand,
            category,
            minPrice,
            maxPrice,
            inStock,
            page = 1,
            limit = 10
        } = req.query;

        let searchTerm = searchQuery?.toString().trim() || '';
        console.log("search quer:", searchQuery)
        const pageNumber = parseInt(page);
        const limitNumber = parseInt(limit);

        // Start building the query object
        const query = {
            inactive: { $ne: true }
        };

        // Add search condition if search query exists
        if (searchTerm) {
            console.log("Searching for:", searchTerm);

            // Clean and prepare the search term
            const cleanedSearchTerm = searchTerm
                .toLowerCase()
                .replace(/\s+/g, ' ') // Normalize multiple spaces
                .trim();

            // Generate search variations based on the search term
            const generateSearchVariations = (term) => {
                const variations = new Set();

                // 1. Exact match (case-insensitive)
                variations.add(term);

                // 2. If term contains hyphen, add variations
                if (term.includes('-')) {
                    // Replace hyphen with space
                    variations.add(term.replace(/-/g, ' '));
                    // Remove hyphen completely
                    variations.add(term.replace(/-/g, ''));
                }

                // 3. If term contains space, add hyphen variation
                if (term.includes(' ')) {
                    variations.add(term.replace(/\s+/g, '-'));
                }

                return Array.from(variations).filter(v => v.length >= 2);
            };

            const variations = generateSearchVariations(cleanedSearchTerm);
            console.log("Search variations:", variations);

            if (variations.length > 0) {
                // Build more precise regex patterns
                const regexPatterns = variations.map(term => {
                    // Escape regex special characters
                    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    // Use word boundaries for more precise matching
                    // This ensures "wd" doesn't match "wood" or "sword"
                    return `\\b${escapedTerm}\\b`;
                });

                // Combine patterns with OR
                const combinedPattern = regexPatterns.join('|');

                console.log("Regex pattern:", combinedPattern);

                // Use $and with $or for more precise searching
                query.$and = [
                    {
                        $or: [
                            {
                                ProductName: {
                                    $regex: combinedPattern,
                                    $options: 'i'
                                }
                            },
                            {
                                sku: {
                                    $regex: combinedPattern,
                                    $options: 'i'
                                }
                            }
                        ]
                    }
                ];

                // Also try without word boundaries for shorter terms
                if (cleanedSearchTerm.length <= 3) {
                    const simplePatterns = variations.map(term =>
                        term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                    );
                    const simpleCombinedPattern = simplePatterns.join('|');

                    // Add this as an alternative condition
                    query.$and[0].$or.push(
                        {
                            ProductName: {
                                $regex: `^${simpleCombinedPattern}`,
                                $options: 'i'
                            }
                        },
                        {
                            sku: {
                                $regex: `^${simpleCombinedPattern}`,
                                $options: 'i'
                            }
                        }
                    );
                }
            }
        }

        // Add brand filter
        if (brand && mongoose.Types.ObjectId.isValid(brand)) {
            if (!query.$and) query.$and = [];
            query.$and.push({
                commerceCategoriesOne: new mongoose.Types.ObjectId(brand)
            });
        }

        // Add category filter
        if (category && mongoose.Types.ObjectId.isValid(category)) {
            if (!query.$and) query.$and = [];
            query.$and.push({
                commerceCategoriesTwo: new mongoose.Types.ObjectId(category)
            });
        }

        // Add price range filter
        if (minPrice || maxPrice) {
            if (!query.$and) query.$and = [];
            const priceCondition = {};
            if (minPrice) priceCondition.$gte = parseFloat(minPrice);
            if (maxPrice) priceCondition.$lte = parseFloat(maxPrice);
            query.$and.push({ eachPrice: priceCondition });
        }

        // Add stock filter
        if (inStock === 'true') {
            if (!query.$and) query.$and = [];
            query.$and.push({ stockLevel: { $gt: 0 } });
        }

        // If no search term but we have filters, adjust query structure
        if (!searchTerm && query.$and) {
            // Remove the unnecessary $and wrapper
            const baseQuery = { inactive: { $ne: true } };
            query.$and.forEach(condition => {
                Object.assign(baseQuery, condition);
            });
            // Replace query with simplified version
            Object.keys(query).forEach(key => delete query[key]);
            Object.assign(query, baseQuery);
        }

        console.log("Final Query:", JSON.stringify(query, null, 2));

        // Test with a simpler approach first for debugging
        let result;
        if (searchTerm) {
            // Try exact match first
            const exactMatchQuery = {
                inactive: { $ne: true },
                $or: [
                    { ProductName: new RegExp(`^${searchTerm}$`, 'i') },
                    { sku: new RegExp(`^${searchTerm}$`, 'i') }
                ]
            };

            const exactResults = await Product.countDocuments(exactMatchQuery);
            console.log("Exact match count:", exactResults);

            // If no exact matches, use the main query
            if (exactResults === 0) {
                result = await Product.aggregatePaginate(
                    Product.aggregate([{ $match: query }]),
                    { page: pageNumber, limit: limitNumber }
                );
            } else {
                // Use exact match for better precision
                result = await Product.aggregatePaginate(
                    Product.aggregate([{ $match: exactMatchQuery }]),
                    { page: pageNumber, limit: limitNumber }
                );
            }
        } else {
            // No search term, just filters
            result = await Product.aggregatePaginate(
                Product.aggregate([{ $match: query }]),
                { page: pageNumber, limit: limitNumber }
            );
        }

        // If still no results with the main query, try a more specific approach
        if (result.totalDocs === 0 && searchTerm) {
            console.log("Trying phrase-based search...");

            // Split into words and search for the phrase
            const words = searchTerm.split(/[-\s]+/).filter(w => w.length > 1);

            if (words.length > 1) {
                // Search for the exact phrase (with variations)
                const phraseVariations = [
                    words.join('-'),
                    words.join(' '),
                    words.join('')
                ];

                const phrasePatterns = phraseVariations.map(phrase => {
                    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    return `\\b${escaped}\\b`;
                });

                const phraseQuery = {
                    inactive: { $ne: true },
                    $or: [
                        {
                            ProductName: {
                                $regex: phrasePatterns.join('|'),
                                $options: 'i'
                            }
                        },
                        {
                            sku: {
                                $regex: phrasePatterns.join('|'),
                                $options: 'i'
                            }
                        }
                    ]
                };

                const phraseResult = await Product.aggregatePaginate(
                    Product.aggregate([{ $match: phraseQuery }]),
                    { page: pageNumber, limit: limitNumber }
                );

                if (phraseResult.totalDocs > 0) {
                    result = phraseResult;
                }
            }
        }

        // Build aggregation pipeline for results
        const aggregationPipeline = [
            { $match: query },
            {
                $lookup: {
                    from: 'brands',
                    localField: 'commerceCategoriesOne',
                    foreignField: '_id',
                    as: 'brand'
                }
            },
            {
                $lookup: {
                    from: 'categories',
                    localField: 'commerceCategoriesTwo',
                    foreignField: '_id',
                    as: 'category'
                }
            },
            {
                $lookup: {
                    from: 'subcategories',
                    localField: 'commerceCategoriesThree',
                    foreignField: '_id',
                    as: 'subcategory'
                }
            },
            {
                $lookup: {
                    from: 'subcategorytwos',
                    localField: 'commerceCategoriesFour',
                    foreignField: '_id',
                    as: 'subcategoryTwo'
                }
            },
            {
                $lookup: {
                    from: 'packstypes',
                    localField: 'typesOfPacks',
                    foreignField: '_id',
                    as: 'packTypes'
                }
            },
            {
                $lookup: {
                    from: 'itembadges',
                    localField: 'badge',
                    foreignField: '_id',
                    as: 'badgeInfo'
                }
            },
            {
                $addFields: {
                    brand: { $arrayElemAt: ['$brand', 0] },
                    category: { $arrayElemAt: ['$category', 0] },
                    subcategory: { $arrayElemAt: ['$subcategory', 0] },
                    subcategoryTwo: { $arrayElemAt: ['$subcategoryTwo', 0] },
                    badge: { $arrayElemAt: ['$badgeInfo', 0] }
                }
            },
            {
                $project: {
                    sequence: 1,
                    internalId: 1,
                    sku: 1,
                    ProductName: 1,
                    eachPrice: 1,
                    type: 1,
                    primaryUnitsType: 1,
                    sellingUOMUnit: 1,
                    stockLevel: 1,
                    typesOfPacks: 1,
                    packTypes: 1,
                    displayInWebsite: 1,
                    storeDescription: 1,
                    productImg: 1,
                    images: 1,
                    taxable: 1,
                    taxPercentages: 1,
                    comparePrice: 1,
                    pricingGroup: 1,
                    badge: {
                        _id: '$badge._id',
                        name: '$badge.name',
                        backgroundColor: '$badge.backgroundColor',
                        text: '$badge.text',
                        shape: '$badge.shape',
                        internalId: '$badge.internalId',
                        slug: '$badge.slug',
                        createdAt: '$badge.createdAt',
                        updatedAt: '$badge.updatedAt'
                    },
                    brand: {
                        _id: '$brand._id',
                        name: '$brand.name',
                        slug: '$brand.slug'
                    },
                    category: {
                        _id: '$category._id',
                        name: '$category.name',
                        slug: '$category.slug'
                    },
                    subcategory: {
                        _id: '$subcategory._id',
                        name: '$subcategory.name',
                        slug: '$subcategory.slug'
                    },
                    subcategoryTwo: {
                        _id: '$subcategoryTwo._id',
                        name: '$subcategoryTwo.name',
                        slug: '$subcategoryTwo.slug'
                    }
                }
            },
            {
                $sort: {
                    // Sort by relevance: exact matches first, then partial matches
                    [searchTerm ? {
                        $cond: {
                            if: { $regexMatch: { input: "$ProductName", regex: new RegExp(`^${searchTerm}$`, 'i') } },
                            then: 0,
                            else: 1
                        }
                    } : 'ProductName']: 1
                }
            }
        ];

        // Use aggregation pipeline if we have results
        if (result.totalDocs > 0) {
            const pipelineResult = await Product.aggregate(aggregationPipeline)
                // .skip(skip)
                .limit(limitNumber)
                .exec();

            result.docs = pipelineResult;
        }

        // Process results (your existing image URL processing code)
        const productsWithImageUrls = await Promise.all(
            result.docs.map(async (product) => {
                const obj = { ...product };

                const sku1Images = product.images ?
                    product.images.filter(img => img.includes("_1")) : [];

                if (sku1Images.length > 0) {
                    obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
                    obj.allImages = product.images.map(img =>
                        `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                    );
                } else if (product.images && product.images.length > 0) {
                    obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
                    obj.allImages = product.images.map(img =>
                        `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                    );
                } else {
                    obj.images = [];
                    obj.allImages = [];
                }

                return obj;
            })
        );

        const productWithSortedPacks = productsWithImageUrls.map(product => {
            if (product.packTypes && product.packTypes.length > 0) {
                product.packTypes.sort((a, b) => {
                    const quantityA = parseInt(a.quantity) || 0;
                    const quantityB = parseInt(b.quantity) || 0;
                    return quantityA - quantityB;
                });
            }
            return product;
        });

        const response = {
            statusCode: 200,
            message: result.totalDocs > 0 ? "Products retrieved successfully" : "No products found",
            data: productWithSortedPacks,
            pagination: {
                currentPage: pageNumber,
                totalPages: Math.ceil(result.totalDocs / limitNumber),
                totalProducts: result.totalDocs,
                hasNextPage: pageNumber < Math.ceil(result.totalDocs / limitNumber),
                hasPrevPage: pageNumber > 1,
                nextPage: pageNumber < Math.ceil(result.totalDocs / limitNumber) ? pageNumber + 1 : null,
                prevPage: pageNumber > 1 ? pageNumber - 1 : null
            },
            searchInfo: {
                searchQuery: searchTerm || '',
                filters: {
                    brand: brand || '',
                    category: category || '',
                    minPrice: minPrice || '',
                    maxPrice: maxPrice || '',
                    inStock: inStock || ''
                },
                resultsCount: productsWithImageUrls.length
            }
        };

        return res.status(200).json(response);

    } catch (error) {
        console.error("Error in advanced product search:", error);
        return res.status(500).json({
            statusCode: 500,
            message: "Internal server error while searching products",
            error: error.message
        });
    }
};

//search function new with best seller filter
// const searchProducts = async (req, res) => {
//     try {
//         const {
//             q: searchQuery,
//             brand,
//             category,
//             minPrice,
//             maxPrice,
//             inStock,
//             page = 1,
//             limit = 10,
//             sortBy
//         } = req.query;

//         // ---------------------------------------------------------
//         // BEST SELLER PRIORITY LOGIC
//         // ---------------------------------------------------------
//         if (sortBy === 'BestSeller') {
//             console.log("SortBy is BestSeller. Attempting to fetch from BestSeller collection...");

//             const pageNum = parseInt(page);
//             const limitNum = parseInt(limit);
//             const skip = (pageNum - 1) * limitNum;

//             // 1. Initial Match Stage: Filter BestSellers by Category/Brand IDs if provided
//             const bsMatch = {};
//             if (brand && mongoose.Types.ObjectId.isValid(brand)) {
//                 bsMatch.commerceCategoriesOne = new mongoose.Types.ObjectId(brand);
//             }
//             if (category && mongoose.Types.ObjectId.isValid(category)) {
//                 bsMatch.commerceCategoriesTwo = new mongoose.Types.ObjectId(category);
//             }

//             // 2. Build Product Filter (Search Text, Price, Stock)
//             const productMatch = {
//                 "product.inactive": { $ne: true }
//             };

//             // Search Term Logic (Identical to Standard Logic)
//             if (searchQuery && searchQuery.trim()) {
//                 const searchTerm = searchQuery.toString().trim();
//                 console.log("BestSeller Search Term:", searchTerm);

//                 const cleanedSearchTerm = searchTerm.toLowerCase().replace(/\s+/g, ' ').trim();

//                 // Helper to generate search variations
//                 const generateSearchVariations = (term) => {
//                     const variations = new Set([term]);
//                     if (term.includes('-')) {
//                         variations.add(term.replace(/-/g, ' '));
//                         variations.add(term.replace(/-/g, ''));
//                     }
//                     if (term.includes(' ')) {
//                         variations.add(term.replace(/\s+/g, '-'));
//                     }
//                     return Array.from(variations).filter(v => v.length >= 2);
//                 };

//                 const variations = generateSearchVariations(cleanedSearchTerm);
//                 const regexPatterns = variations.map(term => {
//                     const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
//                     return `\\b${escaped}\\b`;
//                 });
//                 const combinedPattern = regexPatterns.join('|');

//                 const searchConditions = [
//                     { "product.ProductName": { $regex: combinedPattern, $options: 'i' } },
//                     { "product.sku": { $regex: combinedPattern, $options: 'i' } }
//                 ];

//                 // Add simple pattern for short terms
//                 if (cleanedSearchTerm.length <= 3) {
//                     const simplePatterns = variations.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
//                     const simpleCombined = simplePatterns.join('|');
//                     searchConditions.push(
//                         { "product.ProductName": { $regex: `^${simpleCombined}`, $options: 'i' } },
//                         { "product.sku": { $regex: `^${simpleCombined}`, $options: 'i' } }
//                     );
//                 }

//                 productMatch.$or = searchConditions;
//             }

//             // Price Filter
//             if (minPrice || maxPrice) {
//                 productMatch["product.eachPrice"] = {};
//                 if (minPrice) productMatch["product.eachPrice"].$gte = parseFloat(minPrice);
//                 if (maxPrice) productMatch["product.eachPrice"].$lte = parseFloat(maxPrice);
//             }

//             // Stock Filter
//             if (inStock === 'true') {
//                 productMatch["product.stockLevel"] = { $gt: 0 };
//             }

//             console.log("BestSeller Aggregation Match:", JSON.stringify({ bsMatch, productMatch }, null, 2));

//             // 3. Aggregation Pipeline
//             const bsPipeline = [
//                 // Match BestSeller fields (Brand/Category)
//                 { $match: bsMatch },
//                 // Lookup Product
//                 {
//                     $lookup: {
//                         from: 'products',
//                         localField: 'product',
//                         foreignField: '_id',
//                         as: 'product'
//                     }
//                 },
//                 { $unwind: '$product' },
//                 // Match Product fields (Search, Price, Stock, Inactive)
//                 { $match: productMatch },
//                 // Sort by sellingQuantity DESC (BestSeller priority)
//                 { $sort: { sellingQuantity: -1 } },
//                 // Deduplicate by Product ID (keep the first/highest selling one)
//                 {
//                     $group: {
//                         _id: "$product._id",
//                         doc: { $first: "$$ROOT" }
//                     }
//                 },
//                 // Restore root structure
//                 { $replaceRoot: { newRoot: "$doc" } },
//                 // Sorting again after grouping to ensure page order is correct
//                 { $sort: { sellingQuantity: -1 } },
//                 // Pagination Facet
//                 {
//                     $facet: {
//                         metadata: [{ $count: "total" }],
//                         data: [
//                             { $skip: skip },
//                             { $limit: limitNum },
//                             // Populate references for the final response
//                             {
//                                 $lookup: {
//                                     from: 'brands',
//                                     localField: 'product.commerceCategoriesOne',
//                                     foreignField: '_id',
//                                     as: 'product.brand'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'categories',
//                                     localField: 'product.commerceCategoriesTwo',
//                                     foreignField: '_id',
//                                     as: 'product.category'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'subcategories',
//                                     localField: 'product.commerceCategoriesThree',
//                                     foreignField: '_id',
//                                     as: 'product.subcategory'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'subcategorytwos',
//                                     localField: 'product.commerceCategoriesFour',
//                                     foreignField: '_id',
//                                     as: 'product.subcategoryTwo'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'packstypes',
//                                     localField: 'product.typesOfPacks',
//                                     foreignField: '_id',
//                                     as: 'product.packTypes'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'itembadges',
//                                     localField: 'product.badge',
//                                     foreignField: '_id',
//                                     as: 'product.badgeInfo'
//                                 }
//                             }
//                         ]
//                     }
//                 }
//             ];

//             const bsResults = await BestSeller.aggregate(bsPipeline);
//             const metadata = bsResults[0].metadata[0];
//             const bestSellers = bsResults[0].data;
//             const totalDocs = metadata ? metadata.total : 0;

//             console.log(`BestSeller query returned ${totalDocs} unique products.`);

//             if (totalDocs > 0) {
//                 // Format Response
//                 const products = bestSellers.map(bs => {
//                     const p = bs.product;
//                     return {
//                         _id: p._id,
//                         sku: p.sku,
//                         ProductName: p.ProductName,
//                         eachPrice: p.eachPrice,
//                         stockLevel: p.stockLevel,
//                         type: p.type,
//                         primaryUnitsType: p.primaryUnitsType,
//                         sellingUOMUnit: p.sellingUOMUnit,
//                         typesOfPacks: p.packTypes ? p.packTypes.sort((a, b) => (parseInt(a.quantity) || 0) - (parseInt(b.quantity) || 0)) : [],
//                         displayInWebsite: p.displayInWebsite,
//                         storeDescription: p.storeDescription,
//                         productImg: p.productImg,
//                         images: p.images,
//                         taxable: p.taxable,
//                         taxPercentages: p.taxPercentages,
//                         comparePrice: p.comparePrice,
//                         pricingGroup: p.pricingGroup,
//                         badge: p.badgeInfo ? p.badgeInfo[0] : null,
//                         brand: p.brand ? p.brand[0] : null,
//                         category: p.category ? p.category[0] : null,
//                         subcategory: p.subcategory ? p.subcategory[0] : null,
//                         subcategoryTwo: p.subcategoryTwo ? p.subcategoryTwo[0] : null,
//                         // Best Seller specific fields can be added if needed
//                     };
//                 });

//                 // Generate Image URLs
//                 const productsWithImageUrls = products.map(product => {
//                     const obj = { ...product };
//                     if (product.images && Array.isArray(product.images) && product.images.length > 0) {
//                         const sku1Images = product.images.filter(img => img.includes("_1"));
//                         if (sku1Images.length > 0) {
//                             obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
//                             obj.allImages = product.images.map(img => `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`);
//                         } else {
//                             obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
//                             obj.allImages = product.images.map(img => `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`);
//                         }
//                     } else {
//                         obj.images = [];
//                         obj.allImages = [];
//                     }
//                     return obj;
//                 });

//                 return res.status(200).json({
//                     statusCode: 200,
//                     message: "Best Seller products retrieved successfully",
//                     data: productsWithImageUrls,
//                     pagination: {
//                         currentPage: pageNum,
//                         totalPages: Math.ceil(totalDocs / limitNum),
//                         totalProducts: totalDocs,
//                         hasNextPage: pageNum < Math.ceil(totalDocs / limitNum),
//                         hasPrevPage: pageNum > 1,
//                         nextPage: pageNum < Math.ceil(totalDocs / limitNum) ? pageNum + 1 : null,
//                         prevPage: pageNum > 1 ? pageNum - 1 : null
//                     },
//                     searchInfo: {
//                         searchQuery: searchQuery || '',
//                         filters: { brand, category, minPrice, maxPrice, inStock },
//                         resultsCount: productsWithImageUrls.length,
//                         source: "BestSeller"
//                     }
//                 });
//             } else {
//                 console.log("No Best Sellers matched. Falling back to Standard Search...");
//             }
//         }

//         // ---------------------------------------------------------
//         // STANDARD PRODUCT SEARCH LOGIC (Fallback or Default)
//         // ---------------------------------------------------------

//         let searchTerm = searchQuery?.toString().trim() || '';
//         console.log("Standard Search Query:", searchQuery)
//         const pageNumber = parseInt(page);
//         const limitNumber = parseInt(limit);

//         // Start building the query object
//         const query = {
//             inactive: { $ne: true }
//         };

//         // Add search condition if search query exists
//         if (searchTerm) {
//             console.log("Searching for:", searchTerm);

//             // Clean and prepare the search term
//             const cleanedSearchTerm = searchTerm
//                 .toLowerCase()
//                 .replace(/\s+/g, ' ') // Normalize multiple spaces
//                 .trim();

//             // Generate search variations based on the search term
//             const generateSearchVariations = (term) => {
//                 const variations = new Set();

//                 // 1. Exact match (case-insensitive)
//                 variations.add(term);

//                 // 2. If term contains hyphen, add variations
//                 if (term.includes('-')) {
//                     // Replace hyphen with space
//                     variations.add(term.replace(/-/g, ' '));
//                     // Remove hyphen completely
//                     variations.add(term.replace(/-/g, ''));
//                 }

//                 // 3. If term contains space, add hyphen variation
//                 if (term.includes(' ')) {
//                     variations.add(term.replace(/\s+/g, '-'));
//                 }

//                 return Array.from(variations).filter(v => v.length >= 2);
//             };

//             const variations = generateSearchVariations(cleanedSearchTerm);
//             console.log("Search variations:", variations);

//             if (variations.length > 0) {
//                 // Build more precise regex patterns
//                 const regexPatterns = variations.map(term => {
//                     // Escape regex special characters
//                     const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
//                     // Use word boundaries for more precise matching
//                     // This ensures "wd" doesn't match "wood" or "sword"
//                     return `\\b${escapedTerm}\\b`;
//                 });

//                 // Combine patterns with OR
//                 const combinedPattern = regexPatterns.join('|');

//                 console.log("Regex pattern:", combinedPattern);

//                 // Use $and with $or for more precise searching
//                 query.$and = [
//                     {
//                         $or: [
//                             {
//                                 ProductName: {
//                                     $regex: combinedPattern,
//                                     $options: 'i'
//                                 }
//                             },
//                             {
//                                 sku: {
//                                     $regex: combinedPattern,
//                                     $options: 'i'
//                                 }
//                             }
//                         ]
//                     }
//                 ];

//                 // Also try without word boundaries for shorter terms
//                 if (cleanedSearchTerm.length <= 3) {
//                     const simplePatterns = variations.map(term =>
//                         term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
//                     );
//                     const simpleCombinedPattern = simplePatterns.join('|');

//                     // Add this as an alternative condition
//                     query.$and[0].$or.push(
//                         {
//                             ProductName: {
//                                 $regex: `^${simpleCombinedPattern}`,
//                                 $options: 'i'
//                             }
//                         },
//                         {
//                             sku: {
//                                 $regex: `^${simpleCombinedPattern}`,
//                                 $options: 'i'
//                             }
//                         }
//                     );
//                 }
//             }
//         }

//         // Add brand filter
//         if (brand && mongoose.Types.ObjectId.isValid(brand)) {
//             if (!query.$and) query.$and = [];
//             query.$and.push({
//                 commerceCategoriesOne: new mongoose.Types.ObjectId(brand)
//             });
//         }

//         // Add category filter
//         if (category && mongoose.Types.ObjectId.isValid(category)) {
//             if (!query.$and) query.$and = [];
//             query.$and.push({
//                 commerceCategoriesTwo: new mongoose.Types.ObjectId(category)
//             });
//         }

//         // Add price range filter
//         if (minPrice || maxPrice) {
//             if (!query.$and) query.$and = [];
//             const priceCondition = {};
//             if (minPrice) priceCondition.$gte = parseFloat(minPrice);
//             if (maxPrice) priceCondition.$lte = parseFloat(maxPrice);
//             query.$and.push({ eachPrice: priceCondition });
//         }

//         // Add stock filter
//         if (inStock === 'true') {
//             if (!query.$and) query.$and = [];
//             query.$and.push({ stockLevel: { $gt: 0 } });
//         }

//         // If no search term but we have filters, adjust query structure
//         if (!searchTerm && query.$and) {
//             // Remove the unnecessary $and wrapper
//             const baseQuery = { inactive: { $ne: true } };
//             query.$and.forEach(condition => {
//                 Object.assign(baseQuery, condition);
//             });
//             // Replace query with simplified version
//             Object.keys(query).forEach(key => delete query[key]);
//             Object.assign(query, baseQuery);
//         }

//         console.log("Final Query:", JSON.stringify(query, null, 2));

//         // Test with a simpler approach first for debugging
//         let result;
//         if (searchTerm) {
//             // Try exact match first
//             const exactMatchQuery = {
//                 inactive: { $ne: true },
//                 $or: [
//                     { ProductName: new RegExp(`^${searchTerm}$`, 'i') },
//                     { sku: new RegExp(`^${searchTerm}$`, 'i') }
//                 ]
//             };

//             const exactResults = await Product.countDocuments(exactMatchQuery);
//             console.log("Exact match count:", exactResults);

//             // If no exact matches, use the main query
//             if (exactResults === 0) {
//                 result = await Product.aggregatePaginate(
//                     Product.aggregate([{ $match: query }]),
//                     { page: pageNumber, limit: limitNumber }
//                 );
//             } else {
//                 // Use exact match for better precision
//                 result = await Product.aggregatePaginate(
//                     Product.aggregate([{ $match: exactMatchQuery }]),
//                     { page: pageNumber, limit: limitNumber }
//                 );
//             }
//         } else {
//             // No search term, just filters
//             result = await Product.aggregatePaginate(
//                 Product.aggregate([{ $match: query }]),
//                 { page: pageNumber, limit: limitNumber }
//             );
//         }

//         // If still no results with the main query, try a more specific approach
//         if (result.totalDocs === 0 && searchTerm) {
//             console.log("Trying phrase-based search...");

//             // Split into words and search for the phrase
//             const words = searchTerm.split(/[-\s]+/).filter(w => w.length > 1);

//             if (words.length > 1) {
//                 // Search for the exact phrase (with variations)
//                 const phraseVariations = [
//                     words.join('-'),
//                     words.join(' '),
//                     words.join('')
//                 ];

//                 const phrasePatterns = phraseVariations.map(phrase => {
//                     const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
//                     return `\\b${escaped}\\b`;
//                 });

//                 const phraseQuery = {
//                     inactive: { $ne: true },
//                     $or: [
//                         {
//                             ProductName: {
//                                 $regex: phrasePatterns.join('|'),
//                                 $options: 'i'
//                             }
//                         },
//                         {
//                             sku: {
//                                 $regex: phrasePatterns.join('|'),
//                                 $options: 'i'
//                             }
//                         }
//                     ]
//                 };

//                 const phraseResult = await Product.aggregatePaginate(
//                     Product.aggregate([{ $match: phraseQuery }]),
//                     { page: pageNumber, limit: limitNumber }
//                 );

//                 if (phraseResult.totalDocs > 0) {
//                     result = phraseResult;
//                 }
//             }
//         }

//         // Build aggregation pipeline for results
//         const aggregationPipeline = [
//             { $match: query },
//             {
//                 $lookup: {
//                     from: 'brands',
//                     localField: 'commerceCategoriesOne',
//                     foreignField: '_id',
//                     as: 'brand'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'categories',
//                     localField: 'commerceCategoriesTwo',
//                     foreignField: '_id',
//                     as: 'category'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'subcategories',
//                     localField: 'commerceCategoriesThree',
//                     foreignField: '_id',
//                     as: 'subcategory'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'subcategorytwos',
//                     localField: 'commerceCategoriesFour',
//                     foreignField: '_id',
//                     as: 'subcategoryTwo'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'packstypes',
//                     localField: 'typesOfPacks',
//                     foreignField: '_id',
//                     as: 'packTypes'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'itembadges',
//                     localField: 'badge',
//                     foreignField: '_id',
//                     as: 'badgeInfo'
//                 }
//             },
//             {
//                 $addFields: {
//                     brand: { $arrayElemAt: ['$brand', 0] },
//                     category: { $arrayElemAt: ['$category', 0] },
//                     subcategory: { $arrayElemAt: ['$subcategory', 0] },
//                     subcategoryTwo: { $arrayElemAt: ['$subcategoryTwo', 0] },
//                     badge: { $arrayElemAt: ['$badgeInfo', 0] }
//                 }
//             },
//             {
//                 $project: {
//                     sequence: 1,
//                     internalId: 1,
//                     sku: 1,
//                     ProductName: 1,
//                     eachPrice: 1,
//                     type: 1,
//                     primaryUnitsType: 1,
//                     sellingUOMUnit: 1,
//                     stockLevel: 1,
//                     typesOfPacks: 1,
//                     packTypes: 1,
//                     displayInWebsite: 1,
//                     storeDescription: 1,
//                     productImg: 1,
//                     images: 1,
//                     taxable: 1,
//                     taxPercentages: 1,
//                     comparePrice: 1,
//                     pricingGroup: 1,
//                     badge: {
//                         _id: '$badge._id',
//                         name: '$badge.name',
//                         backgroundColor: '$badge.backgroundColor',
//                         text: '$badge.text',
//                         shape: '$badge.shape',
//                         internalId: '$badge.internalId',
//                         slug: '$badge.slug',
//                         createdAt: '$badge.createdAt',
//                         updatedAt: '$badge.updatedAt'
//                     },
//                     brand: {
//                         _id: '$brand._id',
//                         name: '$brand.name',
//                         slug: '$brand.slug'
//                     },
//                     category: {
//                         _id: '$category._id',
//                         name: '$category.name',
//                         slug: '$category.slug'
//                     },
//                     subcategory: {
//                         _id: '$subcategory._id',
//                         name: '$subcategory.name',
//                         slug: '$subcategory.slug'
//                     },
//                     subcategoryTwo: {
//                         _id: '$subcategoryTwo._id',
//                         name: '$subcategoryTwo.name',
//                         slug: '$subcategoryTwo.slug'
//                     }
//                 }
//             },
//             {
//                 $sort: {
//                     // Sort by relevance: exact matches first, then partial matches
//                     [searchTerm ? {
//                         $cond: {
//                             if: { $regexMatch: { input: "$ProductName", regex: new RegExp(`^${searchTerm}$`, 'i') } },
//                             then: 0,
//                             else: 1
//                         }
//                     } : 'ProductName']: 1
//                 }
//             }
//         ];

//         // Use aggregation pipeline if we have results
//         if (result.totalDocs > 0) {
//             const pipelineResult = await Product.aggregate(aggregationPipeline)
//                 // .skip(skip)
//                 .limit(limitNumber)
//                 .exec();

//             result.docs = pipelineResult;
//         }

//         // Process results (your existing image URL processing code)
//         const productsWithImageUrls = await Promise.all(
//             result.docs.map(async (product) => {
//                 const obj = { ...product };

//                 const sku1Images = product.images ?
//                     product.images.filter(img => img.includes("_1")) : [];

//                 if (sku1Images.length > 0) {
//                     obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
//                     obj.allImages = product.images.map(img =>
//                         `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
//                     );
//                 } else if (product.images && product.images.length > 0) {
//                     obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
//                     obj.allImages = product.images.map(img =>
//                         `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
//                     );
//                 } else {
//                     obj.images = [];
//                     obj.allImages = [];
//                 }

//                 return obj;
//             })
//         );

//         const productWithSortedPacks = productsWithImageUrls.map(product => {
//             if (product.packTypes && product.packTypes.length > 0) {
//                 product.packTypes.sort((a, b) => {
//                     const quantityA = parseInt(a.quantity) || 0;
//                     const quantityB = parseInt(b.quantity) || 0;
//                     return quantityA - quantityB;
//                 });
//             }
//             return product;
//         });

//         const response = {
//             statusCode: 200,
//             message: result.totalDocs > 0 ? "Products retrieved successfully" : "No products found",
//             data: productWithSortedPacks,
//             pagination: {
//                 currentPage: pageNumber,
//                 totalPages: Math.ceil(result.totalDocs / limitNumber),
//                 totalProducts: result.totalDocs,
//                 hasNextPage: pageNumber < Math.ceil(result.totalDocs / limitNumber),
//                 hasPrevPage: pageNumber > 1,
//                 nextPage: pageNumber < Math.ceil(result.totalDocs / limitNumber) ? pageNumber + 1 : null,
//                 prevPage: pageNumber > 1 ? pageNumber - 1 : null
//             },
//             searchInfo: {
//                 searchQuery: searchTerm || '',
//                 filters: {
//                     brand: brand || '',
//                     category: category || '',
//                     minPrice: minPrice || '',
//                     maxPrice: maxPrice || '',
//                     inStock: inStock || ''
//                 },
//                 resultsCount: productsWithImageUrls.length
//             }
//         };

//         return res.status(200).json(response);

//     } catch (error) {
//         console.error("Error in advanced product search:", error);
//         return res.status(500).json({
//             statusCode: 500,
//             message: "Internal server error while searching products",
//             error: error.message
//         });
//     }
// };

const getSearchSuggestions = async (req, res) => {
    try {
        const { q: searchQuery, limit = 5 } = req.query;

        if (!searchQuery || searchQuery.trim() === '') {
            return res.status(400).json({
                statusCode: 400,
                message: "Search query is required",
                data: []
            });
        }

        const searchTerm = searchQuery.trim();
        const limitNumber = parseInt(limit);

        const suggestions = await Product.aggregate([
            {
                $match: {
                    $and: [
                        { inactive: { $ne: true } },
                        { displayInWebsite: { $ne: false } },
                        {
                            $or: [
                                {
                                    ProductName: {
                                        $regex: searchTerm,
                                        $options: 'i'
                                    }
                                },
                                {
                                    sku: {
                                        $regex: searchTerm,
                                        $options: 'i'
                                    }
                                }
                            ]
                        }
                    ]
                }
            },
            {
                $project: {
                    _id: 1,
                    sku: 1,
                    ProductName: 1,
                    productImg: 1,
                    eachPrice: 1,
                    brand: '$commerceCategoriesOne'
                }
            },
            {
                $lookup: {
                    from: 'brands',
                    localField: 'brand',
                    foreignField: '_id',
                    as: 'brandInfo'
                }
            },
            {
                $addFields: {
                    brandName: { $arrayElemAt: ['$brandInfo.name', 0] }
                }
            },
            {
                $project: {
                    sku: 1,
                    ProductName: 1,
                    productImg: 1,
                    eachPrice: 1,
                    brandName: 1
                }
            },
            {
                $limit: limitNumber
            }
        ]);

        return res.status(200).json({
            statusCode: 200,
            message: "Search suggestions retrieved successfully",
            data: suggestions,
            searchQuery: searchTerm
        });

    } catch (error) {
        console.error("Error getting search suggestions:", error);
        return res.status(500).json({
            statusCode: 500,
            message: "Internal server error while getting search suggestions",
            error: error.message
        });
    }
};

const checkBulkStock = async (req, res) => {
    const { ids } = req.body;

    try {
        // Validate input
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            return res.json(new ApiResponse(400, null, "Product IDs array is required"));
        }

        // Fetch all products in one query
        const products = await Product.find({
            _id: { $in: ids }
        });

        if (!products || products.length === 0) {
            return res.json(new ApiResponse(404, null, "No products found"));
        }

        // Separate products into in-stock, out-of-stock, and inactive
        const inStock = [];
        const outOfStock = [];
        const inactive = [];

        products.forEach(product => {

            if (product.inactive === true) {
                inactive.push({
                    _id: product._id,
                    sku: product.sku,
                    ProductName: product.ProductName,
                    inactive: product.inactive
                });
            }

            if (!product.stockLevel || product.stockLevel <= 0) {
                outOfStock.push({
                    _id: product._id,
                    sku: product.sku,
                    ProductName: product.ProductName,
                    stockLevel: product.stockLevel || 0
                });
            } else {
                inStock.push({
                    _id: product._id,
                    sku: product.sku,
                    ProductName: product.ProductName,
                    stockLevel: product.stockLevel
                });
            }


        });


        // Check if any requested IDs weren't found
        const foundIds = products.map(p => p._id.toString());
        const notFound = ids.filter(id => !foundIds.includes(id.toString()));

        const responseData = {
            inStock,
            outOfStock,
            inactive,
            notFound: notFound.length > 0 ? notFound : [],
            summary: {
                total: ids.length,
                inStockCount: inStock.length,
                outOfStockCount: outOfStock.length,
                notFoundCount: notFound.length
            }
        };

        res.json(new ApiResponse(
            200,
            responseData,
            outOfStock.length > 0
                ? `${outOfStock.length} product(s) out of stock`
                : "All products in stock"
        ));

    } catch (error) {
        console.error("Error checking bulk product stock status:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const changeProductStatus = async (req, res) => {
    try {
        const { productId } = req.body;

        // Validate if productId is provided
        if (!productId) {
            return res.status(400).json(new ApiResponse(400, null, "Product ID is required"));
        }

        // Find the product
        const product = await Product.findById(productId);

        if (!product) {
            return res.status(404).json(new ApiResponse(404, null, "Product not found"));
        }

        // Toggle the inactive status
        product.inactive = !product.inactive;

        // Save the updated product
        await product.save();

        // Return the updated product
        return res.status(200).json(new ApiResponse(200, {
            productId: product._id,
            sku: product.sku,
            ProductName: product.ProductName,
            inactive: product.inactive,
            status: product.inactive ? "Inactive" : "Active"
        }, `Product status updated successfully. Product is now ${product.inactive ? 'inactive' : 'active'}`));

    } catch (error) {
        console.error("Error changing product status:", error);
        return res.status(error.statusCode || 500).json(new ApiError(error.statusCode || 500, error.message || "Internal server error"));
    }
};


export {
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

};