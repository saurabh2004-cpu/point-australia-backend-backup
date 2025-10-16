import ProductGroup from "../models/productGroups.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import Product from "../models/products.schema.js";
import { exportPricingGroupDiscounts } from "./pricingGroupsDiscounts.controller.js";
import { s3 } from '../app.js';
import { getExtensionFromMime } from "../utils/helper.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";



const createProductGroup = async (req, res, next) => {
    try {
        const { name, slug, products, price } = req.body;

        if ([name, slug, price].some((field) => !field || field.trim() === "") || !products || products.length === 0) {
            throw new ApiError(400, "All fields are required");
        }

        const thumbnailFile = req.file;
        if (!thumbnailFile) {
            throw new ApiError(400, "Thumbnail Image is required");
        }

        // Check for existing product group with same slug
        const existing = await ProductGroup.findOne({ slug });
        if (existing) {
            return res.status(400).json(new ApiResponse(400, null, "ProductGroup already exists"));
        }

        // Check for existing product group with same name
        const existingProductWithName = await ProductGroup.findOne({ name });
        if (existingProductWithName) {
            return res.status(400).json(new ApiResponse(400, null, "ProductGroup with this name already exists"));
        }

        // Upload thumbnail to S3
        const ext = getExtensionFromMime(thumbnailFile.mimetype);
        const thumbnailKey = `product-group/${slug.trim()}_1.${ext}`;

        const thumbnailCommand = new PutObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: thumbnailKey,
            Body: thumbnailFile.buffer,
            ContentType: thumbnailFile.mimetype,
        });

        await s3.send(thumbnailCommand);

        // Create product group with thumbnail filename
        const productGroupData = {
            name,
            slug,
            products: Array.isArray(products) ? products : JSON.parse(products),
            price,
            thumbnail: `${slug.trim()}_1.${ext}`
        };

        const productGroup = await ProductGroup.create(productGroupData);

        if (!productGroup) {
            throw new ApiError(500, "Error while creating productGroup");
        }

        return res.status(200).json(new ApiResponse(201, productGroup, "ProductGroup created successfully"));
    } catch (error) {
        next(error);
    }
}

const updateProductGroup = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, slug, products, price } = req.body;

        if ([name, slug, price].some((field) => !field || field.trim() === "") || !products || products.length === 0) {
            throw new ApiError(400, "All fields are required");
        }

        const productGroup = await ProductGroup.findById(id);
        if (!productGroup) {
            return res.status(404).json(new ApiResponse(404, null, "ProductGroup not found"));
        }

        const thumbnailFile = req.file;
        if (thumbnailFile) {
            const ext = getExtensionFromMime(thumbnailFile.mimetype);
            const thumbnailKey = `product-group/${slug.trim()}_1.${ext}`;

            const thumbnailCommand = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: thumbnailKey,
                Body: thumbnailFile.buffer,
                ContentType: thumbnailFile.mimetype,
            });

            await s3.send(thumbnailCommand);
            productGroup.thumbnail = `${slug.trim()}_1.${ext}`;
        }

        productGroup.name = name;
        productGroup.slug = slug;
        productGroup.products = Array.isArray(products) ? products : JSON.parse(products);
        productGroup.price = price;

        await productGroup.save();

        return res.json(new ApiResponse(200, productGroup, "ProductGroup updated successfully"));
    } catch (error) {
        next(error);
    }
}

// Helper function to add full S3 URLs to product group
const addS3UrlsToProductGroup = async (productGroup) => {
    const productGroupObj = productGroup.toObject ? productGroup.toObject() : { ...productGroup };

    // Add full S3 URL for thumbnail
    if (productGroupObj.thumbnail) {
        productGroupObj.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group/${productGroupObj.thumbnail}`;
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

        const productGroup = await ProductGroup.findById(id);
        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        const productGroupWithUrls = await addS3UrlsToProductGroup(productGroup);
        return res.json(new ApiResponse(200, productGroupWithUrls, "ProductGroup found successfully"));
    } catch (error) {
        next(error);
    }
}

const getProductGroupBySlug = async (req, res, next) => {
    try {
        const { slug } = req.params;

        if (!slug) {
            throw new ApiError(400, "ProductGroup slug is required");
        }

        const productGroup = await ProductGroup.findOne({ slug });
        if (!productGroup) {
            throw new ApiError(404, "ProductGroup not found");
        }

        const productGroupWithUrls = await addS3UrlsToProductGroup(productGroup);
        return res.json(new ApiResponse(200, productGroupWithUrls, "ProductGroup found successfully"));
    } catch (error) {
        next(error);
    }
}

const getAllProductGroups = async (req, res, next) => {
    try {
        const productGroups = await ProductGroup.find().populate('products');

        if (!productGroups || productGroups.length === 0) {
            throw new ApiError(404, "ProductGroups not found");
        }

        // Add S3 URLs to all product groups
        const productGroupsWithUrls = await Promise.all(
            productGroups.map(async (group) => await addS3UrlsToProductGroup(group))
        );

        return res.json(new ApiResponse(200, productGroupsWithUrls, "ProductGroups found successfully"));
    } catch (error) {
        next(error);
    }
}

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


export {
    createProductGroup,
    updateProductGroup,
    getProductGroupById,
    getProductGroupBySlug,
    getAllProductGroups,
    deleteProductGroup,
    getProductsOfProductGroup,
    removeProductFromProductGroup
}