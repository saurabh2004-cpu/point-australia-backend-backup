import Wishlist from "../models/Wishlist.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import mongoose from "mongoose";

const addToWishlist = async (req, res) => {
    const { customerId, productId, productGroupId } = req.body;

    try {
        // Validate that either productId or productGroupId is provided, but not both
        if (!productId && !productGroupId) {
            throw new ApiError(400, "Either productId or productGroupId is required");
        }

        if (productId && productGroupId) {
            throw new ApiError(400, "Cannot provide both productId and productGroupId");
        }

        let wishlist = await Wishlist.findOne({ customer: customerId });

        if (wishlist) {
            // Check if item already exists in wishlist
            const itemIndex = wishlist.wishlistItems.findIndex(item => {
                if (productId) {
                    return item.product && item.product.toString() === productId;
                } else {
                    return item.productGroup && item.productGroup.toString() === productGroupId;
                }
            });

            if (itemIndex > -1) {
                // Remove item if it already exists (toggle behavior)
                wishlist.wishlistItems.splice(itemIndex, 1);
                await wishlist.save();

                // Populate before returning
                await wishlist.populate([
                    { path: 'wishlistItems.product', model: 'Product' },
                    { path: 'wishlistItems.productGroup', model: 'ProductGroup' }
                ]);

                return res.json(
                    new ApiResponse(200, wishlist, "Item removed from wishlist")
                );
            } else {
                // Add new item to wishlist
                wishlist.wishlistItems.push({
                    product: productId || null,
                    productGroup: productGroupId || null
                });
                await wishlist.save();

                // Populate before returning
                await wishlist.populate([
                    { path: 'wishlistItems.product', model: 'Product' },
                    { path: 'wishlistItems.productGroup', model: 'ProductGroup' }
                ]);

                return res.json(
                    new ApiResponse(200, wishlist, "Item added to wishlist successfully")
                );
            }
        } else {
            // Create new wishlist with the item
            const newWishlist = new Wishlist({
                customer: customerId,
                wishlistItems: [{
                    product: productId || null,
                    productGroup: productGroupId || null
                }],
            });
            await newWishlist.save();

            // Populate before returning
            await newWishlist.populate([
                { path: 'wishlistItems.product', model: 'Product' },
                { path: 'wishlistItems.productGroup', model: 'ProductGroup' }
            ]);

            return res.json(
                new ApiResponse(200, newWishlist, "Wishlist created and item added")
            );
        }
    } catch (error) {
        throw new ApiError(
            error.statusCode || 500,
            error.message || "Internal server error"
        );
    }
};

