import ProductGroup from "../models/productGroups.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import Product from "../models/products.schema.js";
import { exportPricingGroupDiscounts } from "./pricingGroupsDiscounts.controller.js";
import { s3 } from '../app.js';
import { getExtensionFromMime } from "../utils/helper.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import PricingGroups from "../models/pricingGroups.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import Tax from "../models/tax.schema.js";


const createProductGroup = async (req, res, next) => {
    try {
        const {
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
            taxable
        } = req.body;

        console.log("Creating product group:", req.body);
        console.log("Files received:", req.files);

        // Validate required fields
        if ([name, slug].some((field) => !field || field.trim() === "")) {
            throw new ApiError(400, "Name and slug are required");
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

        // Validate commerce categories
        if (commerceCategoriesOne && commerceCategoriesOne.trim() !== "") {
            const brandExists = await Brand.findById(commerceCategoriesOne);
            if (!brandExists) {
                throw new ApiError(400, "Brand not found");
            }
        }

        if (commerceCategoriesTwo && commerceCategoriesTwo.trim() !== "") {
            const categoryExists = await Category.findById(commerceCategoriesTwo);
            if (!categoryExists) {
                throw new ApiError(400, "Category not found");
            }
        }

        if (commerceCategoriesThree && commerceCategoriesThree.trim() !== "") {
            const subCategoryExists = await SubCategory.findById(commerceCategoriesThree);
            if (!subCategoryExists) {
                throw new ApiError(400, "Sub Category not found");
            }
        }

        if (commerceCategoriesFour && commerceCategoriesFour.trim() !== "") {
            const subCategoryTwoExists = await SubCategoryTwo.findById(commerceCategoriesFour);
            if (!subCategoryTwoExists) {
                throw new ApiError(400, "Sub Category Two not found");
            }
        }

        // Validate that selected products exist
        let productsArray;
        try {
            productsArray = Array.isArray(products) ? products : JSON.parse(products);
        } catch (parseError) {
            throw new ApiError(400, "Invalid products format");
        }

        // Check if all products exist
        const existingProducts = await Product.find({ _id: { $in: productsArray } });
        if (existingProducts.length !== productsArray.length) {
            throw new ApiError(400, "One or more selected products not found");
        }

        // Handle image uploads
        const imageUrls = [];

        // Upload thumbnail to S3
        const thumbnailExt = getExtensionFromMime(thumbnailFile.mimetype);
        const thumbnailKey = `product-group-images/${slug.trim()}_thumbnail.${thumbnailExt}`;

        const thumbnailCommand = new PutObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: thumbnailKey,
            Body: thumbnailFile.buffer,
            ContentType: thumbnailFile.mimetype,
        });

        await s3.send(thumbnailCommand);
        const thumbnailUrl = `${slug.trim()}_thumbnail.${thumbnailExt}`;

        // Upload additional images if provided
        if (req.files.images && Array.isArray(req.files.images)) {
            const imageFiles = req.files.images;

            for (let i = 0; i < imageFiles.length; i++) {
                const file = imageFiles[i];
                const imageExt = getExtensionFromMime(file.mimetype);
                const key = `product-group-images/${slug.trim()}_${i + 1}.${imageExt}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                file.buffer = null;

                const fileUrl = `${slug.trim()}_${i + 1}.${imageExt}`;
                console.log("Image uploaded to S3:", fileUrl);
                imageUrls.push(fileUrl);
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
            name: name.trim(),
            slug: slug.trim(),
            products: productsArray,
            price: parseFloat(price),
            eachPrice: parseFloat(eachPrice),
            comparePrice: comparePrice ? parseFloat(comparePrice) : null,
            thumbnail: thumbnailUrl,
            images: imageUrls,
            commerceCategoriesOne: commerceCategoriesOne && commerceCategoriesOne.trim() !== '' ? commerceCategoriesOne : null,
            commerceCategoriesTwo: commerceCategoriesTwo && commerceCategoriesTwo.trim() !== '' ? commerceCategoriesTwo : null,
            commerceCategoriesThree: commerceCategoriesThree && commerceCategoriesThree.trim() !== '' ? commerceCategoriesThree : null,
            commerceCategoriesFour: commerceCategoriesFour && commerceCategoriesFour.trim() !== '' ? commerceCategoriesFour : null,
            pricingGroup: pricingGroupId,
            storeDescription: storeDescription?.trim() || '',
            pageTitle: pageTitle?.trim() || '',
            eachBarcodes: eachBarcodes?.trim() || '',
            packBarcodes: packBarcodes?.trim() || '',
            taxable: isTaxable
        };

        const productGroup = await ProductGroup.create(productGroupData);

        if (!productGroup) {
            throw new ApiError(500, "Error while creating productGroup");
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
            { path: 'products' }
        ]);

        return res.status(200).json(
            new ApiResponse(200, productGroup, "ProductGroup created successfully")
        );

    } catch (error) {
        console.error("Error creating product group:", error);
        next(error);
    }
};

const updateProductGroup = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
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
            taxable
        } = req.body;

        console.log("Updating product group:", req.body);
        console.log("Files received:", req.files);

        // Validate required fields
        if ([name, slug].some((field) => !field || field.trim() === "")) {
            throw new ApiError(400, "Name and slug are required");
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

        // Find existing product group
        const productGroup = await ProductGroup.findById(id);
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

        // Validate pricing group if provided
        let pricingGroupId = productGroup.pricingGroup; // Keep existing if not provided
        if (pricingGroup && pricingGroup.trim() !== "") {
            const pricingGroupExists = await PricingGroups.findById(pricingGroup);
            if (!pricingGroupExists) {
                throw new ApiError(400, "Pricing Group not found");
            }
            pricingGroupId = pricingGroupExists._id;
        } else if (pricingGroup === "") {
            pricingGroupId = null;
        }

        // Validate commerce categories
        if (commerceCategoriesOne && commerceCategoriesOne.trim() !== "") {
            const brandExists = await Brand.findById(commerceCategoriesOne);
            if (!brandExists) {
                throw new ApiError(400, "Brand not found");
            }
        }

        if (commerceCategoriesTwo && commerceCategoriesTwo.trim() !== "") {
            const categoryExists = await Category.findById(commerceCategoriesTwo);
            if (!categoryExists) {
                throw new ApiError(400, "Category not found");
            }
        }

        if (commerceCategoriesThree && commerceCategoriesThree.trim() !== "") {
            const subCategoryExists = await SubCategory.findById(commerceCategoriesThree);
            if (!subCategoryExists) {
                throw new ApiError(400, "Sub Category not found");
            }
        }

        if (commerceCategoriesFour && commerceCategoriesFour.trim() !== "") {
            const subCategoryTwoExists = await SubCategoryTwo.findById(commerceCategoriesFour);
            if (!subCategoryTwoExists) {
                throw new ApiError(400, "Sub Category Two not found");
            }
        }

        // Validate that selected products exist
        let productsArray;
        try {
            productsArray = Array.isArray(products) ? products : JSON.parse(products);
        } catch (parseError) {
            throw new ApiError(400, "Invalid products format");
        }

        // Check if all products exist
        const existingProducts = await Product.find({ _id: { $in: productsArray } });
        if (existingProducts.length !== productsArray.length) {
            throw new ApiError(400, "One or more selected products not found");
        }

        // Handle image uploads
        let imageUrls = [...(productGroup.images || [])];
        let thumbnailUrl = productGroup.thumbnail;

        // Handle thumbnail update
        if (req.files && req.files.productGroupThumbnail) {
            const thumbnailFile = req.files.productGroupThumbnail[0];
            const thumbnailExt = getExtensionFromMime(thumbnailFile.mimetype);
            const thumbnailKey = `product-group-images/${slug.trim()}_thumbnail.${thumbnailExt}`;

            // Delete old thumbnail from S3 if it exists and has different name
            if (productGroup.thumbnail && productGroup.thumbnail !== `${slug.trim()}_thumbnail.${thumbnailExt}`) {
                const oldThumbnailKey = `product-group-images/${productGroup.thumbnail}`;
                try {
                    const deleteCommand = new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: oldThumbnailKey,
                    });
                    await s3.send(deleteCommand);
                } catch (error) {
                    console.log("Error deleting old thumbnail:", error);
                }
            }

            // Upload new thumbnail
            const thumbnailCommand = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: thumbnailKey,
                Body: thumbnailFile.buffer,
                ContentType: thumbnailFile.mimetype,
            });

            await s3.send(thumbnailCommand);
            thumbnailUrl = `${slug.trim()}_thumbnail.${thumbnailExt}`;

            // Update thumbnail in images array (if it exists there)
            if (imageUrls.length > 0) {
                // Check if old thumbnail exists in images array and replace it
                const oldThumbnailIndex = imageUrls.findIndex(img => img === productGroup.thumbnail);
                if (oldThumbnailIndex !== -1) {
                    imageUrls[oldThumbnailIndex] = thumbnailUrl;
                } else {
                    // If not found, add as first image
                    imageUrls.unshift(thumbnailUrl);
                }
            } else {
                imageUrls = [thumbnailUrl];
            }
        }

        // Handle additional images update
        if (req.files && req.files.images) {
            const imageFiles = req.files.images || [];

            // Delete old additional images from S3 (keeping thumbnail)
            if (productGroup.images && productGroup.images.length > 1) {
                for (let i = 1; i < productGroup.images.length; i++) {
                    const oldImage = productGroup.images[i];
                    // Only delete if it's not the thumbnail and not being kept
                    if (oldImage !== thumbnailUrl) {
                        const oldImageKey = `product-group-images/${oldImage}`;
                        try {
                            const deleteCommand = new DeleteObjectCommand({
                                Bucket: process.env.S3_BUCKET_NAME,
                                Key: oldImageKey,
                            });
                            await s3.send(deleteCommand);
                        } catch (error) {
                            console.log("Error deleting old image:", error);
                        }
                    }
                }
            }

            // Start with thumbnail as first image
            const newImageUrls = thumbnailUrl ? [thumbnailUrl] : [];

            // Upload new additional images
            for (let i = 0; i < imageFiles.length; i++) {
                const file = imageFiles[i];
                const imageExt = getExtensionFromMime(file.mimetype);
                const key = `product-group-images/${slug.trim()}_${i + 1}.${imageExt}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                file.buffer = null;

                const fileUrl = `${slug.trim()}_${i + 1}.${imageExt}`;
                console.log("Image uploaded to S3:", fileUrl);
                newImageUrls.push(fileUrl);
            }

            imageUrls = newImageUrls;
        }

        // Parse taxable field properly
        let isTaxable = productGroup.taxable; // default to existing value
        if (taxable !== undefined && taxable !== null) {
            if (typeof taxable === 'string') {
                isTaxable = taxable.toLowerCase() === 'true';
            } else if (typeof taxable === 'boolean') {
                isTaxable = taxable;
            } else {
                isTaxable = Boolean(taxable);
            }
        }

        // Update all fields
        productGroup.name = name.trim();
        productGroup.slug = slug.trim();
        productGroup.products = productsArray;
        productGroup.price = parseFloat(price);
        productGroup.eachPrice = parseFloat(eachPrice);
        productGroup.comparePrice = comparePrice ? parseFloat(comparePrice) : null;
        productGroup.thumbnail = thumbnailUrl;
        productGroup.images = imageUrls;
        productGroup.commerceCategoriesOne = commerceCategoriesOne && commerceCategoriesOne.trim() !== '' ? commerceCategoriesOne : null;
        productGroup.commerceCategoriesTwo = commerceCategoriesTwo && commerceCategoriesTwo.trim() !== '' ? commerceCategoriesTwo : null;
        productGroup.commerceCategoriesThree = commerceCategoriesThree && commerceCategoriesThree.trim() !== '' ? commerceCategoriesThree : null;
        productGroup.commerceCategoriesFour = commerceCategoriesFour && commerceCategoriesFour.trim() !== '' ? commerceCategoriesFour : null;
        productGroup.pricingGroup = pricingGroupId;
        productGroup.storeDescription = storeDescription?.trim() || '';
        productGroup.pageTitle = pageTitle?.trim() || '';
        productGroup.eachBarcodes = eachBarcodes?.trim() || '';
        productGroup.packBarcodes = packBarcodes?.trim() || '';
        productGroup.taxable = isTaxable;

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

        // Populate references for response
        await productGroup.populate([
            { path: 'pricingGroup' },
            { path: 'commerceCategoriesOne' },
            { path: 'commerceCategoriesTwo' },
            { path: 'commerceCategoriesThree' },
            { path: 'commerceCategoriesFour' },
            { path: 'products' }
        ]);

        return res.status(200).json(
            new ApiResponse(200, productGroup, "ProductGroup updated successfully")
        );

    } catch (error) {
        console.error("Error updating product group:", error);
        next(error);
    }
};

