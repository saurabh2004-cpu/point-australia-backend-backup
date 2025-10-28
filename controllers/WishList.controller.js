import Wishlist from "../models/Wishlist.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import mongoose from "mongoose";

const addToWishlist = async (req, res) => {
    const { customerId, productId } = req.body;

    try {
        let wishlist = await Wishlist.findOne({ customer: customerId });

        if (wishlist) {
            const productIndex = wishlist.wishlistItems.findIndex(
                (item) => item.product.toString() === productId
            );

            if (productIndex > -1) {
                wishlist.wishlistItems.splice(productIndex, 1);
                await wishlist.save();
                return res.json(
                    new ApiResponse(200, wishlist, "Product removed from wishlist")
                );
            } else {
                wishlist.wishlistItems.push({ product: productId });
                await wishlist.save();
                return res.json(
                    new ApiResponse(200, wishlist, "Product added to wishlist successfully")
                );
            }
        } else {
            const newWishlist = new Wishlist({
                customer: customerId,
                wishlistItems: [{ product: productId }],
            });
            await newWishlist.save();

            return res.json(
                new ApiResponse(200, newWishlist, "Wishlist created and product added")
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
    const { customerId, productId, packQuentity, unitsQuantity, totalQuantity } = req.body;

    try {
        const wishlist = await Wishlist.findOne({ customer: customerId });

        if (!wishlist) {
            throw new ApiError(404, "Wishlist not found");
        }

        // Check if product already exists in wishlist
        const wishlistItem = wishlist.wishlistItems.find(
            (item) => item.product.toString() === productId
        );

        if (wishlistItem) {
            // Update existing product quantities
            wishlistItem.packQuentity = packQuentity;
            wishlistItem.unitsQuantity = unitsQuantity;
            wishlistItem.totalQuantity = totalQuantity;

            await wishlist.save();
            return res.json(
                new ApiResponse(200, wishlist, "Product quantity updated in wishlist successfully")
            );
        } else {
            // Add new product to wishlist
            wishlist.wishlistItems.push({
                product: productId,
                packQuentity,
                unitsQuantity,
                totalQuantity,
            });

            await wishlist.save();
            return res.json(
                new ApiResponse(200, wishlist, "Product added to wishlist successfully")
            );
        }
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const removeFromWishlist = async (req, res) => {
    const { customerId, productId } = req.body;
    try {
        const wishlist = await Wishlist.findOne({ customer: customerId });

        if (!wishlist) {
            throw new ApiError(404, "Wishlist not found");
        }
        const updatedWishlist = await Wishlist.findOneAndUpdate(
            { customer: customerId },
            { $pull: { wishlistItems: { product: new mongoose.Types.ObjectId(productId) } } },
            { new: true }
        ).populate("wishlistItems.product");

        if (!updatedWishlist) {
            throw new ApiError(404, "Product not found in wishlist");
        }
        return res.json(new ApiResponse(200, updatedWishlist, "Product removed from wishlist successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const removeAllFromWishlist = async (req, res) => {
    const { customerId } = req.body;
    try {
        const wishlist = await Wishlist.findOneAndDelete({ usecustomer: customerId });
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
        const wishlist = await Wishlist.findOne({ customer: id }).populate('wishlistItems.product')
            .populate({
                path: 'wishlistItems.product',
                populate: [
                    { path: 'typesOfPacks', model: 'PacksType', select: 'name quantity _id' }
                ]
            })

        if (!wishlist) {
           return res.json(new ApiResponse(404, [], "Wishlist not found"));
        }

        const productsWithImageUrls = await Promise.all(
            wishlist.wishlistItems.map(async (p) => {
                const obj = p.toObject();


                const sku1Images = p.product.images.filter(img => img.includes("_1"));

                if (sku1Images.length > 0) {
                    obj.product.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${sku1Images[0]}`
                } else {
                    obj.images = [];
                }
                return obj;
            })
        );

        return res.json(new ApiResponse(200, productsWithImageUrls, "Wishlist found successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

export { addToWishlist, removeFromWishlist, removeAllFromWishlist, getWishlistByCustomerId, updateWishlistItems };