import Cart from "../models/Cart.schema.js";
import ApiError from "../utils/apiError.js";
import ApiResponse from "../utils/apiResponse.js";
import Brand from "../models/brand.schema.js";

const addToCart = async (req, res) => {
    const { productId, quantity, customerId, packQuentity, unitsQuantity, totalQuantity } = req.body;

    try {
        const cart = await Cart.findOne({ customer: customerId });
        if (!cart) {
            const newCart = new Cart({
                customer: customerId,
                cartItems: [
                    {
                        product: productId,
                        quantity,
                        packQuentity,
                        unitsQuantity,
                        totalQuantity
                    }
                ]
            });

            await newCart.save();
            return res.json(new ApiResponse(200, newCart, "Product added to cart successfully"));
        } else {
            const cartItem = cart.cartItems.find(item => item.product.toString() === productId);
            if (cartItem) {
                cartItem.quantity += quantity;
                cartItem.packQuentity = packQuentity;
                cartItem.unitsQuantity = unitsQuantity;
                cartItem.totalQuantity = totalQuantity;
                await cart.save();
                return res.json(new ApiResponse(200, cart, "Product quantity updated in cart successfully"));
            } else {
                cart.cartItems.push({ product: productId, quantity, packQuentity, unitsQuantity, totalQuantity });
                await cart.save();
                return res.json(new ApiResponse(200, cart, "Product added to cart successfully"));
            }
        }
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const removeFromCart = async (req, res) => {
    const { customerId, productId } = req.params;

    console.log("Cart ID:", customerId);
    console.log("Product ID to remove:", productId);
    try {
        const cart = await Cart.findOne({customer: customerId});
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }
        const updatedCart = await Cart.findOneAndUpdate({customer: customerId}, { $pull: { cartItems: { product: productId } } }, { new: true });
        if (!updatedCart) {
            throw new ApiError(404, "Product not found in cart");
        }
        return res.json(new ApiResponse(200, updatedCart, "Product removed from cart successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const updateQuantityInCart = async (req, res) => {
    const { productId, quantity, customerId } = req.body;
    try {
        const cart = await Cart.findOne({ customer: customerId });
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }
        const cartItem = cart.cartItems.find(item => item.product.toString() === productId);
        if (!cartItem) {
            throw new ApiError(404, "Product not found in cart");
        }
        cartItem.quantity = quantity;
        await cart.save();
        return res.json(new ApiResponse(200, cart, "Product quantity updated in cart successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const clearCart = async (req, res) => {
    const { customerId } = req.params;

    console.log("Customer ID:", customerId); 
    try {
        const cart = await Cart.findOneAndDelete({ customer: customerId });
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }
        return res.json(new ApiResponse(200, cart, "Cart cleared successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getCartByCustomerId = async (req, res) => {
    const { customerId } = req.params;
    try {
        const cart = await Cart.findOne({ customer: customerId })
            .populate({
                path: 'cartItems.product',
                populate: [
                    { path: 'commerceCategoriesOne', model: 'Brand', select: 'name slug _id' },
                    { path: 'commerceCategoriesTwo', model: 'Category', select: 'name slug _id' },
                    { path: 'commerceCategoriesThree', model: 'SubCategory', select: 'name slug _id' },
                    { path: 'commerceCategoriesFour', model: 'SubCategoryTwo', select: 'name slug _id' },
                    { path: 'typesOfPacks', model: 'PacksType', select: 'name quantity _id' }
                ]
            })

        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }

        const productsWithImageUrls = await Promise.all(
            cart.cartItems.map(async (p) => {
                const obj = p.toObject();

                if (Array.isArray(p.product.images)) {
                    const sku1Images = p.product.images.filter(img => img.includes("_1"));
                    if (sku1Images.length > 0) {
                        obj.product.images = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${sku1Images[0]}`;
                    } else {
                        obj.product.images = [];
                    }
                }

                return obj;
            })
        );

        return res.json(new ApiResponse(200, productsWithImageUrls, "Cart retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


export { addToCart, removeFromCart, updateQuantityInCart, clearCart, getCartByCustomerId };




