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
        const {
            name,
            slug,
            products,
            price,
            commerceCategoriesOne,
            commerceCategoriesTwo,
            commerceCategoriesThree,
            commerceCategoriesFour,
        } = req.body;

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
            thumbnail: `${slug.trim()}_1.${ext}`,
            commerceCategoriesOne: commerceCategoriesOne || null,
            commerceCategoriesTwo: commerceCategoriesTwo || null,
            commerceCategoriesThree: commerceCategoriesThree || null,
            commerceCategoriesFour: commerceCategoriesFour || null
        };

        const productGroup = await ProductGroup.create(productGroupData);

        if (!productGroup) {
            throw new ApiError(500, "Error while creating productGroup");
        }

        return res.status(200).json(new ApiResponse(200, productGroup, "ProductGroup created successfully"));
    } catch (error) {
        next(error);
    }
}

const updateProductGroup = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            name,
            slug,
            products,
            price,
            commerceCategoriesOne,
            commerceCategoriesTwo,
            commerceCategoriesThree,
            commerceCategoriesFour } = req.body;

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
        productGroup.commerceCategoriesOne = commerceCategoriesOne;
        productGroup.commerceCategoriesTwo = commerceCategoriesTwo;
        productGroup.commerceCategoriesThree = commerceCategoriesThree;
        productGroup.commerceCategoriesFour = commerceCategoriesFour;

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

        const productGroup = await ProductGroup.findById(id)
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('commerceCategoriesFour')
            ;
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
        const productGroups = await ProductGroup.find()
            .populate('products')
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('commerceCategoriesFour')
            .sort({ createdAt: -1 });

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


export {
    createProductGroup,
    updateProductGroup,
    getProductGroupById,
    getProductGroupBySlug,
    getAllProductGroups,
    deleteProductGroup,
    getProductsOfProductGroup,
    removeProductFromProductGroup,
    searchProductGroups
}