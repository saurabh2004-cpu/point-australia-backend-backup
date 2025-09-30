import Wishlist from "../models/Wishlist.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";

const addToWishlist = async (req, res) => {
    const { customerId, productId } = req.body;
    try {
        const wishlist = await Wishlist.findOne({ usecustomer: customerId });

        if (wishlist) {
            wishlist.wishlistItems.push({ product: productId });
            await wishlist.save();
            return res.json(new ApiResponse(200, wishlist, "Product added to wishlist successfully"));
        } else {
            const newWishlist = new Wishlist({ usecustomer: customerId, wishlistItems: [{ product: productId }] });
            await newWishlist.save();
            return res.json(new ApiResponse(200, newWishlist, "Product added to wishlist successfully"));
        }
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const removeFromWishlist = async (req, res) => {
    const { customerId, productId } = req.body;
    try {
        const wishlist = await Wishlist.findOne({ usecustomer: customerId });
        if (!wishlist) {
            throw new ApiError(404, "Wishlist not found");
        }
        const updatedWishlist = await Wishlist.findOneAndUpdate({ usecustomer: customerId }, { $pull: { wishlistItems: { product: productId } } }, { new: true });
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
    const { customerId } = req.params;
    try {
        const wishlist = await Wishlist.findOne({ usecustomer: customerId });
        if (!wishlist) {
            throw new ApiError(404, "Wishlist not found");
        }
        return res.json(new ApiResponse(200, wishlist, "Wishlist found successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}