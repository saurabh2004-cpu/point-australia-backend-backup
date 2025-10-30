import Cart from "../models/Cart.schema.js";
import ApiError from "../utils/apiError.js";
import ApiResponse from "../utils/apiResponse.js";
import Product from "../models/products.schema.js";

const addToCart = async (req, res) => {
    const { productId, quantity, customerId, packQuentity, unitsQuantity, totalQuantity, packType, amount, discountType, discountPercentages } = req.body;

    console.log("req.body", req.body);

    try {
        let cart = await Cart.findOne({ customer: customerId });

        if (!cart) {
            // Create new cart
            const newCart = new Cart({
                customer: customerId,
                cartItems: [
                    {
                        product: productId,
                        quantity,
                        packQuentity,
                        unitsQuantity,
                        totalQuantity,
                        packType,
                        amount,
                        discountType,
                        discountPercentages
                    }
                ]
            });

            await newCart.save();

            // Populate product details before returning
            await newCart.populate('cartItems.product');

            return res.json(new ApiResponse(200, newCart, "Product added to cart successfully"));
        } else {
            // Check if product already exists in cart
            const cartItem = cart.cartItems.find(item => item.product.toString() === productId);

            if (cartItem) {
                // Update existing cart item
                cartItem.quantity += quantity;
                cartItem.packQuentity = packQuentity;
                cartItem.unitsQuantity = unitsQuantity;
                cartItem.totalQuantity = totalQuantity;
                cartItem.packType = packType;
                cartItem.amount = amount;
                cartItem.discountType = discountType;
                cartItem.discountPercentages = discountPercentages;

                await cart.save();

                // Populate product details before returning
                await cart.populate('cartItems.product');

                return res.json(new ApiResponse(200, cart, "Product quantity updated in cart successfully"));
            } else {
                // Add new item to existing cart
                cart.cartItems.push({
                    product: productId,
                    quantity,
                    packQuentity,
                    unitsQuantity,
                    totalQuantity,
                    packType,
                    amount,
                    discountType,
                    discountPercentages
                });

                await cart.save();

                // Populate product details before returning
                await cart.populate('cartItems.product');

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
            return res.json(new ApiResponse(404, [], "Cart not found"));
        }

        console.log("customers cart ", cart)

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

const removeOutOfStockItems = async (req, res) => {
    try {
        const { customerId } = req.params;

        if (!customerId) {
            return res.status(400).json({
                statusCode: 400,
                message: "Customer ID is required"
            });
        }

        const cart = await Cart.findOne({ customer: customerId });

        if (!cart) {
            return res.status(404).json({
                statusCode: 404,
                message: "Cart not found"
            });
        }

        const itemsBeforeRemoval = cart.cartItems.length;
        const outOfStockProducts = [];
        const itemsToKeep = [];

        // Check each cart item's product stock level in real-time
        for (const item of cart.cartItems) {
            const product = await Product.findById(item.product).select('stockLevel ProductName sku');

            if (product && product.stockLevel > 0) {
                itemsToKeep.push(item);
            } else {
                outOfStockProducts.push({
                    productId: item.product,
                    productName: product?.ProductName || 'Unknown',
                    sku: product?.sku || 'N/A'
                });
            }
        }

        cart.cartItems = itemsToKeep;
        const removedCount = itemsBeforeRemoval - itemsToKeep.length;

        await cart.save();

        return res.status(200).json({
            statusCode: 200,
            message: `Successfully removed ${removedCount} out-of-stock item(s) from cart`,
            data: {
                _id: cart._id,
                customer: cart.customer,
                cartItems: cart.cartItems,
                removedCount,
                removedProducts: outOfStockProducts
            }
        });

    } catch (error) {
        console.error('Error removing out-of-stock items (realtime):', error);
        return res.status(500).json({
            statusCode: 500,
            message: "An error occurred while removing out-of-stock items",
            error: error.message
        });
    }
};

const getPaginatedCartByCustomerId = async (req, res) => {
    const { customerId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const skip = (page - 1) * limit;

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
            });

        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }

        // Get total items count
        const totalItems = cart.cartItems.length;
        const totalPages = Math.ceil(totalItems / limit);

        // Calculate total amount for ALL cart items (not just paginated ones)
        const totalAmount = cart.cartItems.reduce((sum, item) => {
            const itemTotal = item.packQuentity * item.unitsQuantity * item.amount;
            return sum + itemTotal;
        }, 0);

        // Calculate total tax for ALL cart items
        const totalTax = cart.cartItems.reduce((sum, item) => {
            if (!item.product.taxable || !item.product.taxPercentages) {
                return sum;
            }
            const itemSubtotal = item.packQuentity * item.unitsQuantity * item.product.eachPrice;
            return sum + ((itemSubtotal * item.product.taxPercentages) / 100);
        }, 0);

        // Calculate grand total (subtotal + tax)
        const grandTotal = totalAmount + totalTax;

        // Calculate total quantity for ALL cart items
        const totalQuantity = cart.cartItems.reduce((sum, item) => {
            return sum + (item.packQuentity * item.unitsQuantity);
        }, 0);

        // Paginate cart items
        const paginatedItems = cart.cartItems.slice(skip, skip + limit);

        // Process images for paginated items
        const productsWithImageUrls = await Promise.all(
            paginatedItems.map(async (p) => {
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

        const responseData = {
            items: productsWithImageUrls,
            totals: {
                subtotal: totalAmount,
                tax: totalTax,
                grandTotal: grandTotal,
                totalQuantity: totalQuantity,
                totalItems: totalItems
            },
            pagination: {
                currentPage: page,
                totalPages: totalPages,
                totalItems: totalItems,
                hasNext: page < totalPages,
                hasPrev: page > 1
            }
        };

        return res.json(new ApiResponse(200, responseData, "Cart retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};



const getAllUsersWithCartItems = async (req, res) => {
    try {
        // Find all carts that have items and populate customer details
        const cartsWithItems = await Cart.find({
            'cartItems.0': { $exists: true } // This ensures cartItems array is not empty
        })
            .populate({
                path: 'customer',
            })
            .lean()
            .sort({ createdAt: -1 });

        // Extract users from carts and format the response
        const usersWithCartItems = cartsWithItems.map(cart => {
            return {
                user: cart.customer,
                cartId: cart._id,
                totalCartItems: cart.cartItems.length,
                cartItems: cart.cartItems.map(item => ({
                    productId: item.product,
                    packQuantity: item.packQuentity,
                    packType: item.packType,
                    unitsQuantity: item.unitsQuantity,
                    totalQuantity: item.totalQuantity
                }))
            };
        });

        // Filter out any carts where customer population failed (null customers)
        const validUsersWithCartItems = usersWithCartItems.filter(item => item.user !== null);

        return res.json(new ApiResponse(
            200,
            {
                users: validUsersWithCartItems,
                totalUsers: validUsersWithCartItems.length,
                totalCarts: cartsWithItems.length
            },
            "All users with cart items retrieved successfully"
        ));

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


export {
    addToCart,
    removeFromCart,
    updateQuantityInCart,
    clearCart,
    getCartByCustomerId,
    removeOutOfStockItems,
    getPaginatedCartByCustomerId,
    getAllUsersWithCartItems
};




