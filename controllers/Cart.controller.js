import Cart from "../models/Cart.schema";

const addToCart = async (req, res) => {
    const { productId, quantity, customerId } = req.body;

    try {
        const cart = await Cart.findOne({ customer: customerId });
        if (!cart) {
            const newCart = new Cart({ customer: customerId, cartItems: [{ product: productId, quantity }] });
            await newCart.save();
            return res.json(new ApiResponse(200, newCart, "Product added to cart successfully"));
        } else {
            const cartItem = cart.cartItems.find(item => item.product.toString() === productId);
            if (cartItem) {
                cartItem.quantity += quantity;
                await cart.save();
                return res.json(new ApiResponse(200, cart, "Product quantity updated in cart successfully"));
            } else {
                cart.cartItems.push({ product: productId, quantity });
                await cart.save();
                return res.json(new ApiResponse(200, cart, "Product added to cart successfully"));
            }
        }
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const removeFromCart = async (req, res) => {
    const { productId, customerId } = req.body;
    try {
        const cart = await Cart.findOne({ customer: customerId });
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }
        const updatedCart = await Cart.findOneAndUpdate({ customer: customerId }, { $pull: { cartItems: { product: productId } } }, { new: true });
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
    const { customerId } = req.body;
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
            .populate('cartItems.product');
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }
        return res.json(new ApiResponse(200, cart, "Cart retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};