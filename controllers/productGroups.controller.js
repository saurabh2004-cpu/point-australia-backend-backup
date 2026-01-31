import ProductGroup from "../models/productGroups.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import Product from "../models/products.schema.js";
import { exportPricingGroupDiscounts } from "./pricingGroupsDiscounts.controller.js";
import { s3 } from '../app.js';
import { getExtensionFromMime, invalidateImageFromCloudFront } from "../utils/helper.js";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import PricingGroups from "../models/pricingGroups.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import Tax from "../models/tax.schema.js";
import mongoose from "mongoose";
import BestSeller from "../models/bestSellingProducts.schema.js";


const createProductGroup = async (req, res, next) => {
    try {
        const {
            sku,
            name,
            slug,
            products,
            price,
            eachPrice,
            comparePrice,
            commerceCategoriesOne,
            commerceCategoriesTwo,
            commerceCategoriesThree,
            commerceCategoriesFour,
            pricingGroup,
            storeDescription,
            pageTitle,
            eachBarcodes,
            packBarcodes,
            taxable,
            sequence
        } = req.body;

        console.log("Creating product group:", req.body);

        // Validate required fields
        if ([name, slug, sku].some((field) => !field || field.trim() === "")) {
            throw new ApiError(400, "Name, slug, and SKU are required");
        }

        if (!products || products.length === 0) {
            throw new ApiError(400, "At least one product is required");
        }

        if (eachPrice === undefined || eachPrice === null) {
            throw new ApiError(400, "Each Price is required");
        }

        if (price === undefined || price === null) {
            throw new ApiError(400, "Total Price is required");
        }

        // Check if at least one brand is selected
        if (!commerceCategoriesOne || commerceCategoriesOne.length === 0) {
            throw new ApiError(400, "At least one brand (Commerce Category One) is required");
        }

        // Check if thumbnail exists
        if (!req.files || !req.files.productGroupThumbnail) {
            throw new ApiError(400, "Thumbnail Image is required");
        }

        const thumbnailFile = req.files.productGroupThumbnail[0];

        // Check for existing product group with same slug
        const existingSlug = await ProductGroup.findOne({ slug: slug.trim() });
        if (existingSlug) {
            throw new ApiError(400, "ProductGroup with this slug already exists");
        }

        // Check for existing product group with same name
        const existingName = await ProductGroup.findOne({ name: name.trim() });
        if (existingName) {
            throw new ApiError(400, "ProductGroup with this name already exists");
        }

        // Validate pricing group if provided
        let pricingGroupId = null;
        if (pricingGroup && pricingGroup.trim() !== "") {
            const pricingGroupExists = await PricingGroups.findById(pricingGroup);
            if (!pricingGroupExists) {
                throw new ApiError(400, "Pricing Group not found");
            }
            pricingGroupId = pricingGroupExists._id;
        }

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

        // Parse category arrays from string if needed
        const parseCategoryArray = (categoryData) => {
            if (!categoryData) return [];
            if (Array.isArray(categoryData)) return categoryData;
            if (typeof categoryData === 'string') {
                try {
                    return JSON.parse(categoryData);
                } catch (e) {
                    return categoryData.split(',').map(id => id.trim()).filter(id => id);
                }
            }
            return [categoryData];
        };

        const commerceCategoriesOneArray = parseCategoryArray(commerceCategoriesOne);
        const commerceCategoriesTwoArray = parseCategoryArray(commerceCategoriesTwo);
        const commerceCategoriesThreeArray = parseCategoryArray(commerceCategoriesThree);
        const commerceCategoriesFourArray = parseCategoryArray(commerceCategoriesFour);

        // Validate all commerce categories
        const validBrandIds = await validateCategoryArray(commerceCategoriesOneArray, Brand, "Brand");
        const validCategoryIds = await validateCategoryArray(commerceCategoriesTwoArray, Category, "Category");
        const validSubCategoryIds = await validateCategoryArray(commerceCategoriesThreeArray, SubCategory, "Sub Category");
        const validSubCategoryTwoIds = await validateCategoryArray(commerceCategoriesFourArray, SubCategoryTwo, "Sub Category Two");

        // Parse and validate products array
        let productsArray;
        try {
            productsArray = Array.isArray(products) ? products : JSON.parse(products);

            // Validate each product object and check stock levels
            for (let productObj of productsArray) {
                if (!productObj.product || !productObj.packType ||
                    productObj.packQuantity === undefined || productObj.unitsQuantity === undefined) {
                    throw new ApiError(400, "Each product must have product, packType, packQuantity, and unitsQuantity");
                }

                // Check if product exists
                const productExists = await Product.findById(productObj.product);
                if (!productExists) {
                    throw new ApiError(400, `Product with ID ${productObj.product} not found`);
                }

                // Calculate total quantity to deduct
                const totalQuantityToDeduct = productObj.packQuantity * productObj.unitsQuantity;

                // Check if sufficient stock is available
                if (productExists.stockLevel < totalQuantityToDeduct) {
                    throw new ApiError(400, `Insufficient stock for product ${productExists.sku}. Available: ${productExists.stockLevel}, Required: ${totalQuantityToDeduct}`);
                }
            }
        } catch (parseError) {
            console.error("Products parse error:", parseError);
            throw new ApiError(400, "Invalid products format. Expected array of objects with product, packType, packQuantity, unitsQuantity");
        }

        // Handle image uploads
        const imageUrls = [];

        // Upload thumbnail to S3 as sku_1
        const thumbnailExt = getExtensionFromMime(thumbnailFile.mimetype);
        const thumbnailKey = `product-images/${sku}_1.${thumbnailExt}`;

        const thumbnailCommand = new PutObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: thumbnailKey,
            Body: thumbnailFile.buffer,
            ContentType: thumbnailFile.mimetype,
        });

        await s3.send(thumbnailCommand);

        // Store just the filename for thumbnail (sku_1)
        const thumbnailFilename = `${sku}_1.${thumbnailExt}`;

        // Upload additional images if provided (starting from sku_2)
        if (req.files.images && Array.isArray(req.files.images) && req.files.images.length > 0) {
            const imageFiles = req.files.images;

            for (let i = 0; i < imageFiles.length; i++) {
                const file = imageFiles[i];
                const imageExt = getExtensionFromMime(file.mimetype);
                // Start from sku_2, sku_3, etc.
                const imageNumber = i + 2;
                const imageKey = `product-images/${sku}_${imageNumber}.${imageExt}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: imageKey,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);

                const imageFilename = `${sku}_${imageNumber}.${imageExt}`;
                console.log("Additional image uploaded to S3:", imageFilename);
                imageUrls.push(imageFilename);
            }
        }

        // Parse taxable field properly
        let isTaxable = true; // default to true
        if (taxable !== undefined && taxable !== null) {
            if (typeof taxable === 'string') {
                isTaxable = taxable.toLowerCase() === 'true';
            } else if (typeof taxable === 'boolean') {
                isTaxable = taxable;
            } else {
                isTaxable = Boolean(taxable);
            }
        }

        // Create product group with all fields
        const productGroupData = {
            sku: sku.trim(),
            name: name.trim(),
            slug: slug.trim().toLowerCase(),
            products: productsArray,
            price: parseFloat(price),
            eachPrice: parseFloat(eachPrice),
            comparePrice: comparePrice ? parseFloat(comparePrice) : null,
            thumbnail: thumbnailFilename,
            images: imageUrls,
            commerceCategoriesOne: validBrandIds,
            commerceCategoriesTwo: validCategoryIds,
            commerceCategoriesThree: validSubCategoryIds,
            commerceCategoriesFour: validSubCategoryTwoIds,
            pricingGroup: pricingGroupId,
            storeDescription: storeDescription?.trim() || '',
            pageTitle: pageTitle?.trim() || '',
            eachBarcodes: eachBarcodes?.trim() || '',
            packBarcodes: packBarcodes?.trim() || '',
            taxable: isTaxable,
            sequence: sequence ? parseInt(sequence) : null
        };

        const productGroup = await ProductGroup.create(productGroupData);

        if (!productGroup) {
            throw new ApiError(500, "Error while creating productGroup");
        }

        // Reduce stock levels for all products in the product group
        try {
            for (let productObj of productsArray) {
                const totalQuantityToDeduct = productObj.packQuantity * productObj.unitsQuantity;

                // Update product stock level
                await Product.findByIdAndUpdate(
                    productObj.product,
                    {
                        $inc: { stockLevel: -totalQuantityToDeduct }
                    },
                    { new: true }
                );

                console.log(`Reduced stock for product ${productObj.product} by ${totalQuantityToDeduct} units`);
            }
        } catch (stockError) {
            // If stock update fails, delete the created product group
            await ProductGroup.findByIdAndDelete(productGroup._id);
            throw new ApiError(500, "Error updating product stock levels");
        }

        // Handle tax if taxable is true
        if (isTaxable) {
            const taxExists = await Tax.findOne({});
            if (taxExists) {
                productGroup.taxPercentages = taxExists.percentage;
                await productGroup.save();
            }
        }

        // Populate references for response
        await productGroup.populate([
            { path: 'pricingGroup' },
            { path: 'commerceCategoriesOne' },
            { path: 'commerceCategoriesTwo' },
            { path: 'commerceCategoriesThree' },
            { path: 'commerceCategoriesFour' },
            { path: 'products.product' }
        ]);

        return res.status(200).json(
            new ApiResponse(200, productGroup, "ProductGroup created successfully and stock levels updated")
        );

    } catch (error) {
        console.error("Error creating product group:", error);
        next(error);
    }
};

const updateProductGroup = async (req, res, next) => {
    try {
        const { id } = req.params;
        let updateData = req.body;

        console.log("inacticve status", updateData.inactive);
        console.log("inacticve status typeee", typeof updateData.inactive);
        // console.log("Update data received for product group:", updateData);
        // console.log("Files received:", req.files);
        // console.log("Images to delete:", updateData.imagesToDelete);

        if (updateData.inactive !== undefined) {
            console.log("Processing inactive field:", updateData.inactive);

            if (typeof updateData.inactive === 'string') {
                // Handle string values like "true", "false", "True", "False", "1", "0"
                const lowerCaseInactive = updateData.inactive.toLowerCase();
                if (lowerCaseInactive === 'true' || lowerCaseInactive === '1') {
                    updateData.inactive = true;
                } else if (lowerCaseInactive === 'false' || lowerCaseInactive === '0') {
                    updateData.inactive = false;
                } else {
                    // If it's some other string, convert to boolean
                    updateData.inactive = Boolean(updateData.inactive);
                }
            } else if (typeof updateData.inactive === 'boolean') {
                // Already boolean, keep as is
                updateData.inactive = updateData.inactive;
            } else {
                // For numbers or other types, convert to boolean
                updateData.inactive = Boolean(updateData.inactive);
            }

            console.log("Processed inactive to:", updateData.inactive);
            console.log("Processed inactive type:", typeof updateData.inactive);
        }

        // **FIX: Handle empty commerce categories properly**
        // First, parse the incoming data properly
        const commerceCategoryFields = [
            'commerceCategoriesOne',
            'commerceCategoriesTwo',
            'commerceCategoriesThree',
            'commerceCategoriesFour'
        ];

        // Process commerce categories from form data
        commerceCategoryFields.forEach(field => {
            // If field exists in updateData
            if (field in updateData) {
                // Check if it's already an array (from JSON.parse)
                if (Array.isArray(updateData[field])) {
                    // Already an array, keep as is
                    return;
                }

                // Check if it's a string representation
                if (typeof updateData[field] === 'string') {
                    if (updateData[field] === '[]' || updateData[field] === '') {
                        updateData[field] = [];
                    } else if (updateData[field].startsWith('[') && updateData[field].endsWith(']')) {
                        // Try to parse JSON array
                        try {
                            const parsed = JSON.parse(updateData[field]);
                            if (Array.isArray(parsed)) {
                                updateData[field] = parsed;
                            }
                        } catch (error) {
                            console.warn(`Could not parse ${field} as JSON:`, updateData[field]);
                            // If it's a single value, convert to array
                            updateData[field] = [updateData[field]];
                        }
                    } else {
                        // Single value, convert to array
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

        // Extract individual fields for validation
        let {
            sku,
            name,
            slug,
            products,
            price,
            eachPrice,
            comparePrice,
            pricingGroup,
            storeDescription,
            pageTitle,
            eachBarcodes,
            packBarcodes,
            taxable,
            sequence,
            imagesToDelete
        } = updateData;

        // Validate required fields
        if ([name, slug, sku].some((field) => !field || field.trim() === "")) {
            throw new ApiError(400, "Name, slug, and SKU are required");
        }

        if (!products || products.length === 0) {
            throw new ApiError(400, "At least one product is required");
        }

        if (eachPrice === undefined || eachPrice === null) {
            throw new ApiError(400, "Each Price is required");
        }

        if (price === undefined || price === null) {
            throw new ApiError(400, "Total Price is required");
        }

        // Find existing product group with populated products
        const productGroup = await ProductGroup.findById(id).populate('products.product');
        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        // Check for duplicate slug (excluding current product group)
        const existingSlug = await ProductGroup.findOne({
            slug: slug.trim(),
            _id: { $ne: id }
        });
        if (existingSlug) {
            throw new ApiError(400, "ProductGroup with this slug already exists");
        }

        // Check for duplicate name (excluding current product group)
        const existingName = await ProductGroup.findOne({
            name: name.trim(),
            _id: { $ne: id }
        });
        if (existingName) {
            throw new ApiError(400, "ProductGroup with this name already exists");
        }

        // **FIX: Convert empty strings to null for ObjectId fields**
        if (pricingGroup === '' || pricingGroup === 'null') {
            pricingGroup = null;
        }

        // Validate pricing group if provided (only if not null)
        let pricingGroupId = productGroup.pricingGroup;
        if (pricingGroup) {
            const pricingGroupExists = await PricingGroups.findById(pricingGroup);
            if (!pricingGroupExists) {
                throw new ApiError(400, "Pricing Group not found");
            }
            pricingGroupId = pricingGroupExists._id;
        } else if (pricingGroup === null) {
            pricingGroupId = null;
        }

        // ✅ UPDATED: Validate commerce categories arrays
        const validateCategoryArray = async (categoryIds, Model, fieldName) => {
            // If categoryIds is undefined, return undefined (don't update)
            if (categoryIds === undefined) {
                return undefined;
            }

            // If it's an empty array, return empty array (remove all)
            if (Array.isArray(categoryIds) && categoryIds.length === 0) {
                return [];
            }

            // Handle both string (single value) and array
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

        // ✅ FIXED: Validate commerce categories if they exist in updateData
        // This ensures empty arrays are properly set
        let validatedCommerceCategoriesOne, validatedCommerceCategoriesTwo,
            validatedCommerceCategoriesThree, validatedCommerceCategoriesFour;

        if ('commerceCategoriesOne' in updateData) {
            validatedCommerceCategoriesOne = await validateCategoryArray(
                updateData.commerceCategoriesOne,
                Brand,
                "Brand"
            );
        }

        if ('commerceCategoriesTwo' in updateData) {
            validatedCommerceCategoriesTwo = await validateCategoryArray(
                updateData.commerceCategoriesTwo,
                Category,
                "Category"
            );
        }

        if ('commerceCategoriesThree' in updateData) {
            validatedCommerceCategoriesThree = await validateCategoryArray(
                updateData.commerceCategoriesThree,
                SubCategory,
                "Sub Category"
            );
        }

        if ('commerceCategoriesFour' in updateData) {
            validatedCommerceCategoriesFour = await validateCategoryArray(
                updateData.commerceCategoriesFour,
                SubCategoryTwo,
                "Sub Category Two"
            );
        }

        // Parse and validate products array
        let productsArray;
        try {
            productsArray = Array.isArray(products) ? products : JSON.parse(products);

            // Validate each product object and check stock levels for changes
            for (let productObj of productsArray) {
                if (!productObj.product || !productObj.packType ||
                    productObj.packQuantity === undefined || productObj.unitsQuantity === undefined) {
                    throw new ApiError(400, "Each product must have product, packType, packQuantity, and unitsQuantity");
                }

                // Check if product exists
                const productExists = await Product.findById(productObj.product);
                if (!productExists) {
                    throw new ApiError(400, `Product with ID ${productObj.product} not found`);
                }

                // Find the corresponding old product data to compare quantities
                const oldProductData = productGroup.products.find(p =>
                    p.product._id.toString() === productObj.product
                );

                if (oldProductData) {
                    // Calculate old and new total quantities
                    const oldTotalQuantity = oldProductData.packQuantity * oldProductData.unitsQuantity;
                    const newTotalQuantity = productObj.packQuantity * productObj.unitsQuantity;

                    // If quantities changed, check if sufficient stock is available
                    if (newTotalQuantity > oldTotalQuantity) {
                        const additionalQuantityNeeded = newTotalQuantity - oldTotalQuantity;
                        if (productExists.stockLevel < additionalQuantityNeeded) {
                            throw new ApiError(400, `Insufficient stock for product ${productExists.sku}. Available: ${productExists.stockLevel}, Additional needed: ${additionalQuantityNeeded}`);
                        }
                    }
                } else {
                    // This is a newly added product, check stock
                    const totalQuantityToDeduct = productObj.packQuantity * productObj.unitsQuantity;
                    if (productExists.stockLevel < totalQuantityToDeduct) {
                        throw new ApiError(400, `Insufficient stock for product ${productExists.sku}. Available: ${productExists.stockLevel}, Required: ${totalQuantityToDeduct}`);
                    }
                }
            }
        } catch (parseError) {
            throw new ApiError(400, "Invalid products format. Expected array of objects with product, packType, packQuantity, unitsQuantity");
        }

        // **HELPER FUNCTION: Get next available image number**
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

            const maxNumber = Math.max(...numbers);
            return maxNumber + 1;
        };

        // **STEP 1: Handle image deletions from S3 and CloudFront FIRST**
        let currentImages = [...(productGroup.images || [])];
        let currentThumbnail = productGroup.thumbnail;

        console.log("Current images in DB:", currentImages);
        console.log("Current thumbnail:", currentThumbnail);

        // Handle images to delete
        if (imagesToDelete) {
            const imagesToDeleteArray = Array.isArray(imagesToDelete) ? imagesToDelete : [imagesToDelete];

            console.log("Processing images to delete:", imagesToDeleteArray);

            for (const imageUrlOrFilename of imagesToDeleteArray) {
                try {
                    let filename = imageUrlOrFilename;

                    if (imageUrlOrFilename.includes('http') || imageUrlOrFilename.includes('cloudfront')) {
                        const urlParts = imageUrlOrFilename.split('/');
                        filename = urlParts[urlParts.length - 1];
                        console.log(`Extracted filename from URL: ${filename}`);
                    }

                    const imageKey = `product-images/${filename}`;

                    const deleteCommand = new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: imageKey,
                    });

                    await s3.send(deleteCommand);
                    console.log(`Deleted image from S3: ${imageKey}`);

                    try {
                        await invalidateImageFromCloudFront(imageKey);
                        console.log(`Invalidated image from CloudFront: ${imageKey}`);
                    } catch (cfError) {
                        console.error(`CloudFront invalidation error for ${imageKey}:`, cfError);
                    }

                    currentImages = currentImages.filter(img => {
                        const imgFilename = img.includes('http') || img.includes('cloudfront')
                            ? img.split('/').pop()
                            : img;
                        return imgFilename !== filename;
                    });

                    if (currentThumbnail &&
                        (currentThumbnail.includes(filename) ||
                            (currentThumbnail.includes('http') ?
                                currentThumbnail.split('/').pop() === filename :
                                currentThumbnail === filename))) {
                        currentThumbnail = null;
                    }

                    console.log(`Removed ${filename} from images array`);
                } catch (error) {
                    console.error(`Error deleting image ${imageUrlOrFilename}:`, error);
                }
            }

            console.log("Images after deletions:", currentImages);
            console.log("Thumbnail after deletions:", currentThumbnail);
        }

        // **STEP 2: Handle thumbnail update**
        let newThumbnail = currentThumbnail;

        if (req.files && req.files.productGroupThumbnail && req.files.productGroupThumbnail.length > 0) {
            const thumbnailFile = req.files.productGroupThumbnail[0];
            const thumbnailExt = getExtensionFromMime(thumbnailFile.mimetype);

            if (currentThumbnail) {
                const oldFilename = currentThumbnail.includes('http') || currentThumbnail.includes('cloudfront')
                    ? currentThumbnail.split('/').pop()
                    : currentThumbnail;
                const oldKey = `product-images/${oldFilename}`;

                try {
                    await s3.send(new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: oldKey,
                    }));
                    console.log(`Deleted old thumbnail from S3: ${oldKey}`);

                    try {
                        await invalidateImageFromCloudFront(oldKey);
                        console.log(`Invalidated old thumbnail from CloudFront: ${oldKey}`);
                    } catch (cfError) {
                        console.error(`CloudFront invalidation error for old thumbnail:`, cfError);
                    }
                } catch (err) {
                    console.error('Error deleting old thumbnail:', err);
                }
            }

            const thumbnailKey = `product-images/${sku.trim()}_1.${thumbnailExt}`;
            const thumbnailCommand = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: thumbnailKey,
                Body: thumbnailFile.buffer,
                ContentType: thumbnailFile.mimetype,
            });

            await s3.send(thumbnailCommand);
            console.log(`Uploaded new thumbnail to S3: ${thumbnailKey}`);

            try {
                await invalidateImageFromCloudFront(thumbnailKey);
                console.log(`Invalidated new thumbnail in CloudFront: ${thumbnailKey}`);
            } catch (cfError) {
                console.error(`CloudFront invalidation error for new thumbnail:`, cfError);
            }

            thumbnailFile.buffer = null;
            newThumbnail = `${sku.trim()}_1.${thumbnailExt}`;

            if (currentImages.length === 0) {
                currentImages = [newThumbnail];
            } else if (currentImages[0] !== newThumbnail) {
                const oldThumbnailIndex = currentImages.findIndex(img =>
                    img === currentThumbnail ||
                    (img.includes('http') ? img.split('/').pop() === currentThumbnail : false)
                );

                if (oldThumbnailIndex !== -1) {
                    currentImages[oldThumbnailIndex] = newThumbnail;
                } else {
                    currentImages.unshift(newThumbnail);
                }
            }
        }

        // **STEP 3: Handle replacement images for existing images**
        const replacementKeys = Object.keys(req.files || {})
            .filter(key => key.startsWith('replaceImage_'))
            .sort((a, b) => {
                const indexA = parseInt(a.split('_')[1]);
                const indexB = parseInt(b.split('_')[1]);
                return indexA - indexB;
            });

        console.log("Processing replacement keys:", replacementKeys);

        for (const key of replacementKeys) {
            const imageIndex = parseInt(key.split('_')[1]);
            const file = req.files[key][0];

            console.log(`Processing replacement at index ${imageIndex}`);

            if (file && imageIndex >= 0 && imageIndex < currentImages.length) {
                const ext = getExtensionFromMime(file.mimetype);

                const oldImage = currentImages[imageIndex];
                let oldFilename = oldImage;

                if (oldImage.includes('http') || oldImage.includes('cloudfront')) {
                    oldFilename = oldImage.split('/').pop();
                }

                const oldKey = `product-images/${oldFilename}`;

                try {
                    await s3.send(new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: oldKey,
                    }));
                    console.log(`Deleted old image for replacement: ${oldKey}`);

                    try {
                        await invalidateImageFromCloudFront(oldKey);
                        console.log(`Invalidated old image from CloudFront: ${oldKey}`);
                    } catch (cfError) {
                        console.error(`CloudFront invalidation error for old image:`, cfError);
                    }
                } catch (err) {
                    console.error('Error deleting old image:', err);
                }

                const match = oldFilename.match(/_(\d+)\./);
                const imageNumber = match ? match[1] : (imageIndex + 1);

                const newKey = `product-images/${sku.trim()}_${imageNumber}.${ext}`;
                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: newKey,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                console.log(`Uploaded replacement image: ${newKey}`);

                try {
                    await invalidateImageFromCloudFront(newKey);
                    console.log(`Invalidated new image in CloudFront: ${newKey}`);
                } catch (cfError) {
                    console.error(`CloudFront invalidation error for new image:`, cfError);
                }

                file.buffer = null;
                currentImages[imageIndex] = `${sku.trim()}_${imageNumber}.${ext}`;
            }
        }

        // **STEP 4: Handle additional new images with sequential numbering**
        if (req.files && req.files.images && req.files.images.length > 0) {
            const imageFiles = req.files.images;
            let nextNumber = getNextImageNumber(currentImages);

            console.log(`Adding ${imageFiles.length} new images starting from number ${nextNumber}`);

            for (let i = 0; i < imageFiles.length; i++) {
                const file = imageFiles[i];
                const ext = getExtensionFromMime(file.mimetype);

                const imageNumber = nextNumber + i;
                const key = `product-images/${sku.trim()}_${imageNumber}.${ext}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                console.log(`Uploaded new image: ${key}`);

                try {
                    await invalidateImageFromCloudFront(key);
                    console.log(`Invalidated new image in CloudFront: ${key}`);
                } catch (cfError) {
                    console.error(`CloudFront invalidation error for new image:`, cfError);
                }

                file.buffer = null;
                currentImages.push(`${sku.trim()}_${imageNumber}.${ext}`);
            }
        }

        // **STEP 5: Ensure thumbnail is the first image in the array**
        if (newThumbnail && currentImages.length > 0) {
            currentImages = currentImages.filter(img => {
                const imgFilename = img.includes('http') || img.includes('cloudfront')
                    ? img.split('/').pop()
                    : img;
                return imgFilename !== newThumbnail;
            });

            currentImages.unshift(newThumbnail);
        }

        console.log("Final images array:", currentImages);
        console.log("Final thumbnail:", newThumbnail);

        // Parse taxable field properly
        let isTaxable = productGroup.taxable;
        if (taxable !== undefined && taxable !== null) {
            if (typeof taxable === 'string') {
                isTaxable = taxable.toLowerCase() === 'true';
            } else if (typeof taxable === 'boolean') {
                isTaxable = taxable;
            } else {
                isTaxable = Boolean(taxable);
            }
        }

        // STOCK LEVEL ADJUSTMENT LOGIC (keep your existing stock logic)
        // ... [Your existing stock adjustment code] ...

        // ✅ FIXED: Update all fields with proper commerce category handling
        productGroup.sku = sku.trim();
        productGroup.name = name.trim();
        productGroup.slug = slug.trim();
        productGroup.products = productsArray;
        productGroup.price = parseFloat(price);
        productGroup.eachPrice = parseFloat(eachPrice);
        productGroup.comparePrice = comparePrice ? parseFloat(comparePrice) : null;
        productGroup.thumbnail = newThumbnail;
        productGroup.images = currentImages;


        // Set commerce categories - use validated arrays if they exist, otherwise keep existing
        if (validatedCommerceCategoriesOne !== undefined) {
            productGroup.commerceCategoriesOne = validatedCommerceCategoriesOne;
        }
        if (validatedCommerceCategoriesTwo !== undefined) {
            productGroup.commerceCategoriesTwo = validatedCommerceCategoriesTwo;
        }
        if (validatedCommerceCategoriesThree !== undefined) {
            productGroup.commerceCategoriesThree = validatedCommerceCategoriesThree;
        }
        if (validatedCommerceCategoriesFour !== undefined) {
            productGroup.commerceCategoriesFour = validatedCommerceCategoriesFour;
        }

        productGroup.pricingGroup = pricingGroupId;
        productGroup.storeDescription = storeDescription?.trim() || '';
        productGroup.pageTitle = pageTitle?.trim() || '';
        productGroup.eachBarcodes = eachBarcodes?.trim() || '';
        productGroup.packBarcodes = packBarcodes?.trim() || '';
        productGroup.taxable = isTaxable;
        productGroup.sequence = sequence || null;
        if (updateData.inactive !== undefined) {
            productGroup.inactive = updateData.inactive;
            console.log("Setting productGroup.inactive to:", productGroup.inactive);
        }


        // Handle tax update
        if (isTaxable) {
            const taxExists = await Tax.findOne({});
            if (taxExists) {
                productGroup.taxPercentages = taxExists.percentage;
            }
        } else {
            productGroup.taxPercentages = 0;
        }

        await productGroup.save();

        await productGroup.populate([
            { path: 'pricingGroup' },
            { path: 'commerceCategoriesOne' },
            { path: 'commerceCategoriesTwo' },
            { path: 'commerceCategoriesThree' },
            { path: 'commerceCategoriesFour' },
            { path: 'products.product' }
        ]);

        return res.status(200).json(
            new ApiResponse(200, productGroup, "ProductGroup updated successfully")
        );

    } catch (error) {
        console.error("Error updating product group:", error);
        next(error);
    }
};