// Helper function to add full S3 URLs to product group
const addS3UrlsToProductGroup = async (productGroup) => {
    const productGroupObj = productGroup.toObject ? productGroup.toObject() : { ...productGroup };

    // Add full S3 URL for thumbnail
    if (productGroupObj.thumbnail) {
        productGroupObj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group-images/${productGroupObj.thumbnail}`;
    }

    // Add full S3 URLs for product group images array
    if (productGroupObj.images && Array.isArray(productGroupObj.images)) {
        productGroupObj.images = productGroupObj.images.map(
            (img) =>
                `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group-images/${img}`
        );
    }

    // Populate products and add their images with full S3 URLs
    if (productGroupObj.products && productGroupObj.products.length > 0) {
        const populatedProducts = await Product.find({
            _id: { $in: productGroupObj.products }
        }).populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('typesOfPacks')
            .populate('commerceCategoriesFour')
            .populate('badge');

        productGroupObj.products = populatedProducts.map(product => {
            const productObj = product.toObject ? product.toObject() : { ...product };

            // Add full S3 URLs for product images
            if (productObj.images && productObj.images.length > 0) {
                productObj.images = productObj.images.map(
                    (img) =>
                        `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${img}`
                );
            } else {
                productObj.images = [];
            }

            return productObj;
        });
    }

    return productGroupObj;
}

const getProductGroupById = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id) {
            throw new ApiError(400, "ProductGroup id is required");
        }

        const productGroup = await ProductGroup.findById(id)
            .populate('pricingGroup')
            .populate('products')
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
            .populate('products')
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
            .populate('products')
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

        const productGroup = await ProductGroup.findById(id).populate('products');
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

        const product = await Product.findById(productId);
        if (!product) {
            throw new ApiError(404, "Product not found");
        }

        productGroup.products.pull(product);
        await productGroup.save();
        return res.json(new ApiResponse(200, productGroup, "Product removed from ProductGroup successfully"));
    } catch (error) {
        next(error);
    }
}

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
            priceConditions.push({ price: { $gte: parseFloat(minPrice) } });
        }
        if (maxPrice) {
            priceConditions.push({ price: { $lte: parseFloat(maxPrice) } });
        }
        if (priceConditions.length > 0) {
            matchConditions.push({
                $and: priceConditions
            });
        }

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
                    localField: 'products',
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
                    _id: 1,
                    name: 1,
                    slug: 1,
                    price: 1,
                    thumbnail: 1,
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

        // Alternative approach if aggregatePaginate is not available
        // const totalCount = await ProductGroup.aggregate([
        //     ...aggregationPipeline,
        //     { $count: 'totalCount' }
        // ]);

        // const productGroups = await ProductGroup.aggregate([
        //     ...aggregationPipeline,
        //     { $skip: skip },
        //     { $limit: limitNumber }
        // ]);

        // Process thumbnail images with S3 URLs
        const productGroupsWithImageUrls = await Promise.all(
            result.docs.map(async (productGroup) => {
                const obj = { ...productGroup };

                // Process product group thumbnail
                if (obj.thumbnail) {
                    obj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group/${obj.thumbnail}`;
                }

                // Process product images within the group
                if (obj.products && Array.isArray(obj.products)) {
                    obj.products = await Promise.all(
                        obj.products.map(async (product) => {
                            const productObj = { ...product };

                            // Process product images - take the first image
                            if (productObj.images && Array.isArray(productObj.images) && productObj.images.length > 0) {
                                const firstImage = productObj.images[0];
                                productObj.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${firstImage}`;
                            } else {
                                productObj.images = null;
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
                productGroupObj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group-images/${productGroup.thumbnail}`;
            }

            // Process images array to generate S3 URLs - CORRECTED FOLDER
            if (productGroup.images && Array.isArray(productGroup.images) && productGroup.images.length > 0) {
                productGroupObj.images = productGroup.images.map(img =>
                    `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group-images/${img}`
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
    getProductGroupsByFilters
}