const updateWishlistItems = async (req, res) => {
    const { customerId, productId, productGroupId, packQuentity, unitsQuantity, totalQuantity } = req.body;

    try {
        // Validate that either productId or productGroupId is provided, but not both
        if (!productId && !productGroupId) {
            throw new ApiError(400, "Either productId or productGroupId is required");
        }

        if (productId && productGroupId) {
            throw new ApiError(400, "Cannot provide both productId and productGroupId");
        }

        const wishlist = await Wishlist.findOne({ customer: customerId });

        if (!wishlist) {
            throw new ApiError(404, "Wishlist not found");
        }

        // Check if item already exists in wishlist
        const wishlistItem = wishlist.wishlistItems.find(item => {
            if (productId) {
                return item.product && item.product.toString() === productId;
            } else {
                return item.productGroup && item.productGroup.toString() === productGroupId;
            }
        });

        if (wishlistItem) {
            // Update existing item quantities
            wishlistItem.packQuentity = packQuentity;
            wishlistItem.unitsQuantity = unitsQuantity;
            wishlistItem.totalQuantity = totalQuantity;

            await wishlist.save();

            // Populate before returning
            await wishlist.populate([
                { path: 'wishlistItems.product', model: 'Product' },
                { path: 'wishlistItems.productGroup', model: 'ProductGroup' }
            ]);

            return res.json(
                new ApiResponse(200, wishlist, "Item quantity updated in wishlist successfully")
            );
        } else {
            // Add new item to wishlist
            wishlist.wishlistItems.push({
                product: productId || null,
                productGroup: productGroupId || null,
                packQuentity,
                unitsQuantity,
                totalQuantity,
            });

            await wishlist.save();

            // Populate before returning
            await wishlist.populate([
                { path: 'wishlistItems.product', model: 'Product' },
                { path: 'wishlistItems.productGroup', model: 'ProductGroup' }
            ]);

            return res.json(
                new ApiResponse(200, wishlist, "Item added to wishlist successfully")
            );
        }
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const removeFromWishlist = async (req, res) => {
    const { customerId, productId, productGroupId } = req.body;


    console.log("wishlist req.body", req.body)

    try {
        // Validate that either productId or productGroupId is provided, but not both
        if (!productId && !productGroupId) {
            throw new ApiError(400, "Either productId or productGroupId is required");
        }

        if (productId && productGroupId) {
            throw new ApiError(400, "Cannot provide both productId and productGroupId");
        }

        const wishlist = await Wishlist.findOne({ customer: customerId });

        if (!wishlist) {
            throw new ApiError(404, "Wishlist not found");
        }

        let updateQuery;
        if (productId) {
            updateQuery = { $pull: { wishlistItems: { product: new mongoose.Types.ObjectId(productId) } } };
        } else {
            updateQuery = { $pull: { wishlistItems: { productGroup: new mongoose.Types.ObjectId(productGroupId) } } };
        }

        const updatedWishlist = await Wishlist.findOneAndUpdate(
            { customer: customerId },
            updateQuery,
            { new: true }
        ).populate([
            { path: 'wishlistItems.product', model: 'Product' },
            { path: 'wishlistItems.productGroup', model: 'ProductGroup' }
        ]);

        if (!updatedWishlist) {
            throw new ApiError(404, "Item not found in wishlist");
        }

        return res.json(new ApiResponse(200, updatedWishlist, "Item removed from wishlist successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const removeAllFromWishlist = async (req, res) => {
    const { customerId } = req.body;
    try {
        // Instead of deleting the wishlist, clear the wishlistItems array
        const wishlist = await Wishlist.findOneAndUpdate(
            { customer: customerId },
            { $set: { wishlistItems: [] } },
            { new: true }
        ).populate([
            { path: 'wishlistItems.product', model: 'Product' },
            { path: 'wishlistItems.productGroup', model: 'ProductGroup' }
        ]);

        if (!wishlist) {
            throw new ApiError(404, "Wishlist not found");
        }
        return res.json(new ApiResponse(200, wishlist, "Wishlist cleared successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const getWishlistByCustomerId = async (req, res) => {
    const { id } = req.params;

    try {
        const wishlist = await Wishlist.findOne({ customer: id })
            .populate([
                {
                    path: 'wishlistItems.product',
                    model: 'Product',
                    populate: [
                        { path: 'typesOfPacks', model: 'PacksType', select: 'name quantity _id' }
                    ]
                },
                {
                    path: 'wishlistItems.productGroup',
                    model: 'ProductGroup',
                    populate: [
                        {
                            path: 'products',
                            model: 'Product',
                            select: 'sku ProductName eachPrice stockLevel images type primaryUnitsType sellingUOMUnit'
                        }
                    ]
                }
            ]);

        if (!wishlist) {
            return res.json(new ApiResponse(200, { wishlistItems: [] }, "Wishlist is empty"));
        }

        // Process items with safe image handling
        const itemsWithImageUrls = await Promise.all(
            wishlist.wishlistItems.map(async (item) => {
                const obj = item.toObject();

                // Process product images
                if (item.product && item.product._id) {
                    const product = item.product;

                    // Safe image processing for products
                    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                        const sku1Images = product.images.filter(img => img && img.includes("_1"));
                        if (sku1Images.length > 0) {
                            obj.product.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${sku1Images[0]}`;
                        } else {
                            // Use the first available image if no _1 image found
                            obj.product.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${product.images[0]}`;
                        }
                    } else {
                        // Set default image if no images available
                        obj.product.images = null;
                    }
                }

                // Process product group images
                if (item.productGroup && item.productGroup._id) {
                    const productGroup = item.productGroup;

                    // Process product group thumbnail
                    if (productGroup.thumbnail) {
                        obj.productGroup.thumbnail = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group-images/${productGroup.thumbnail}`;
                    } else {
                        obj.productGroup.thumbnail = null;
                    }

                    // Process product group images array
                    if (productGroup.images && Array.isArray(productGroup.images) && productGroup.images.length > 0) {
                        obj.productGroup.images = productGroup.images.map(img =>
                            `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-group-images/${img}`
                        );
                    } else {
                        obj.productGroup.images = [];
                    }

                    // Process images for products within the product group
                    if (productGroup.products && Array.isArray(productGroup.products)) {
                        obj.productGroup.products = productGroup.products.map(product => {
                            const productObj = { ...product.toObject ? product.toObject() : product };

                            // Safe image processing for products in group
                            if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                                const sku1Images = product.images.filter(img => img && img.includes("_1"));
                                if (sku1Images.length > 0) {
                                    productObj.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${sku1Images[0]}`;
                                } else {
                                    productObj.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${product.images[0]}`;
                                }
                            } else {
                                productObj.images = null;
                            }

                            return productObj;
                        });
                    }
                }

                return obj;
            })
        );

        // const response = {
        //     _id: wishlist._id,
        //     customer: wishlist.customer,
        //     wishlistItems: itemsWithImageUrls,
        //     createdAt: wishlist.createdAt,
        //     updatedAt: wishlist.updatedAt
        // };

        return res.json(new ApiResponse(200, itemsWithImageUrls, "Wishlist found successfully"));
    } catch (error) {
        console.error("Error fetching wishlist:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

export { addToWishlist, removeFromWishlist, removeAllFromWishlist, getWishlistByCustomerId, updateWishlistItems };