// Helper function to add S3 URLs to product group with sku_1 as thumbnail and others as side images
const addS3UrlsToProduct = (product) => {
    const baseS3Url = `https://${process.env.CLAUDE_FRONT_URL}`;
    const productObj = product.toObject ? product.toObject() : { ...product };

    if (productObj.images && Array.isArray(productObj.images)) {
        const sku1Images = productObj.images.filter(img => img.includes("_1"));

        if (sku1Images.length > 0) {
            productObj.thumbnailUrl = `${baseS3Url}/product-images/${sku1Images[0]}`;
            productObj.images = `${baseS3Url}/product-images/${sku1Images[0]}`;
        } else if (productObj.images.length > 0) {
            const firstImage = productObj.images[0];
            productObj.thumbnailUrl = firstImage.startsWith('http')
                ? firstImage
                : `${baseS3Url}/product-images/${firstImage}`;
            productObj.images = productObj.thumbnailUrl;
        } else {
            productObj.thumbnailUrl = null;
            productObj.images = null;
        }
    }

    return productObj;
};

// Modified addS3UrlsToProductGroup
const addS3UrlsToProductGroup = (productGroup) => {
    try {
        const productGroupObj = productGroup.toObject ? productGroup.toObject() : { ...productGroup };
        const baseS3Url = `https://${process.env.CLAUDE_FRONT_URL}`;

        // Handle product group images (existing code)
        if (productGroupObj.thumbnail) {
            if (productGroupObj.thumbnail.startsWith('http')) {
                productGroupObj.thumbnailUrl = productGroupObj.thumbnail;
            } else {
                productGroupObj.thumbnailUrl = `${baseS3Url}/product-images/${productGroupObj.thumbnail}`;
            }
        } else {
            productGroupObj.thumbnailUrl = null;
        }

        productGroupObj.imageUrls = [];
        if (productGroupObj.images && Array.isArray(productGroupObj.images) && productGroupObj.images.length > 0) {
            productGroupObj.images.forEach(image => {
                if (image && image.trim() !== '') {
                    if (image.startsWith('http')) {
                        productGroupObj.imageUrls.push(image);
                    } else {
                        productGroupObj.imageUrls.push(`${baseS3Url}/product-images/${image}`);
                    }
                }
            });
        }

        // Handle product images
        if (productGroupObj.products && Array.isArray(productGroupObj.products)) {
            productGroupObj.products = productGroupObj.products.map(item => ({
                ...item,
                product: item.product ? addS3UrlsToProduct(item.product) : item.product
            }));
        }

        return productGroupObj;
    } catch (error) {
        console.error("Error adding S3 URLs to product group:", error);
        return productGroup.toObject ? productGroup.toObject() : { ...productGroup };
    }
};

const getProductGroupById = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id) {
            throw new ApiError(400, "ProductGroup id is required");
        }

        const productGroup = await ProductGroup.findById(id)
            .populate('pricingGroup')
            .populate('products.product')
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('commerceCategoriesFour');

        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        const productGroupWithUrls = await addS3UrlsToProductGroup(productGroup);

        return res.status(200).json(
            new ApiResponse(200, productGroupWithUrls, "ProductGroup found successfully")
        );
    } catch (error) {
        console.error("Error fetching product group by ID:", error);
        next(error);
    }
}

const getProductGroupBySlug = async (req, res, next) => {
    try {
        const { slug } = req.params;

        if (!slug) {
            throw new ApiError(400, "ProductGroup slug is required");
        }

        const productGroup = await ProductGroup.findOne({ slug })
            .populate('pricingGroup')
            .populate('products.product')
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('commerceCategoriesFour');

        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        const productGroupWithUrls = await addS3UrlsToProductGroup(productGroup);

        return res.status(200).json(
            new ApiResponse(200, productGroupWithUrls, "ProductGroup found successfully")
        );
    } catch (error) {
        console.error("Error fetching product group by slug:", error);
        next(error);
    }
}

const getAllProductGroups = async (req, res, next) => {
    try {
        const productGroups = await ProductGroup.find()
            .populate('pricingGroup')
            .populate('products.product')
            .populate({
                path: 'products.product',
                populate: {
                    path: 'typesOfPacks',
                    model: 'PacksType'
                }
            })
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('commerceCategoriesFour')
            .sort({ createdAt: -1 });

        if (!productGroups || productGroups.length === 0) {
            return res.status(200).json(
                new ApiResponse(200, [], "No product groups found")
            );
        }

        // Add S3 URLs to all product groups
        const productGroupsWithUrls = await Promise.all(
            productGroups.map(async (group) => await addS3UrlsToProductGroup(group))
        );

        return res.status(200).json(
            new ApiResponse(200, productGroupsWithUrls, "ProductGroups retrieved successfully")
        );
    } catch (error) {
        console.error("Error fetching product groups:", error);
        next(error);
    }
};

const deleteProductGroup = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id) {
            throw new ApiError(400, "ProductGroup id is required");
        }

        const productGroup = await ProductGroup.findByIdAndDelete(id);
        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        return res.json(new ApiResponse(200, productGroup, "ProductGroup deleted successfully"));
    } catch (error) {
        next(error);
    }
}

const getProductsOfProductGroup = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id) {
            throw new ApiError(400, "ProductGroup id is required");
        }

        const productGroup = await ProductGroup.findById(id).populate([
            {
                path: 'products.product',
                populate: [
                    { path: 'commerceCategoriesOne' },
                ]
            }
        ]);
        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        const productGroupWithUrls = await addS3UrlsToProductGroup(productGroup);
        return res.json(new ApiResponse(200, productGroupWithUrls, "ProductGroup found successfully"));
    } catch (error) {
        next(error);
    }
}

const removeProductFromProductGroup = async (req, res, next) => {
    try {
        const { id, productId } = req.params;

        if (!id) {
            throw new ApiError(400, "ProductGroup id is required");
        }

        if (!productId) {
            throw new ApiError(400, "Product id is required");
        }

        const productGroup = await ProductGroup.findById(id);
        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        // Remove the product from the products array
        productGroup.products = productGroup.products.filter(
            productObj => productObj.product.toString() !== productId
        );

        await productGroup.save();

        // Populate the updated product group
        await productGroup.populate('products.product');

        return res.json(new ApiResponse(200, productGroup, "Product removed from ProductGroup successfully"));
    } catch (error) {
        next(error);
    }
}



const getProductGroupsByFilters = async (req, res) => {
    try {
        const {
            categoryId,
            subCategoryId,
            subCategoryTwoId,
            brandId,
            page = 1,
            limit = 12,
            sortBy = "createdAt",
            sortOrder = "desc"
        } = req.query;

        console.log("Filter parameters for Product Groups:", {
            categoryId,
            subCategoryId,
            subCategoryTwoId,
            brandId
        });

        // Build filter object
        const filter = {
            displayInWebsite: true,
            inactive: { $ne: true }
        };

        // Add category filters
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

        console.log("Final filter for Product Groups:", JSON.stringify(filter, null, 2));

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
            case "price":
                sortOptions.price = sortOrder === "asc" ? 1 : -1;
                break;
            case "eachPrice":
                sortOptions.eachPrice = sortOrder === "asc" ? 1 : -1;
                break;
            case "name":
                sortOptions.name = sortOrder === "asc" ? 1 : -1;
                break;
            case "sequence":
                sortOptions.sequence = sortOrder === "asc" ? 1 : -1;
                break;
            case "createdAt":
            default:
                sortOptions.createdAt = sortOrder === "asc" ? 1 : -1;
                break;
        }

        // Execute query with population
        const productGroups = await ProductGroup.find(filter)
            .populate([
                { path: 'pricingGroup', select: 'name' },
                { path: 'commerceCategoriesOne', select: 'name slug' },
                { path: 'commerceCategoriesTwo', select: 'name slug' },
                { path: 'commerceCategoriesThree', select: 'name slug' },
                { path: 'commerceCategoriesFour', select: 'name slug' },
                {
                    path: 'products',
                    select: 'sku ProductName eachPrice stockLevel images type primaryUnitsType sellingUOMUnit',
                    match: { displayInWebsite: true, inactive: { $ne: true } }
                }
            ])
            .sort(sortOptions)
            .skip(skip)
            .limit(limitNum)
            .lean();

        console.log("Product Groups fetched from DB:", productGroups.length);

        // Get total count for pagination
        const totalProductGroups = await ProductGroup.countDocuments(filter);
        const totalPages = Math.ceil(totalProductGroups / limitNum);

        console.log(`Found ${productGroups.length} product groups out of ${totalProductGroups} total`);

        // Process images and generate S3 URLs for product groups - CORRECTED FOLDER
        const productGroupsWithImageUrls = productGroups.map(productGroup => {
            // Create a copy of the product group object
            const productGroupObj = { ...productGroup };

            // Process thumbnail to generate S3 URL - CORRECTED FOLDER
            if (productGroup.thumbnail) {
                productGroupObj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${productGroup.thumbnail}`;
            }

            // Process images array to generate S3 URLs - CORRECTED FOLDER
            if (productGroup.images && Array.isArray(productGroup.images) && productGroup.images.length > 0) {
                productGroupObj.images = productGroup.images.map(img =>
                    `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${img}`
                );
            } else {
                productGroupObj.images = [];
            }

            // Process product images within the product group - PRODUCTS STAY IN product-images FOLDER
            if (productGroup.products && Array.isArray(productGroup.products)) {
                productGroupObj.products = productGroup.products.map(product => {
                    const productObj = { ...product };

                    // Process product images - THESE ARE IN product-images FOLDER
                    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                        // Find the first image that ends with _1 (primary image)
                        const sku1Images = product.images.filter(img => img.includes("_1"));

                        if (sku1Images.length > 0) {
                            // Use the first _1 image as the primary image URL
                            productObj.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${sku1Images[0]}`;
                        } else {
                            // If no _1 image found, use the first available image
                            productObj.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${product.images[0]}`;
                        }

                        // Also keep the original images array if needed for other purposes
                        productObj.allImages = product.images.map(img =>
                            `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${img}`
                        );
                    } else {
                        // If no images, set to empty array or null
                        productObj.images = null;
                        productObj.allImages = [];
                    }

                    return productObj;
                });
            }

            return productGroupObj;
        });

        // Format response
        const response = {
            productGroups: productGroupsWithImageUrls.map(productGroup => ({
                sku: productGroup.sku,
                _id: productGroup._id,
                name: productGroup.name,
                slug: productGroup.slug,
                products: productGroup.products || [],
                price: productGroup.price,
                eachPrice: productGroup.eachPrice,
                comparePrice: productGroup.comparePrice,
                thumbnail: productGroup.thumbnail,
                images: productGroup.images,
                pricingGroup: productGroup.pricingGroup,
                commerceCategoriesOne: productGroup.commerceCategoriesOne,
                commerceCategoriesTwo: productGroup.commerceCategoriesTwo,
                commerceCategoriesThree: productGroup.commerceCategoriesThree,
                commerceCategoriesFour: productGroup.commerceCategoriesFour,
                storeDescription: productGroup.storeDescription,
                pageTitle: productGroup.pageTitle,
                eachBarcodes: productGroup.eachBarcodes,
                packBarcodes: productGroup.packBarcodes,
                taxable: productGroup.taxable,
                taxPercentages: productGroup.taxPercentages,
                displayInWebsite: productGroup.displayInWebsite,
                inactive: productGroup.inactive,
                sequence: productGroup.sequence,
                createdAt: productGroup.createdAt,
                updatedAt: productGroup.updatedAt
            })),
            pagination: {
                currentPage: pageNum,
                totalPages: totalPages,
                totalProductGroups: totalProductGroups,
                hasNext: pageNum < totalPages,
                hasPrev: pageNum > 1
            }
        };

        res.status(200).json(
            new ApiResponse(200, response, "Product groups fetched successfully")
        );

    } catch (error) {
        console.error("Error fetching product groups by filters:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// old get products groups by the category slugs 
const getProductGroupsByCategorySlugs = async (req, res) => {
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

        console.log("Slug parameters received groups:", {
            brandSlug,
            categorySlug,
            subCategorySlug,
            subCategoryTwoSlug
        });

        // Build filter object
        const filter = {
            // displayInWebsite: true,
            inactive: { $ne: true }
        };

        // Fetch category IDs from slugs - Handle nested slug structure
        const categoryPromises = [];

        // For brand: "brand_name"
        if (brandSlug && brandSlug !== 'null' && brandSlug !== 'undefined' && brandSlug !== '') {
            // Extract just the brand name from the slug (remove any category parts)
            const cleanBrandSlug = brandSlug.split('/')[0];
            categoryPromises.push(
                Brand.findOne({ slug: cleanBrandSlug }).select('_id name slug').lean()
            );
        } else {
            categoryPromises.push(Promise.resolve(null));
        }

        // For category: "brand_name/category_name"
        if (categorySlug && categorySlug !== 'null' && categorySlug !== 'undefined' && categorySlug !== '') {
            // Extract just the category name from the nested slug
            categoryPromises.push(
                Category.findOne({ slug: categorySlug }).select('_id name slug').lean()
            );
        } else {
            categoryPromises.push(Promise.resolve(null));
        }

        // For subcategory: "brand_name/category_name/subcategory_name"
        if (subCategorySlug && subCategorySlug !== 'null' && subCategorySlug !== 'undefined' && subCategorySlug !== '') {
            // Extract just the subcategory name from the nested slug
            categoryPromises.push(
                SubCategory.findOne({ slug: subCategorySlug }).select('_id name slug').lean()
            );
        } else {
            categoryPromises.push(Promise.resolve(null));
        }

        // For subcategory two: "brand_name/category_name/subcategory_name/subcategoryTwo_name"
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

        // Add filters based on found categories
        if (brand) {
            filter.commerceCategoriesOne = brand._id;
        }

        if (category) {
            filter.commerceCategoriesTwo = category._id;
        }

        if (subCategory) {
            filter.commerceCategoriesThree = subCategory._id;
        }

        if (subCategoryTwo) {
            filter.commerceCategoriesFour = subCategoryTwo._id;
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
        const products = await ProductGroup.find(filter)
            .populate([
                { path: 'pricingGroup', select: 'name' },
                { path: 'commerceCategoriesOne', select: 'name slug' },
                { path: 'commerceCategoriesTwo', select: 'name slug' },
                { path: 'commerceCategoriesThree', select: 'name slug' },
                { path: 'commerceCategoriesFour', select: 'name slug description descriptionColour' },
                { path: 'products.product' }
            ])
            .sort(sortOptions)
            .skip(skip)
            .limit(limitNum)
            .lean();

        // Get total count for pagination
        const totalProducts = await ProductGroup.countDocuments(filter);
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

        console.log("product groups with urlsss", productsWithImageUrls)

        // Format response
        const response = {
            products: productsWithImageUrls.map(product => ({
                _id: product._id,
                sku: product.sku,
                products: product.products,
                ProductName: product.name,
                eachPrice: product.eachPrice,
                stockLevel: product.stockLevel,
                type: product.type,
                primaryUnitsType: product.primaryUnitsType,
                sellingUOMUnit: product.sellingUOMUnit,
                typesOfPacks: product.typesOfPacks,
                pricingGroup: product.pricingGroup,
                commerceCategoriesOne: product.commerceCategoriesOne,
                commerceCategoriesTwo: product.commerceCategoriesTwo,
                commerceCategoriesThree: product.commerceCategoriesThree,
                commerceCategoriesFour: product.commerceCategoriesFour,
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


//get product grouops by category slugs new function with best seller filter
// const getProductGroupsByCategorySlugs = async (req, res) => {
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

//         console.log("Slug parameters received groups:", {
//             brandSlug,
//             categorySlug,
//             subCategorySlug,
//             subCategoryTwoSlug,
//             sortBy
//         });

//         // =========================================================
//         // BEST SELLER PRIORITY LOGIC
//         // =========================================================
//         if (sortBy === 'bestSeller') {
//             console.log("SortBy is bestSeller. Attempting to fetch from BestSeller collection...");

//             // 1. Resolve Slugs to IDs
//             const categoryPromises = [];

//             const resolveSlug = (Model, slug) => {
//                 if (slug && slug !== 'null' && slug !== 'undefined' && slug !== '') {
//                     const cleanSlug = slug.includes('/') ? slug.split('/')[0] : slug;
//                     return Model.findOne({ slug: cleanSlug }).select('_id name slug').lean();
//                 }
//                 return Promise.resolve(null);
//             };

//             categoryPromises.push(resolveSlug(Brand, brandSlug));
//             categoryPromises.push(resolveSlug(Category, categorySlug));
//             categoryPromises.push(resolveSlug(SubCategory, subCategorySlug));
//             categoryPromises.push(resolveSlug(SubCategoryTwo, subCategoryTwoSlug));

//             const [brand, category, subCategory, subCategoryTwo] = await Promise.all(categoryPromises);

//             // 2. Build BestSeller Match Query
//             const bsMatch = {
//                 productGroup: { $ne: null } // Ensure it's a product group best seller
//             };

//             if (brand) bsMatch.commerceCategoriesOne = brand._id;
//             if (category) bsMatch.commerceCategoriesTwo = category._id;
//             if (subCategory) bsMatch.commerceCategoriesThree = subCategory._id;
//             if (subCategoryTwo) bsMatch.commerceCategoriesFour = subCategoryTwo._id;

//             console.log("BestSeller Match:", bsMatch);

//             const pageNum = parseInt(page);
//             const limitNum = parseInt(limit);
//             const skip = (pageNum - 1) * limitNum;

//             // 3. Aggregation Pipeline
//             const bsPipeline = [
//                 { $match: bsMatch },
//                 {
//                     $lookup: {
//                         from: 'productgroups',
//                         localField: 'productGroup',
//                         foreignField: '_id',
//                         as: 'productGroup'
//                     }
//                 },
//                 { $unwind: '$productGroup' },
//                 {
//                     $match: {
//                         "productGroup.inactive": { $ne: true },
//                         "productGroup.displayInWebsite": true
//                     }
//                 },
//                 { $sort: { sellingQuantity: -1 } },
//                 {
//                     $group: {
//                         _id: "$productGroup._id",
//                         doc: { $first: "$$ROOT" } // Deduplicate, keeping first (highest selling)
//                     }
//                 },
//                 { $replaceRoot: { newRoot: "$doc" } },
//                 { $sort: { sellingQuantity: -1 } }, // Sort again after grouping
//                 {
//                     $facet: {
//                         metadata: [{ $count: "total" }],
//                         data: [
//                             { $skip: skip },
//                             { $limit: limitNum },
//                             // Populate inside productGroup
//                             {
//                                 $lookup: {
//                                     from: 'pricinggroups',
//                                     localField: 'productGroup.pricingGroup',
//                                     foreignField: '_id',
//                                     as: 'productGroup.pricingGroup'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'brands',
//                                     localField: 'productGroup.commerceCategoriesOne',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesOne'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'categories',
//                                     localField: 'productGroup.commerceCategoriesTwo',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesTwo'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'subcategories',
//                                     localField: 'productGroup.commerceCategoriesThree',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesThree'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'subcategorytwos',
//                                     localField: 'productGroup.commerceCategoriesFour',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesFour'
//                                 }
//                             },
//                             {
//                                 $addFields: {
//                                     "productGroup.pricingGroup": { $arrayElemAt: ["$productGroup.pricingGroup", 0] },
//                                     "productGroup.commerceCategoriesOne": { $arrayElemAt: ["$productGroup.commerceCategoriesOne", 0] },
//                                     "productGroup.commerceCategoriesTwo": { $arrayElemAt: ["$productGroup.commerceCategoriesTwo", 0] },
//                                     "productGroup.commerceCategoriesThree": { $arrayElemAt: ["$productGroup.commerceCategoriesThree", 0] },
//                                     "productGroup.commerceCategoriesFour": { $arrayElemAt: ["$productGroup.commerceCategoriesFour", 0] },
//                                 }
//                             },
//                             // Populate products within productGroup
//                             {
//                                 $unwind: { path: "$productGroup.products", preserveNullAndEmptyArrays: true }
//                             },
//                             {
//                                 $lookup: {
//                                     from: "products",
//                                     localField: "productGroup.products.product",
//                                     foreignField: "_id",
//                                     as: "productGroup.products.product"
//                                 }
//                             },
//                             {
//                                 $unwind: { path: "$productGroup.products.product", preserveNullAndEmptyArrays: true }
//                             },
//                             {
//                                 $group: {
//                                     _id: "$productGroup._id",
//                                     root: { $first: "$$ROOT" },
//                                     products: { $push: "$productGroup.products" }
//                                 }
//                             },
//                             {
//                                 $addFields: {
//                                     "root.productGroup.products": "$products"
//                                 }
//                             },
//                             {
//                                 $replaceRoot: { newRoot: "$root" }
//                             },
//                             // Restore sort order
//                             { $sort: { sellingQuantity: -1 } }
//                         ]
//                     }
//                 }
//             ];

//             const bsResults = await BestSeller.aggregate(bsPipeline);
//             const metadata = bsResults[0].metadata[0];
//             const bestSellers = bsResults[0].data;
//             const totalDocs = metadata ? metadata.total : 0;

//             if (totalDocs > 0) {
//                 console.log(`Found ${totalDocs} Best Seller Product Groups.`);
//                 // Process images and format
//                 const productsWithImageUrls = bestSellers.map(bs => {
//                     const product = bs.productGroup;
//                     const productObj = { ...product };

//                     if (product.images && Array.isArray(product.images) && product.images.length > 0) {
//                         const sku1Images = product.images.filter(img => img.includes("_1"));
//                         if (sku1Images.length > 0) {
//                             productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${sku1Images[0]}`;
//                         } else {
//                             productObj.images = `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${product.images[0]}`;
//                         }
//                         productObj.allImages = product.images.map(img =>
//                             `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${img}`
//                         );
//                     } else {
//                         productObj.images = [];
//                         productObj.allImages = [];
//                     }

//                     // Handle inner product images
//                     if (productObj.products && Array.isArray(productObj.products)) {
//                         productObj.products = productObj.products.map(p => {
//                             if (p.product && p.product.images && Array.isArray(p.product.images) && p.product.images.length > 0) {
//                                 // Just a rough map for full url
//                                 p.product.images = p.product.images.map(img => `https://d2x8w9o0be0lcl.cloudfront.net/product-images/${img}`)
//                             }
//                             return p;
//                         })
//                     }

//                     return productObj;
//                 });

//                 return res.status(200).json(
//                     new ApiResponse(200, {
//                         products: productsWithImageUrls.map(product => ({
//                             _id: product._id,
//                             sku: product.sku,
//                             products: product.products,
//                             ProductName: product.name,
//                             eachPrice: product.eachPrice,
//                             stockLevel: product.stockLevel, // ProductGroup doesn't usually have stockLevel, but structure requires it
//                             type: product.type,
//                             primaryUnitsType: product.primaryUnitsType,
//                             sellingUOMUnit: product.sellingUOMUnit,
//                             typesOfPacks: product.typesOfPacks,
//                             pricingGroup: product.pricingGroup,
//                             commerceCategoriesOne: product.commerceCategoriesOne,
//                             commerceCategoriesTwo: product.commerceCategoriesTwo,
//                             commerceCategoriesThree: product.commerceCategoriesThree,
//                             commerceCategoriesFour: product.commerceCategoriesFour,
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
//                             totalPages: Math.ceil(totalDocs / limitNum),
//                             totalProducts: totalDocs,
//                             hasNext: pageNum < Math.ceil(totalDocs / limitNum),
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
//                     }, "Best Seller Product Groups fetched successfully")
//                 );
//             } else {
//                 console.log("No Best Seller Product Groups found. Falling back to Standard Search...");
//             }
//         }

//         // =========================================================
//         // STANDARD LOGIC (FALLBACK)
//         // =========================================================

//         // Build filter object
//         const filter = {
//             // displayInWebsite: true,
//             inactive: { $ne: true }
//         };

//         // Fetch category IDs from slugs - Handle nested slug structure
//         const categoryPromises = [];

//         // For brand: "brand_name"
//         if (brandSlug && brandSlug !== 'null' && brandSlug !== 'undefined' && brandSlug !== '') {
//             // Extract just the brand name from the slug (remove any category parts)
//             const cleanBrandSlug = brandSlug.split('/')[0];
//             categoryPromises.push(
//                 Brand.findOne({ slug: cleanBrandSlug }).select('_id name slug').lean()
//             );
//         } else {
//             categoryPromises.push(Promise.resolve(null));
//         }

//         // For category: "brand_name/category_name"
//         if (categorySlug && categorySlug !== 'null' && categorySlug !== 'undefined' && categorySlug !== '') {
//             // Extract just the category name from the nested slug
//             categoryPromises.push(
//                 Category.findOne({ slug: categorySlug }).select('_id name slug').lean()
//             );
//         } else {
//             categoryPromises.push(Promise.resolve(null));
//         }

//         // For subcategory: "brand_name/category_name/subcategory_name"
//         if (subCategorySlug && subCategorySlug !== 'null' && subCategorySlug !== 'undefined' && subCategorySlug !== '') {
//             // Extract just the subcategory name from the nested slug
//             categoryPromises.push(
//                 SubCategory.findOne({ slug: subCategorySlug }).select('_id name slug').lean()
//             );
//         } else {
//             categoryPromises.push(Promise.resolve(null));
//         }

//         // For subcategory two: "brand_name/category_name/subcategory_name/subcategoryTwo_name"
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

//         // Add filters based on found categories
//         if (brand) {
//             filter.commerceCategoriesOne = brand._id;
//         }

//         if (category) {
//             filter.commerceCategoriesTwo = category._id;
//         }

//         if (subCategory) {
//             filter.commerceCategoriesThree = subCategory._id;
//         }

//         if (subCategoryTwo) {
//             filter.commerceCategoriesFour = subCategoryTwo._id;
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
//         const products = await ProductGroup.find(filter)
//             .populate([
//                 { path: 'pricingGroup', select: 'name' },
//                 { path: 'commerceCategoriesOne', select: 'name slug' },
//                 { path: 'commerceCategoriesTwo', select: 'name slug' },
//                 { path: 'commerceCategoriesThree', select: 'name slug' },
//                 { path: 'commerceCategoriesFour', select: 'name slug description descriptionColour' },
//                 { path: 'products.product' }
//             ])
//             .sort(sortOptions)
//             .skip(skip)
//             .limit(limitNum)
//             .lean();

//         // Get total count for pagination
//         const totalProducts = await ProductGroup.countDocuments(filter);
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

//         console.log("product groups with urlsss", productsWithImageUrls)

//         // Format response
//         const response = {
//             products: productsWithImageUrls.map(product => ({
//                 _id: product._id,
//                 sku: product.sku,
//                 products: product.products,
//                 ProductName: product.name,
//                 eachPrice: product.eachPrice,
//                 stockLevel: product.stockLevel,
//                 type: product.type,
//                 primaryUnitsType: product.primaryUnitsType,
//                 sellingUOMUnit: product.sellingUOMUnit,
//                 typesOfPacks: product.typesOfPacks,
//                 pricingGroup: product.pricingGroup,
//                 commerceCategoriesOne: product.commerceCategoriesOne,
//                 commerceCategoriesTwo: product.commerceCategoriesTwo,
//                 commerceCategoriesThree: product.commerceCategoriesThree,
//                 commerceCategoriesFour: product.commerceCategoriesFour,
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

// old search product groups 
const searchProductGroups = async (req, res) => {
    try {
        const {
            q: searchQuery,
            brand,
            category,
            minPrice,
            maxPrice,
            page = 1,
            limit = 10
        } = req.query;

        const searchTerm = searchQuery?.trim();
        const pageNumber = parseInt(page);
        const limitNumber = parseInt(limit);
        const skip = (pageNumber - 1) * limitNumber;

        // Build match conditions
        const matchConditions = [];

        // Add search condition if search query exists
        if (searchTerm) {
            matchConditions.push({
                $or: [
                    {
                        name: {
                            $regex: searchTerm,
                            $options: 'i'
                        }
                    },
                    {
                        slug: {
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
            });
        }

        // Add brand filter
        if (brand && mongoose.Types.ObjectId.isValid(brand)) {
            matchConditions.push({
                commerceCategoriesOne: new mongoose.Types.ObjectId(brand)
            });
        }

        // Add category filter
        if (category && mongoose.Types.ObjectId.isValid(category)) {
            matchConditions.push({
                commerceCategoriesTwo: new mongoose.Types.ObjectId(category)
            });
        }

        // Add price range filter
        const priceConditions = [];
        if (minPrice) {
            priceConditions.push({ eachPrice: { $gte: parseFloat(minPrice) } });
        }
        if (maxPrice) {
            priceConditions.push({ eachPrice: { $lte: parseFloat(maxPrice) } });
        }
        if (priceConditions.length > 0) {
            matchConditions.push({
                $and: priceConditions
            });
        }

        // Add display in website filter
        matchConditions.push({
            displayInWebsite: true
        });

        const aggregationPipeline = [
            {
                $match: matchConditions.length > 0 ? { $and: matchConditions } : {}
            },
            {
                $lookup: {
                    from: 'brands',
                    localField: 'commerceCategoriesOne',
                    foreignField: '_id',
                    as: 'commerceCategoriesOne'
                }
            },
            {
                $lookup: {
                    from: 'categories',
                    localField: 'commerceCategoriesTwo',
                    foreignField: '_id',
                    as: 'commerceCategoriesTwo'
                }
            },
            {
                $lookup: {
                    from: 'subcategories',
                    localField: 'commerceCategoriesThree',
                    foreignField: '_id',
                    as: 'commerceCategoriesThree'
                }
            },
            {
                $lookup: {
                    from: 'subcategorytwos',
                    localField: 'commerceCategoriesFour',
                    foreignField: '_id',
                    as: 'commerceCategoriesFour'
                }
            },
            {
                $lookup: {
                    from: 'products',
                    localField: 'products.product',
                    foreignField: '_id',
                    as: 'products'
                }
            },
            {
                $addFields: {
                    commerceCategoriesOne: { $arrayElemAt: ['$commerceCategoriesOne', 0] },
                    commerceCategoriesTwo: { $arrayElemAt: ['$commerceCategoriesTwo', 0] },
                    commerceCategoriesThree: { $arrayElemAt: ['$commerceCategoriesThree', 0] },
                    commerceCategoriesFour: { $arrayElemAt: ['$commerceCategoriesFour', 0] },
                    productsCount: { $size: '$products' }
                }
            },
            {
                $project: {
                    sku: 1,
                    _id: 1,
                    name: 1,
                    slug: 1,
                    price: 1,
                    eachPrice: 1,
                    comparePrice: 1,
                    pricingGroup: 1,
                    thumbnail: 1,
                    images: 1,
                    productsCount: 1,
                    products: {
                        $map: {
                            input: '$products',
                            as: 'product',
                            in: {
                                _id: '$$product._id',
                                sku: '$$product.sku',
                                ProductName: '$$product.ProductName',
                                eachPrice: '$$product.eachPrice',
                                stockLevel: '$$product.stockLevel',
                                images: '$$product.images'
                            }
                        }
                    },
                    commerceCategoriesOne: {
                        _id: '$commerceCategoriesOne._id',
                        name: '$commerceCategoriesOne.name',
                        slug: '$commerceCategoriesOne.slug'
                    },
                    commerceCategoriesTwo: {
                        _id: '$commerceCategoriesTwo._id',
                        name: '$commerceCategoriesTwo.name',
                        slug: '$commerceCategoriesTwo.slug'
                    },
                    commerceCategoriesThree: {
                        _id: '$commerceCategoriesThree._id',
                        name: '$commerceCategoriesThree.name',
                        slug: '$commerceCategoriesThree.slug'
                    },
                    commerceCategoriesFour: {
                        _id: '$commerceCategoriesFour._id',
                        name: '$commerceCategoriesFour.name',
                        slug: '$commerceCategoriesFour.slug'
                    },
                    createdAt: 1,
                    updatedAt: 1
                }
            },
            {
                $sort: {
                    name: 1
                }
            }
        ];

        // If you have aggregatePaginate for ProductGroup
        const result = await ProductGroup.aggregatePaginate(
            ProductGroup.aggregate(aggregationPipeline),
            {
                page: pageNumber,
                limit: limitNumber
            }
        );

        // Process thumbnail images with S3 URLs - FIXED: Use correct folder name
        const productGroupsWithImageUrls = await Promise.all(
            result.docs.map(async (productGroup) => {
                const obj = { ...productGroup };

                // Process product group thumbnail - FIXED: Use correct folder name
                if (obj.thumbnail && typeof obj.thumbnail === 'string') {
                    // Check if it's already a full URL
                    if (obj.thumbnail.startsWith('http')) {
                        // Already a full URL, keep as is
                    } else {
                        // Construct full URL with correct folder
                        obj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${obj.thumbnail}`;
                    }
                }

                // Process additional images
                if (obj.images && Array.isArray(obj.images)) {
                    obj.images = obj.images.map(image => {
                        if (image && typeof image === 'string') {
                            if (image.startsWith('http')) {
                                return image;
                            } else {
                                return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${image}`;
                            }
                        }
                        return image;
                    });
                }

                // Process product images within the group
                if (obj.products && Array.isArray(obj.products)) {
                    obj.products = await Promise.all(
                        obj.products.map(async (product) => {
                            const productObj = { ...product };

                            // Process product images
                            if (productObj.images && Array.isArray(productObj.images) && productObj.images.length > 0) {
                                productObj.images = productObj.images.map(img => {
                                    if (img && typeof img === 'string') {
                                        if (img.startsWith('http')) {
                                            return img;
                                        } else {
                                            return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${img}`;
                                        }
                                    }
                                    return img;
                                });
                            } else {
                                productObj.images = [];
                            }

                            return productObj;
                        })
                    );
                }

                return obj;
            })
        );

        const response = {
            statusCode: 200,
            message: "Product groups retrieved successfully",
            data: productGroupsWithImageUrls,
            pagination: {
                currentPage: result.page,
                totalPages: result.totalPages,
                totalProductGroups: result.totalDocs,
                hasNextPage: result.hasNextPage,
                hasPrevPage: result.hasPrevPage,
                nextPage: result.nextPage,
                prevPage: result.prevPage
            },
            searchInfo: {
                searchQuery: searchTerm || '',
                filters: {
                    brand: brand || '',
                    category: category || '',
                    minPrice: minPrice || '',
                    maxPrice: maxPrice || ''
                },
                resultsCount: productGroupsWithImageUrls.length
            }
        };

        return res.status(200).json(response);

    } catch (error) {
        console.error("Error in advanced product group search:", error);
        return res.status(500).json({
            statusCode: 500,
            message: "Internal server error while searching product groups",
            error: error.message
        });
    }
};

//serch product group with best seller filter
// const searchProductGroups = async (req, res) => {
//     try {
//         const {
//             q: searchQuery,
//             brand,
//             category,
//             minPrice,
//             maxPrice,
//             page = 1,
//             limit = 10,
//             sortBy
//         } = req.query;

//         console.log("Search parameters received:", {
//             searchQuery,
//             brand,
//             category,
//             minPrice,
//             maxPrice,
//             sortBy
//         });

//         const pageNumber = parseInt(page);
//         const limitNumber = parseInt(limit);
//         const skip = (pageNumber - 1) * limitNumber;

//         // =========================================================
//         // BEST SELLER PRIORITY LOGIC
//         // =========================================================
//         if (sortBy === 'bestSeller') {
//             console.log("SortBy is bestSeller. Attempting to fetch from BestSeller collection...");

//             // 1. Initial Match Stage: BestSeller Collection
//             const bsMatch = {
//                 productGroup: { $ne: null }
//             };

//             // Can use brand/category filters on BestSeller if they exist, 
//             // but normally we filter on the joined ProductGroup to be safe and use existing filters
//             // However, BestSeller schema has commerceCategoriesOne/Two, so we can use them for speed!
//             if (brand && mongoose.Types.ObjectId.isValid(brand)) {
//                 bsMatch.commerceCategoriesOne = new mongoose.Types.ObjectId(brand);
//             }
//             if (category && mongoose.Types.ObjectId.isValid(category)) {
//                 bsMatch.commerceCategoriesTwo = new mongoose.Types.ObjectId(category);
//             }

//             // 2. Build ProductGroup Match Stage (Search & Filters)
//             const pgMatch = {
//                 "productGroup.inactive": { $ne: true },
//                 "productGroup.displayInWebsite": true
//             };

//             // Search Term Logic
//             if (searchQuery && searchQuery.trim()) {
//                 const term = searchQuery.toString().trim();
//                 pgMatch.$or = [
//                     { "productGroup.name": { $regex: term, $options: 'i' } },
//                     { "productGroup.slug": { $regex: term, $options: 'i' } },
//                     { "productGroup.sku": { $regex: term, $options: 'i' } }
//                 ];
//             }

//             // Price Filter
//             if (minPrice || maxPrice) {
//                 pgMatch["productGroup.eachPrice"] = {};
//                 if (minPrice) pgMatch["productGroup.eachPrice"].$gte = parseFloat(minPrice);
//                 if (maxPrice) pgMatch["productGroup.eachPrice"].$lte = parseFloat(maxPrice);
//             }

//             const bsPipeline = [
//                 { $match: bsMatch },
//                 {
//                     $lookup: {
//                         from: 'productgroups',
//                         localField: 'productGroup',
//                         foreignField: '_id',
//                         as: 'productGroup'
//                     }
//                 },
//                 { $unwind: '$productGroup' },
//                 { $match: pgMatch },
//                 { $sort: { sellingQuantity: -1 } },
//                 {
//                     $group: {
//                         _id: "$productGroup._id",
//                         doc: { $first: "$$ROOT" }
//                     }
//                 },
//                 { $replaceRoot: { newRoot: "$doc" } },
//                 { $sort: { sellingQuantity: -1 } },
//                 {
//                     $facet: {
//                         metadata: [{ $count: "total" }],
//                         data: [
//                             { $skip: skip },
//                             { $limit: limitNumber },
//                             // Populate inside productGroup
//                             {
//                                 $lookup: {
//                                     from: 'pricinggroups',
//                                     localField: 'productGroup.pricingGroup',
//                                     foreignField: '_id',
//                                     as: 'productGroup.pricingGroup'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'brands',
//                                     localField: 'productGroup.commerceCategoriesOne',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesOne'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'categories',
//                                     localField: 'productGroup.commerceCategoriesTwo',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesTwo'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'subcategories',
//                                     localField: 'productGroup.commerceCategoriesThree',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesThree'
//                                 }
//                             },
//                             {
//                                 $lookup: {
//                                     from: 'subcategorytwos',
//                                     localField: 'productGroup.commerceCategoriesFour',
//                                     foreignField: '_id',
//                                     as: 'productGroup.commerceCategoriesFour'
//                                 }
//                             },
//                             {
//                                 $addFields: {
//                                     "productGroup.pricingGroup": { $arrayElemAt: ["$productGroup.pricingGroup", 0] },
//                                     "productGroup.commerceCategoriesOne": { $arrayElemAt: ["$productGroup.commerceCategoriesOne", 0] },
//                                     "productGroup.commerceCategoriesTwo": { $arrayElemAt: ["$productGroup.commerceCategoriesTwo", 0] },
//                                     "productGroup.commerceCategoriesThree": { $arrayElemAt: ["$productGroup.commerceCategoriesThree", 0] },
//                                     "productGroup.commerceCategoriesFour": { $arrayElemAt: ["$productGroup.commerceCategoriesFour", 0] },
//                                 }
//                             },
//                             // Populate products within productGroup
//                             {
//                                 $unwind: { path: "$productGroup.products", preserveNullAndEmptyArrays: true }
//                             },
//                             {
//                                 $lookup: {
//                                     from: "products",
//                                     localField: "productGroup.products.product",
//                                     foreignField: "_id",
//                                     as: "productGroup.products.product"
//                                 }
//                             },
//                             {
//                                 $unwind: { path: "$productGroup.products.product", preserveNullAndEmptyArrays: true }
//                             },
//                             {
//                                 $group: {
//                                     _id: "$productGroup._id",
//                                     root: { $first: "$$ROOT" },
//                                     products: { $push: "$productGroup.products" }
//                                 }
//                             },
//                             {
//                                 $addFields: {
//                                     "root.productGroup.products": "$products"
//                                 }
//                             },
//                             {
//                                 $replaceRoot: { newRoot: "$root" }
//                             },
//                             // Restore sort order
//                             { $sort: { sellingQuantity: -1 } }
//                         ]
//                     }
//                 }
//             ];

//             const bsResults = await BestSeller.aggregate(bsPipeline);
//             const metadata = bsResults[0].metadata[0];
//             const bestSellers = bsResults[0].data;
//             const totalDocs = metadata ? metadata.total : 0;

//             if (totalDocs > 0) {
//                 // Process images and format response
//                 const productGroupsWithImageUrls = bestSellers.map(bs => {
//                     const productGroup = bs.productGroup;
//                     const obj = { ...productGroup };

//                     if (obj.thumbnail && typeof obj.thumbnail === 'string') {
//                         if (!obj.thumbnail.startsWith('http')) {
//                             obj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${obj.thumbnail}`;
//                         }
//                     }

//                     if (obj.images && Array.isArray(obj.images)) {
//                         obj.images = obj.images.map(image => {
//                             if (image && typeof image === 'string' && !image.startsWith('http')) {
//                                 return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${image}`;
//                             }
//                             return image;
//                         });
//                     }

//                     if (obj.products && Array.isArray(obj.products)) {
//                         obj.products = obj.products.map(p => {
//                             const pObj = { ...p };
//                             if (pObj.product && pObj.product.images && Array.isArray(pObj.product.images)) {
//                                 pObj.product.images = pObj.product.images.map(img => {
//                                     if (img && typeof img === 'string' && !img.startsWith('http')) {
//                                         return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${img}`;
//                                     }
//                                     return img;
//                                 })
//                             }
//                             return pObj;
//                         })
//                     }
//                     return obj;
//                 });

//                 return res.status(200).json({
//                     statusCode: 200,
//                     message: "Product groups retrieved successfully",
//                     data: productGroupsWithImageUrls,
//                     pagination: {
//                         currentPage: pageNumber,
//                         totalPages: Math.ceil(totalDocs / limitNumber),
//                         totalProductGroups: totalDocs,
//                         hasNextPage: pageNumber < Math.ceil(totalDocs / limitNumber),
//                         hasPrevPage: pageNumber > 1,
//                         nextPage: pageNumber < Math.ceil(totalDocs / limitNumber) ? pageNumber + 1 : null,
//                         prevPage: pageNumber > 1 ? pageNumber - 1 : null
//                     },
//                     searchInfo: {
//                         searchQuery: searchTerm || '',
//                         filters: {
//                             brand: brand || '',
//                             category: category || '',
//                             minPrice: minPrice || '',
//                             maxPrice: maxPrice || ''
//                         },
//                         resultsCount: productGroupsWithImageUrls.length
//                     }
//                 });
//             } else {
//                 console.log("No Best Seller Product Groups matches. Falling back to Standard Search...");
//             }
//         }

//         // =========================================================
//         // STANDARD LOGIC (FALLBACK)
//         // =========================================================

//         const matchConditions = [];
//         const searchTerm = searchQuery?.toString().trim();

//         // Add search condition if search query exists
//         if (searchTerm) {
//             matchConditions.push({
//                 $or: [
//                     {
//                         name: {
//                             $regex: searchTerm,
//                             $options: 'i'
//                         }
//                     },
//                     {
//                         slug: {
//                             $regex: searchTerm,
//                             $options: 'i'
//                         }
//                     },
//                     {
//                         sku: {
//                             $regex: searchTerm,
//                             $options: 'i'
//                         }
//                     }
//                 ]
//             });
//         }

//         // Add brand filter
//         if (brand && mongoose.Types.ObjectId.isValid(brand)) {
//             matchConditions.push({
//                 commerceCategoriesOne: new mongoose.Types.ObjectId(brand)
//             });
//         }

//         // Add category filter
//         if (category && mongoose.Types.ObjectId.isValid(category)) {
//             matchConditions.push({
//                 commerceCategoriesTwo: new mongoose.Types.ObjectId(category)
//             });
//         }

//         // Add price range filter
//         const priceConditions = [];
//         if (minPrice) {
//             priceConditions.push({ eachPrice: { $gte: parseFloat(minPrice) } });
//         }
//         if (maxPrice) {
//             priceConditions.push({ eachPrice: { $lte: parseFloat(maxPrice) } });
//         }
//         if (priceConditions.length > 0) {
//             matchConditions.push({
//                 $and: priceConditions
//             });
//         }

//         // Add display in website filter
//         matchConditions.push({
//             displayInWebsite: true
//         });

//         const aggregationPipeline = [
//             {
//                 $match: matchConditions.length > 0 ? { $and: matchConditions } : {}
//             },
//             {
//                 $lookup: {
//                     from: 'brands',
//                     localField: 'commerceCategoriesOne',
//                     foreignField: '_id',
//                     as: 'commerceCategoriesOne'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'categories',
//                     localField: 'commerceCategoriesTwo',
//                     foreignField: '_id',
//                     as: 'commerceCategoriesTwo'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'subcategories',
//                     localField: 'commerceCategoriesThree',
//                     foreignField: '_id',
//                     as: 'commerceCategoriesThree'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'subcategorytwos',
//                     localField: 'commerceCategoriesFour',
//                     foreignField: '_id',
//                     as: 'commerceCategoriesFour'
//                 }
//             },
//             {
//                 $lookup: {
//                     from: 'products',
//                     localField: 'products.product',
//                     foreignField: '_id',
//                     as: 'products'
//                 }
//             },
//             {
//                 $addFields: {
//                     commerceCategoriesOne: { $arrayElemAt: ['$commerceCategoriesOne', 0] },
//                     commerceCategoriesTwo: { $arrayElemAt: ['$commerceCategoriesTwo', 0] },
//                     commerceCategoriesThree: { $arrayElemAt: ['$commerceCategoriesThree', 0] },
//                     commerceCategoriesFour: { $arrayElemAt: ['$commerceCategoriesFour', 0] },
//                     productsCount: { $size: '$products' }
//                 }
//             },
//             {
//                 $project: {
//                     sku: 1,
//                     _id: 1,
//                     name: 1,
//                     slug: 1,
//                     price: 1,
//                     eachPrice: 1,
//                     comparePrice: 1,
//                     pricingGroup: 1,
//                     thumbnail: 1,
//                     images: 1,
//                     productsCount: 1,
//                     products: {
//                         $map: {
//                             input: '$products',
//                             as: 'product',
//                             in: {
//                                 _id: '$$product._id',
//                                 sku: '$$product.sku',
//                                 ProductName: '$$product.ProductName',
//                                 eachPrice: '$$product.eachPrice',
//                                 stockLevel: '$$product.stockLevel',
//                                 images: '$$product.images'
//                             }
//                         }
//                     },
//                     commerceCategoriesOne: {
//                         _id: '$commerceCategoriesOne._id',
//                         name: '$commerceCategoriesOne.name',
//                         slug: '$commerceCategoriesOne.slug'
//                     },
//                     commerceCategoriesTwo: {
//                         _id: '$commerceCategoriesTwo._id',
//                         name: '$commerceCategoriesTwo.name',
//                         slug: '$commerceCategoriesTwo.slug'
//                     },
//                     commerceCategoriesThree: {
//                         _id: '$commerceCategoriesThree._id',
//                         name: '$commerceCategoriesThree.name',
//                         slug: '$commerceCategoriesThree.slug'
//                     },
//                     commerceCategoriesFour: {
//                         _id: '$commerceCategoriesFour._id',
//                         name: '$commerceCategoriesFour.name',
//                         slug: '$commerceCategoriesFour.slug'
//                     },
//                     createdAt: 1,
//                     updatedAt: 1
//                 }
//             },
//             {
//                 $sort: {
//                     name: 1
//                 }
//             }
//         ];

//         // If you have aggregatePaginate for ProductGroup
//         const result = await ProductGroup.aggregatePaginate(
//             ProductGroup.aggregate(aggregationPipeline),
//             {
//                 page: pageNumber,
//                 limit: limitNumber
//             }
//         );

//         // Process thumbnail images with S3 URLs - FIXED: Use correct folder name
//         const productGroupsWithImageUrls = await Promise.all(
//             result.docs.map(async (productGroup) => {
//                 const obj = { ...productGroup };

//                 // Process product group thumbnail - FIXED: Use correct folder name
//                 if (obj.thumbnail && typeof obj.thumbnail === 'string') {
//                     // Check if it's already a full URL
//                     if (obj.thumbnail.startsWith('http')) {
//                         // Already a full URL, keep as is
//                     } else {
//                         // Construct full URL with correct folder
//                         obj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${obj.thumbnail}`;
//                     }
//                 }

//                 // Process additional images
//                 if (obj.images && Array.isArray(obj.images)) {
//                     obj.images = obj.images.map(image => {
//                         if (image && typeof image === 'string') {
//                             if (image.startsWith('http')) {
//                                 return image;
//                             } else {
//                                 return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${image}`;
//                             }
//                         }
//                         return image;
//                     });
//                 }

//                 // Process product images within the group
//                 if (obj.products && Array.isArray(obj.products)) {
//                     obj.products = await Promise.all(
//                         obj.products.map(async (product) => {
//                             const productObj = { ...product };

//                             // Process product images
//                             if (productObj.images && Array.isArray(productObj.images) && productObj.images.length > 0) {
//                                 productObj.images = productObj.images.map(img => {
//                                     if (img && typeof img === 'string') {
//                                         if (img.startsWith('http')) {
//                                             return img;
//                                         } else {
//                                             return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${img}`;
//                                         }
//                                     }
//                                     return img;
//                                 });
//                             } else {
//                                 productObj.images = [];
//                             }

//                             return productObj;
//                         })
//                     );
//                 }

//                 return obj;
//             })
//         );

//         const response = {
//             statusCode: 200,
//             message: "Product groups retrieved successfully",
//             data: productGroupsWithImageUrls,
//             pagination: {
//                 currentPage: result.page,
//                 totalPages: result.totalPages,
//                 totalProductGroups: result.totalDocs,
//                 hasNextPage: result.hasNextPage,
//                 hasPrevPage: result.hasPrevPage,
//                 nextPage: result.nextPage,
//                 prevPage: result.prevPage
//             },
//             searchInfo: {
//                 searchQuery: searchTerm || '',
//                 filters: {
//                     brand: brand || '',
//                     category: category || '',
//                     minPrice: minPrice || '',
//                     maxPrice: maxPrice || ''
//                 },
//                 resultsCount: productGroupsWithImageUrls.length
//             }
//         };

//         return res.status(200).json(response);

//     } catch (error) {
//         console.error("Error in advanced product group search:", error);
//         return res.status(500).json({
//             statusCode: 500,
//             message: "Internal server error while searching product groups",
//             error: error.message
//         });
//     }
// };

// For checking only product groups bulk stock


const checkProductGroupsBulkStock = async (req, res) => {
    const { ids } = req.body;

    try {
        // Validate input
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            return res.json(new ApiResponse(400, null, "Product Group IDs array is required"));
        }

        // Fetch all product groups with populated products
        const productGroups = await ProductGroup.find(
            {
                _id: { $in: ids },
                // inactive: { $ne: true },
            })
            .populate('products.product'); // Updated population

        if (!productGroups || productGroups.length === 0) {
            return res.json(new ApiResponse(404, null, "No product groups found"));
        }

        // Separate product groups into in-stock and out-of-stock
        const inStock = [];
        const outOfStock = [];
        const inactive = [];

        productGroups.forEach(group => {
            // Check if all products in the group have sufficient stock
            let allProductsInStock = true;
            let minStockLevel = Infinity;
            const productStockDetails = [];

            if (group.inactive === true) {
                inactive.push({
                    _id: group._id,
                    sku: group.sku,
                    name: group.name,
                    inactive: group.inactive
                });
            }

            group.products.forEach(productObj => {
                const product = productObj.product;
                const productStock = product.stockLevel || 0;
                productStockDetails.push({
                    _id: product._id,
                    sku: product.sku,
                    ProductName: product.ProductName,
                    stockLevel: productStock,
                    packType: productObj.packType,
                    packQuantity: productObj.packQuantity,
                    unitsQuantity: productObj.unitsQuantity
                });

                if (productStock <= 0) {
                    allProductsInStock = false;
                }
                if (productStock < minStockLevel) {
                    minStockLevel = productStock;
                }
            });

            const groupStockInfo = {
                _id: group._id,
                sku: group.sku,
                name: group.name,
                stockLevel: minStockLevel,
                type: 'productGroup',
                products: productStockDetails,
                allProductsInStock: allProductsInStock
            };

            if (!allProductsInStock) {
                outOfStock.push(groupStockInfo);
            } else {
                inStock.push(groupStockInfo);
            }
        });

        // Rest of the function remains the same...
        const foundIds = productGroups.map(g => g._id.toString());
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
                ? `${outOfStock.length} product group(s) out of stock`
                : "All product groups in stock"
        ));

    } catch (error) {
        console.error("Error checking bulk product group stock status:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getProductGroupByName = async (req, res) => {
    try {
        const { name } = req.body;

        console.log("Original product group name param:", name);

        // Replace hyphens with spaces for the search
        const searchName = name.replace(/-/g, ' ');
        console.log("Search name:", searchName);

        // First, try exact match with the decoded name (case insensitive)
        let productGroup = await ProductGroup.findOne({
            name: {
                $regex: `^${searchName}$`,
                $options: "i"
            }
        })
            .populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('commerceCategoriesFour')
            .populate({
                path: 'products.product',
                populate: [
                    { path: 'pricingGroup', select: 'name slug' },
                    { path: 'commerceCategoriesOne', select: 'name slug' },
                    { path: 'commerceCategoriesTwo', select: 'name slug' },
                    { path: 'commerceCategoriesThree', select: 'name slug' },
                    { path: 'commerceCategoriesFour' },
                    { path: 'typesOfPacks' },
                    { path: 'badge' }
                ]
            });

        console.log("Exact match result:", productGroup ? "Found" : "Not found");

        // If not found, try with the original hyphenated name
        if (!productGroup) {
            console.log("Trying with original hyphenated name...");
            productGroup = await ProductGroup.findOne({
                name: {
                    $regex: `^${name}$`,
                    $options: "i"
                }
            })
                .populate('pricingGroup', 'name slug')
                .populate('commerceCategoriesOne', 'name slug')
                .populate('commerceCategoriesTwo', 'name slug')
                .populate('commerceCategoriesThree', 'name slug')
                .populate('commerceCategoriesFour')
                .populate({
                    path: 'products.product',
                    populate: [
                        { path: 'pricingGroup', select: 'name slug' },
                        { path: 'commerceCategoriesOne', select: 'name slug' },
                        { path: 'commerceCategoriesTwo', select: 'name slug' },
                        { path: 'commerceCategoriesThree', select: 'name slug' },
                        { path: 'commerceCategoriesFour' },
                        { path: 'typesOfPacks' },
                        { path: 'badge' }
                    ]
                });

            console.log("Hyphenated match result:", productGroup ? "Found" : "Not found");
        }

        // If still not found, try partial matching without regex escaping
        if (!productGroup) {
            console.log("Trying partial match without regex escaping...");
            productGroup = await ProductGroup.findOne({
                name: {
                    $regex: searchName,
                    $options: "i"
                }
            })
                .populate('pricingGroup', 'name slug')
                .populate('commerceCategoriesOne', 'name slug')
                .populate('commerceCategoriesTwo', 'name slug')
                .populate('commerceCategoriesThree', 'name slug')
                .populate('commerceCategoriesFour')
                .populate({
                    path: 'products.product',
                    populate: [
                        { path: 'pricingGroup', select: 'name slug' },
                        { path: 'commerceCategoriesOne', select: 'name slug' },
                        { path: 'commerceCategoriesTwo', select: 'name slug' },
                        { path: 'commerceCategoriesThree', select: 'name slug' },
                        { path: 'commerceCategoriesFour' },
                        { path: 'typesOfPacks' },
                        { path: 'badge' }
                    ]
                });

            console.log("Partial match result:", productGroup ? "Found" : "Not found");
        }

        // If still not found, try with special characters handled differently
        if (!productGroup) {
            console.log("Trying with special character handling...");

            // Create a search pattern that handles special characters literally
            const literalSearch = searchName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

            productGroup = await ProductGroup.findOne({
                name: {
                    $regex: `^${literalSearch}$`,
                    $options: "i"
                }
            })
                .populate('pricingGroup', 'name slug')
                .populate('commerceCategoriesOne', 'name slug')
                .populate('commerceCategoriesTwo', 'name slug')
                .populate('commerceCategoriesThree', 'name slug')
                .populate('commerceCategoriesFour')
                .populate({
                    path: 'products.product',
                    populate: [
                        { path: 'pricingGroup', select: 'name slug' },
                        { path: 'commerceCategoriesOne', select: 'name slug' },
                        { path: 'commerceCategoriesTwo', select: 'name slug' },
                        { path: 'commerceCategoriesThree', select: 'name slug' },
                        { path: 'commerceCategoriesFour' },
                        { path: 'typesOfPacks' },
                        { path: 'badge' }
                    ]
                });

            console.log("Literal match result:", productGroup ? "Found" : "Not found");
        }

        // If still not found, try word-by-word matching
        if (!productGroup) {
            console.log("Trying word-by-word matching...");

            const words = searchName.split(/\s+/).filter(word => word.length > 0);

            if (words.length > 0) {
                // Build a query that matches all words in any order
                const wordPatterns = words.map(word => ({
                    name: { $regex: word, $options: "i" }
                }));

                productGroup = await ProductGroup.findOne({
                    $and: wordPatterns
                })
                    .populate('pricingGroup', 'name slug')
                    .populate('commerceCategoriesOne', 'name slug')
                    .populate('commerceCategoriesTwo', 'name slug')
                    .populate('commerceCategoriesThree', 'name slug')
                    .populate('commerceCategoriesFour')
                    .populate({
                        path: 'products.product',
                        populate: [
                            { path: 'pricingGroup', select: 'name slug' },
                            { path: 'commerceCategoriesOne', select: 'name slug' },
                            { path: 'commerceCategoriesTwo', select: 'name slug' },
                            { path: 'commerceCategoriesThree', select: 'name slug' },
                            { path: 'commerceCategoriesFour' },
                            { path: 'typesOfPacks' },
                            { path: 'badge' }
                        ]
                    });

                console.log("Word-by-word result:", productGroup ? "Found" : "Not found");
            }
        }

        // Final attempt: try with MongoDB text search if you have text index
        if (!productGroup) {
            console.log("Trying text search...");

            try {
                productGroup = await ProductGroup.findOne({
                    $text: { $search: searchName }
                })
                    .populate('pricingGroup', 'name slug')
                    .populate('commerceCategoriesOne', 'name slug')
                    .populate('commerceCategoriesTwo', 'name slug')
                    .populate('commerceCategoriesThree', 'name slug')
                    .populate('commerceCategoriesFour')
                    .populate({
                        path: 'products.product',
                        populate: [
                            { path: 'pricingGroup', select: 'name slug' },
                            { path: 'commerceCategoriesOne', select: 'name slug' },
                            { path: 'commerceCategoriesTwo', select: 'name slug' },
                            { path: 'commerceCategoriesThree', select: 'name slug' },
                            { path: 'commerceCategoriesFour' },
                            { path: 'typesOfPacks' },
                            { path: 'badge' },

                        ]
                    });

                console.log("Text search result:", productGroup ? "Found" : "Not found");
            } catch (textSearchError) {
                console.log("Text search not available or failed:", textSearchError.message);
            }
        }

        if (!productGroup) {
            // Debug: log all product groups to see what's in the database
            console.log("Searching in all product groups...");
            const allProductGroups = await ProductGroup.find({}, 'name sku').limit(10);
            console.log("Sample product groups in database:", allProductGroups.map(pg => ({
                name: pg.name,
                sku: pg.sku
            })));

            throw new ApiError(404, `Product group not found: ${searchName}`);
        }

        // Convert to plain JS object to manipulate fields
        const productGroupObj = productGroup.toObject();

        // Add full image URLs if exist
        if (productGroupObj.thumbnail && productGroupObj.thumbnail.trim() !== '') {
            productGroupObj.thumbnailUrl = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${productGroupObj.thumbnail}`;
        }

        if (productGroupObj.images && productGroupObj.images.length > 0) {
            productGroupObj.imageUrls = productGroupObj.images.map(
                (img) =>
                    `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
            );
        } else {
            productGroupObj.imageUrls = [];
        }

        // Process product images in the group
        if (productGroupObj.products && productGroupObj.products.length > 0) {
            productGroupObj.products = productGroupObj.products.map(productItem => {
                const product = productItem.product;
                if (product && product.images && product.images.length > 0) {
                    product.images = product.images.map(
                        img => `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                    );
                }
                return productItem;
            });
        }

        res.status(200).json(
            new ApiResponse(200, productGroupObj, "Product group retrieved successfully")
        );

    } catch (error) {
        console.error("Error in getProductGroupByName:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getProductGroupsBySkus = async (req, res) => {
    const { skus } = req.body; // Array of SKUs

    try {
        // Validate SKUs parameter
        if (!skus || !Array.isArray(skus) || skus.length === 0) {
            return res.status(400).json(
                new ApiResponse(400, null, "SKUs array is required and must not be empty")
            );
        }

        // Find multiple product groups by SKU array
        const productGroups = await ProductGroup.find({ sku: { $in: skus } })
            .populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('commerceCategoriesFour')
            .populate({
                path: 'products.product',
                populate: [
                    { path: 'pricingGroup', select: 'name slug' },
                    { path: 'commerceCategoriesOne', select: 'name slug' },
                    { path: 'commerceCategoriesTwo', select: 'name slug' },
                    { path: 'commerceCategoriesThree', select: 'name slug' },
                    { path: 'commerceCategoriesFour' },
                    { path: 'typesOfPacks' },
                    { path: 'badge' }
                ]
            });

        if (!productGroups || productGroups.length === 0) {
            return res.status(404).json(
                new ApiResponse(404, null, `No product groups found for SKUs: ${skus.join(', ')}`)
            );
        }

        // Process each product group
        const processedProductGroups = productGroups.map(productGroup => {
            // Convert to plain JS object to manipulate fields
            const productGroupObj = productGroup.toObject();

            // Add full image URLs if exist
            if (productGroupObj.thumbnail && productGroupObj.thumbnail.trim() !== '') {
                productGroupObj.thumbnailUrl = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${productGroupObj.thumbnail}`;
            }

            if (productGroupObj.images && productGroupObj.images.length > 0) {
                productGroupObj.imageUrls = productGroupObj.images.map(
                    (img) =>
                        `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                );
            } else {
                productGroupObj.imageUrls = [];
            }

            // Process product images in the group
            if (productGroupObj.products && productGroupObj.products.length > 0) {
                productGroupObj.products = productGroupObj.products.map(productItem => {
                    const product = productItem.product;
                    if (product && product.images && product.images.length > 0) {
                        product.images = product.images.map(
                            img => `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                        );
                    }
                    return productItem;
                });
            }

            return productGroupObj;
        });

        res.status(200).json(
            new ApiResponse(200, processedProductGroups, "Product groups retrieved successfully")
        );

    } catch (error) {
        console.error("Error in getProductGroupsBySkus:", error);
        res.status(error.statusCode || 500).json(
            new ApiResponse(error.statusCode || 500, null, error.message || "Internal server error")
        );
    }
};


export {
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
}