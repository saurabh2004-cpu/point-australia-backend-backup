import Cart from "../models/Cart.schema.js";
import ApiError from "../utils/apiError.js";
import ApiResponse from "../utils/apiResponse.js";
import Product from "../models/products.schema.js";
import mongoose from "mongoose";
import MinimumOrderValue from "../models/minimumOrderValue.schema.js";

async function addAllInStockProductsToCart(customerId = 'CUS000016') {
    // 1️⃣ Find all products that are in stock
    const inStockProducts = await Product.find({ stockLevel: { $gt: 0 } })
        .limit(400)
        .populate("typesOfPacks") // to get pack quantity
        .lean();

    if (!inStockProducts.length) {
        console.log("⚠️ No products in stock.");
        return null;
    }

    // 2️⃣ Build cart items
    const cartItems = inStockProducts.map((product) => {
        // Pick the first pack type (if any)
        const firstPack =
            product.typesOfPacks && product.typesOfPacks.length > 0
                ? product.typesOfPacks[0]
                : null;

        const unitsQuantity = 1; // always 1

        return {
            product: product._id,
            productGroup: null,
            packQuentity: 1,
            packType: firstPack ? firstPack._id.toString() : "default",
            unitsQuantity,
            totalQuantity: 1, // 
            amount: product.eachPrice > 0 ? product.eachPrice : 1,
            discountType: null,
            discountPercentages: 0,
        };
    });

    // 3️⃣ Find or create the cart
    let cart = await Cart.findOne({ customer: customerId });

    if (!cart) {
        cart = new Cart({
            customer: new mongoose.Types.ObjectId(customerId),
            cartItems,
        });
    } else {
        // avoid adding duplicates
        const existingIds = new Set(cart.cartItems.map((i) => i.product.toString()));
        const newItems = cartItems.filter(
            (i) => !existingIds.has(i.product.toString())
        );

        cart.cartItems.push(...newItems);
    }

    // 4️⃣ Save and return populated cart
    await cart.save();

    return await cart.populate({
        path: "cartItems.product",
        select: "ProductName eachPrice stockLevel typesOfPacks",
    });
}

const addToCart = async (req, res) => {
    const {
        productId,
        productGroupId,
        quantity,
        customerId,
        packQuentity,
        unitsQuantity,
        totalQuantity,
        packType,
        amount,
        discountType,
        discountPercentages,
        originalAmount
    } = req.body;


    // addAllInStockProductsToCart(customerId).then((cart) => {
    //     if (cart) {
    //         console.log("✅ All in-stock products added to cart:", cart);
    //     } else {
    //         console.log("⚠️ No in-stock products found.");
    //     }
    // });


    try {
        // Validate that either productId or productGroupId is provided, but not both
        if (!productId && !productGroupId) {
            throw new ApiError(400, "Either productId or productGroupId is required");
        }

        if (productId && productGroupId) {
            throw new ApiError(400, "Cannot provide both productId and productGroupId");
        }

        let cart = await Cart.findOne({ customer: customerId });

        if (!cart) {
            // Create new cart
            const newCart = new Cart({
                customer: customerId,
                cartItems: [
                    {
                        product: productId || null,
                        productGroup: productGroupId || null,
                        quantity: quantity || 1,
                        packQuentity,
                        unitsQuantity,
                        totalQuantity,
                        packType,
                        amount,
                        discountType: discountType || "",
                        discountPercentages: discountPercentages || 0,
                        originalAmount: originalAmount || 0
                    }
                ]
            });

            await newCart.save();

            // Populate both product and product group details before returning
            await newCart.populate([
                { path: 'cartItems.product', model: 'Product' },
                { path: 'cartItems.productGroup', model: 'ProductGroup' }
            ]);

            return res.json(new ApiResponse(200, newCart, "Item added to cart successfully"));
        } else {
            // Check if item already exists in cart based on productId OR productGroupId
            const cartItem = cart.cartItems.find(item => {
                if (productId) {
                    return item.product && item.product.toString() === productId;
                } else if (productGroupId) {
                    return item.productGroup && item.productGroup.toString() === productGroupId;
                }
                return false;
            });

            if (cartItem) {
                // Update existing cart item
                cartItem.quantity += (quantity || 1);
                cartItem.packQuentity = packQuentity;
                cartItem.unitsQuantity = unitsQuantity;
                cartItem.totalQuantity = totalQuantity;
                cartItem.packType = packType;
                cartItem.amount = amount;
                cartItem.discountType = discountType || "";
                cartItem.discountPercentages = discountPercentages || 0;

                await cart.save();

                // Populate both product and product group details before returning
                await cart.populate([
                    { path: 'cartItems.product', model: 'Product' },
                    { path: 'cartItems.productGroup', model: 'ProductGroup' }
                ]);

                return res.json(new ApiResponse(200, cart, "Item quantity updated in cart successfully"));
            } else {
                // Add new item to existing cart
                cart.cartItems.push({
                    product: productId || null,
                    productGroup: productGroupId || null,
                    quantity: quantity || 1,
                    packQuentity,
                    unitsQuantity,
                    totalQuantity,
                    packType,
                    amount,
                    discountType: discountType || "",
                    discountPercentages: discountPercentages || 0
                });

                await cart.save();

                // Populate both product and product group details before returning
                await cart.populate([
                    { path: 'cartItems.product', model: 'Product' },
                    { path: 'cartItems.productGroup', model: 'ProductGroup' }
                ]);

                return res.json(new ApiResponse(200, cart, "Item added to cart successfully"));
            }
        }
    } catch (error) {
        console.error("Error adding to cart:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const removeFromCart = async (req, res) => {
    const { customerId } = req.params;
    const { productId, productGroupId } = req.body;

    console.log("Customer ID:", customerId);
    console.log("Product ID to remove:", productId);
    console.log("Product Group ID to remove:", productGroupId);

    try {
        // Validate that either productId or productGroupId is provided, but not both
        if (!productId && !productGroupId) {
            throw new ApiError(400, "Either productId or productGroupId is required");
        }

        if (productId && productGroupId) {
            throw new ApiError(400, "Cannot provide both productId and productGroupId");
        }

        const cart = await Cart.findOne({ customer: customerId });
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }

        let updateQuery;
        if (productId) {
            updateQuery = { $pull: { cartItems: { product: productId } } };
        } else {
            updateQuery = { $pull: { cartItems: { productGroup: productGroupId } } };
        }

        const updatedCart = await Cart.findOneAndUpdate(
            { customer: customerId },
            updateQuery,
            { new: true }
        ).populate([
            { path: 'cartItems.product', model: 'Product' },
            { path: 'cartItems.productGroup', model: 'ProductGroup' }
        ]);

        console.log("updated cart", updatedCart)

        if (!updatedCart) {
            throw new ApiError(404, "Item not found in cart");
        }

        return res.json(new ApiResponse(200, updatedCart, "Item removed from cart successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const removeMultipleFromCart = async (req, res) => {
    const { customerId } = req.params;
    const { itemsToRemove } = req.body; // Array of { productId or productGroupId }

    console.log("Customer ID:", customerId);
    console.log("Items to remove:", itemsToRemove);

    try {
        if (!itemsToRemove || !Array.isArray(itemsToRemove) || itemsToRemove.length === 0) {
            throw new ApiError(400, "itemsToRemove array is required");
        }

        const cart = await Cart.findOne({ customer: customerId });
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }

        // Build the pull conditions for all items
        const pullConditions = itemsToRemove.map(item => {
            if (item.productId) {
                return { product: item.productId };
            } else if (item.productGroupId) {
                return { productGroup: item.productGroupId };
            }
            return null;
        }).filter(condition => condition !== null);

        if (pullConditions.length === 0) {
            throw new ApiError(400, "No valid items to remove");
        }

        // Remove all items at once
        const updatedCart = await Cart.findOneAndUpdate(
            { customer: customerId },
            { $pull: { cartItems: { $or: pullConditions } } },
            { new: true }
        ).populate([
            { path: 'cartItems.product', model: 'Product' },
            { path: 'cartItems.productGroup', model: 'ProductGroup' }
        ]);

        console.log("Updated cart after bulk removal:", updatedCart);

        return res.json(new ApiResponse(200, updatedCart, "Items removed from cart successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const updateQuantityInCart = async (req, res) => {
    const { productId, productGroupId, quantity, customerId } = req.body;

    try {
        // Validate that either productId or productGroupId is provided, but not both
        if (!productId && !productGroupId) {
            throw new ApiError(400, "Either productId or productGroupId is required");
        }

        if (productId && productGroupId) {
            throw new ApiError(400, "Cannot provide both productId and productGroupId");
        }

        const cart = await Cart.findOne({ customer: customerId });
        if (!cart) {
            throw new ApiError(404, "Cart not found");
        }

        const cartItem = cart.cartItems.find(item => {
            if (productId) {
                return item.product && item.product.toString() === productId;
            } else {
                return item.productGroup && item.productGroup.toString() === productGroupId;
            }
        });

        if (!cartItem) {
            throw new ApiError(404, "Item not found in cart");
        }

        cartItem.quantity = quantity;
        await cart.save();

        // Populate both product and product group details before returning
        await cart.populate([
            { path: 'cartItems.product', model: 'Product' },
            { path: 'cartItems.productGroup', model: 'ProductGroup' }
        ]);

        return res.json(new ApiResponse(200, cart, "Item quantity updated in cart successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const clearCart = async (req, res) => {
    const { customerId } = req.params;

    console.log("Customer ID:", customerId);
    try {
        // Instead of deleting the cart, clear the cartItems array
        const cart = await Cart.findOneAndUpdate(
            { customer: customerId },
            { $set: { cartItems: [] } },
            { new: true }
        );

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
            .populate([
                {
                    path: 'customer',
                    model: 'User',
                },
                {
                    path: 'cartItems.product',
                    model: 'Product',
                    populate: [
                        { path: 'commerceCategoriesOne', model: 'Brand', select: 'name slug _id' },
                        { path: 'commerceCategoriesTwo', model: 'Category', select: 'name slug _id' },
                        { path: 'commerceCategoriesThree', model: 'SubCategory', select: 'name slug _id' },
                        { path: 'commerceCategoriesFour', model: 'SubCategoryTwo', select: 'name slug _id' },
                        { path: 'typesOfPacks', model: 'PacksType', select: 'name quantity _id' }
                    ]
                },
                {
                    path: 'cartItems.productGroup',
                    model: 'ProductGroup',
                    populate: [
                        { path: 'commerceCategoriesOne', model: 'Brand', select: 'name slug _id' },
                        { path: 'commerceCategoriesTwo', model: 'Category', select: 'name slug _id' },
                        { path: 'commerceCategoriesThree', model: 'SubCategory', select: 'name slug _id' },
                        { path: 'commerceCategoriesFour', model: 'SubCategoryTwo', select: 'name slug _id' },
                        {
                            path: 'products.product',
                            model: 'Product',
                            select: 'sku ProductName eachPrice stockLevel images type primaryUnitsType sellingUOMUnit taxable taxPercentages'
                        }
                    ]
                }
            ]);

        if (!cart) {
            return res.json(new ApiResponse(200, {
                items: [],
                totals: {},
                brandWiseTotals: {}
            }, "Cart is empty"));
        }

        // Sort cartItems by addedAt in descending order (newest first)
        const sortedCartItems = [...cart.cartItems].sort((a, b) => {
            return new Date(b.addedAt) - new Date(a.addedAt);
        });

        // Calculate totals for ALL cart items and brand-wise totals
        let totalAmount = 0;
        let totalTax = 0;
        let totalQuantity = 0;
        const brandWiseTotals = {};

        sortedCartItems.forEach(item => {
            const itemQuantity = item.packQuentity * item.unitsQuantity;
            const itemSubtotal = itemQuantity * item.amount;

            totalAmount += itemSubtotal;
            totalQuantity += itemQuantity;

            // Determine brand information
            let brand = null;
            let brandId = null;
            let brandName = "Unknown Brand";

            // For products
            if (item.product && item.product._id) {
                if (item.product.commerceCategoriesOne && item.product.commerceCategoriesOne._id) {
                    brand = item.product.commerceCategoriesOne;
                    brandId = brand._id.toString();
                    brandName = brand.name || "Unknown Brand";
                }

                // Calculate tax for products
                if (item.product.taxable && item.product.taxPercentages) {
                    const productSubtotal = itemQuantity * item.amount;
                    totalTax += (productSubtotal * item.product.taxPercentages) / 100;
                }
            }
            // For product groups
            else if (item.productGroup && item.productGroup._id) {
                if (item.productGroup.commerceCategoriesOne && item.productGroup.commerceCategoriesOne._id) {
                    brand = item.productGroup.commerceCategoriesOne;
                    brandId = brand._id.toString();
                    brandName = brand.name || "Unknown Brand";
                }

                // Calculate tax for product groups
                if (item.productGroup.taxable && item.productGroup.taxPercentages) {
                    const productGroupSubtotal = itemQuantity * item.amount;
                    totalTax += (productGroupSubtotal * item.productGroup.taxPercentages) / 100;
                }
            }

            // Initialize brand in brandWiseTotals if not exists
            if (!brandWiseTotals[brandId]) {
                brandWiseTotals[brandId] = {
                    brandId: brandId,
                    brandName: brandName,
                    totalAmount: 0,
                    totalQuantity: 0,
                    totalItems: 0
                };
            }

            // Update brand-wise totals
            brandWiseTotals[brandId].totalAmount += itemSubtotal;
            brandWiseTotals[brandId].totalQuantity += itemQuantity;
            brandWiseTotals[brandId].totalItems += 1;
        });

        const grandTotal = totalAmount + totalTax;

        // Convert brandWiseTotals object to array for easier consumption
        const brandWiseTotalsArray = Object.values(brandWiseTotals).map(brand => ({
            ...brand,
            totalAmount: parseFloat(brand.totalAmount.toFixed(2))
        }));

        // Process cart items with safe image handling
        const processedItems = await Promise.all(
            sortedCartItems.map(async (item) => {
                const itemObj = item.toObject();

                // Process product images
                if (item.product && item.product._id) {
                    const product = item.product;

                    // Safe image processing for products
                    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                        const sku1Images = product.images.filter(img => img && img.includes("_1"));
                        if (sku1Images.length > 0) {
                            itemObj.product.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
                        } else {
                            itemObj.product.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
                        }
                    } else {
                        itemObj.product.images = null;
                    }
                }

                // Process product group images
                if (item.productGroup && item.productGroup._id) {
                    const productGroup = item.productGroup;

                    // Process product group thumbnail
                    if (productGroup.thumbnail) {
                        itemObj.productGroup.thumbnail = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${productGroup.thumbnail}`;
                    } else {
                        itemObj.productGroup.thumbnail = null;
                    }

                    // Process product group images array
                    if (productGroup.images && Array.isArray(productGroup.images) && productGroup.images.length > 0) {
                        itemObj.productGroup.images = productGroup.images.map(img =>
                            `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                        );
                    } else {
                        itemObj.productGroup.images = [];
                    }

                    // Process images for products within the product group
                    if (productGroup.products && Array.isArray(productGroup.products)) {
                        itemObj.productGroup.products = productGroup.products.map(product => {
                            const productObj = { ...product.toObject ? product.toObject() : product };

                            // Safe image processing for products in group
                            if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                                const sku1Images = product.images.filter(img => img && img.includes("_1"));
                                if (sku1Images.length > 0) {
                                    productObj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
                                } else {
                                    productObj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
                                }
                            } else {
                                productObj.images = null;
                            }

                            return productObj;
                        });
                    }
                }

                return itemObj;
            })
        );

        const responseData = {
            items: processedItems,
            totals: {
                subtotal: parseFloat(totalAmount.toFixed(2)),
                tax: parseFloat(totalTax.toFixed(2)),
                grandTotal: parseFloat(grandTotal.toFixed(2)),
                totalQuantity: totalQuantity,
                totalItems: sortedCartItems.length,
            },
            customer: cart.customer,
            brandWiseTotals: brandWiseTotalsArray
        };

        return res.json(new ApiResponse(200, responseData, "Cart retrieved successfully"));
    } catch (error) {
        console.error("Error fetching cart:", error);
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

        const cart = await Cart.findOne({ customer: customerId })
            .populate([
                { path: 'cartItems.product', model: 'Product' },
                { path: 'cartItems.productGroup', model: 'ProductGroup' }
            ]);

        if (!cart) {
            return res.status(404).json({
                statusCode: 404,
                message: "Cart not found"
            });
        }

        const itemsBeforeRemoval = cart.cartItems.length;
        const outOfStockItems = [];
        const itemsToKeep = [];

        // Check each cart item's stock level in real-time
        for (const item of cart.cartItems) {
            let isInStock = false;

            if (item.product && item.product._id) {
                // Check individual product stock
                const product = await Product.findById(item.product._id).select('stockLevel ProductName sku');
                if (product && product.stockLevel > 0) {
                    isInStock = true;
                } else {
                    outOfStockItems.push({
                        itemId: item.product._id,
                        name: product?.ProductName || 'Unknown Product',
                        sku: product?.sku || 'N/A',
                        type: 'product'
                    });
                }
            } else if (item.productGroup && item.productGroup._id) {
                // Check product group stock (minimum stock of all products in group)
                const productGroup = await ProductGroup.findById(item.productGroup._id)
                    .populate('products', 'stockLevel ProductName sku');

                if (productGroup && productGroup.products && productGroup.products.length > 0) {
                    const minStock = Math.min(...productGroup.products.map(p => p.stockLevel || 0));
                    if (minStock > 0) {
                        isInStock = true;
                    } else {
                        outOfStockItems.push({
                            itemId: item.productGroup._id,
                            name: productGroup?.name || 'Unknown Product Group',
                            sku: productGroup?.slug || 'N/A',
                            type: 'productGroup'
                        });
                    }
                } else {
                    outOfStockItems.push({
                        itemId: item.productGroup._id,
                        name: productGroup?.name || 'Unknown Product Group',
                        sku: productGroup?.slug || 'N/A',
                        type: 'productGroup'
                    });
                }
            }

            if (isInStock) {
                itemsToKeep.push(item);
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
                removedItems: outOfStockItems
            }
        });

    } catch (error) {
        console.error('Error removing out-of-stock items:', error);
        return res.status(500).json({
            statusCode: 500,
            message: "An error occurred while removing out-of-stock items",
            error: error.message
        });
    }
};

// const getPaginatedCartByCustomerId = async (req, res) => {
//     const { customerId } = req.params;
//     const page = parseInt(req.query.page) || 1;
//     const limit = parseInt(req.query.limit) || 5;
//     const skip = (page - 1) * limit;

//     try {
//         const cart = await Cart.findOne({ customer: customerId })
//             .populate([
//                 {
//                     path: 'cartItems.product',
//                     model: 'Product',
//                     populate: [
//                         { path: 'commerceCategoriesOne', model: 'Brand', select: 'name slug _id' },
//                         { path: 'commerceCategoriesTwo', model: 'Category', select: 'name slug _id' },
//                         { path: 'commerceCategoriesThree', model: 'SubCategory', select: 'name slug _id' },
//                         { path: 'commerceCategoriesFour', model: 'SubCategoryTwo', select: 'name slug _id' },
//                         { path: 'typesOfPacks', model: 'PacksType', select: 'name quantity _id' }
//                     ]
//                 },
//                 {
//                     path: 'cartItems.productGroup',
//                     model: 'ProductGroup',
//                     populate: [
//                         { path: 'commerceCategoriesOne', model: 'Brand', select: 'name slug _id' },
//                         { path: 'commerceCategoriesTwo', model: 'Category', select: 'name slug _id' },
//                         { path: 'commerceCategoriesThree', model: 'SubCategory', select: 'name slug _id' },
//                         { path: 'commerceCategoriesFour', model: 'SubCategoryTwo', select: 'name slug _id' },
//                         {
//                             path: 'products.product',
//                             model: 'Product',
//                             select: 'sku ProductName eachPrice stockLevel images type primaryUnitsType sellingUOMUnit taxable taxPercentages'
//                         }
//                     ]
//                 }
//             ]);

//         if (!cart) {
//             return res.json(new ApiResponse(200, {
//                 items: [],
//                 totals: {},
//                 brandWiseTotals: {},
//                 pagination: {}
//             }, "Cart is empty"));
//         }

//         // Get cart items count (number of distinct items in cart)
//         const cartItemsCount = cart.cartItems.length;
//         const totalPages = Math.ceil(cartItemsCount / limit);

//         // Use cart items as they are (no sorting applied)
//         const cartItems = cart.cartItems;

//         // Calculate totals for ALL cart items and brand-wise totals
//         let totalAmount = 0;
//         let totalTax = 0;
//         let totalQuantity = 0; // This will be the sum of (packQuantity * unitsQuantity) for all items
//         const brandWiseTotals = {};

//         cartItems.forEach(item => {
//             const itemQuantity = item.packQuentity * item.unitsQuantity;
//             const itemSubtotal = itemQuantity * item.amount;

//             totalAmount += itemSubtotal;
//             totalQuantity += itemQuantity; // This is the correct total quantity calculation

//             // Determine brand information
//             let brand = null;
//             let brandId = null;
//             let brandName = "Unknown Brand";

//             // For products
//             if (item.product && item.product._id) {
//                 if (item.product.commerceCategoriesOne && item.product.commerceCategoriesOne._id) {
//                     brand = item.product.commerceCategoriesOne;
//                     brandId = brand._id.toString();
//                     brandName = brand.name || "Unknown Brand";
//                 }

//                 // Calculate tax for products
//                 if (item.product.taxable && item.product.taxPercentages) {
//                     const productSubtotal = itemQuantity * item.amount;
//                     totalTax += (productSubtotal * item.product.taxPercentages) / 100;
//                 }
//             }
//             // For product groups
//             else if (item.productGroup && item.productGroup._id) {
//                 if (item.productGroup.commerceCategoriesOne && item.productGroup.commerceCategoriesOne._id) {
//                     brand = item.productGroup.commerceCategoriesOne;
//                     brandId = brand._id.toString();
//                     brandName = brand.name || "Unknown Brand";
//                 }

//                 // Calculate tax for product groups
//                 if (item.productGroup.taxable && item.productGroup.taxPercentages) {
//                     const productGroupSubtotal = itemQuantity * item.amount;
//                     totalTax += (productGroupSubtotal * item.productGroup.taxPercentages) / 100;
//                 }
//             }

//             // Initialize brand in brandWiseTotals if not exists
//             if (!brandWiseTotals[brandId]) {
//                 brandWiseTotals[brandId] = {
//                     brandId: brandId,
//                     brandName: brandName,
//                     totalAmount: 0,
//                     totalQuantity: 0,
//                     totalItems: 0
//                 };
//             }

//             // Update brand-wise totals
//             brandWiseTotals[brandId].totalAmount += itemSubtotal;
//             brandWiseTotals[brandId].totalQuantity += itemQuantity;
//             brandWiseTotals[brandId].totalItems += 1; // This counts distinct items per brand
//         });

//         const grandTotal = totalAmount + totalTax;

//         // Convert brandWiseTotals object to array for easier consumption
//         const brandWiseTotalsArray = Object.values(brandWiseTotals).map(brand => ({
//             ...brand,
//             totalAmount: parseFloat(brand.totalAmount.toFixed(2))
//         }));

//         // Sort brandWiseTotalsArray by brand name alphabetically
//         brandWiseTotalsArray.sort((a, b) => a.brandName.localeCompare(b.brandName));

//         // Paginate cart items (no sorting applied)
//         const paginatedItems = cartItems.slice(skip, skip + limit);

//         // Process images for paginated items
//         const processedItems = await Promise.all(
//             paginatedItems.map(async (item) => {
//                 const itemObj = item.toObject();

//                 // Process product images
//                 if (item.product && item.product._id) {
//                     const product = item.product;
//                     if (product.images && Array.isArray(product.images) && product.images.length > 0) {
//                         const sku1Images = product.images.filter(img => img && img.includes("_1"));
//                         if (sku1Images.length > 0) {
//                             itemObj.product.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
//                         } else {
//                             itemObj.product.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
//                         }
//                     } else {
//                         itemObj.product.images = null;
//                     }
//                 }

//                 // Process product group images
//                 if (item.productGroup && item.productGroup._id) {
//                     const productGroup = item.productGroup;
//                     if (productGroup.thumbnail) {
//                         itemObj.productGroup.thumbnail = `https://${process.env.CLAUDE_FRONT_URL}/product-group-images/${productGroup.thumbnail}`;
//                     }
//                     if (productGroup.images && Array.isArray(productGroup.images) && productGroup.images.length > 0) {
//                         itemObj.productGroup.images = productGroup.images.map(img =>
//                             `https://${process.env.CLAUDE_FRONT_URL}/product-group-images/${img}`
//                         );
//                     }
//                 }

//                 return itemObj;
//             })
//         );

//         const responseData = {
//             items: processedItems,
//             totals: {
//                 subtotal: parseFloat(totalAmount.toFixed(2)),
//                 tax: parseFloat(totalTax.toFixed(2)),
//                 grandTotal: parseFloat(grandTotal.toFixed(2)),
//                 totalQuantity: totalQuantity, // This is the sum of (packQuantity * unitsQuantity) for all items
//                 totalItems: cartItemsCount // This is the count of distinct items in cart
//             },
//             brandWiseTotals: brandWiseTotalsArray,
//             pagination: {
//                 currentPage: page,
//                 totalPages: totalPages,
//                 totalItems: cartItemsCount, // Number of distinct cart items
//                 hasNext: page < totalPages,
//                 hasPrev: page > 1
//             }
//         };

//         return res.json(new ApiResponse(200, responseData, "Cart retrieved successfully"));
//     } catch (error) {
//         console.error("Error fetching paginated cart:", error);
//         throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
//     }
// };


const getPaginatedCartByCustomerId = async (req, res) => {
    const { customerId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 5;
    const skip = (page - 1) * limit;
    const sortOrder = req.query.sortOrder === 'asc' ? 1 : -1;

    try {
        const cart = await Cart.findOne({ customer: customerId })
            .populate([
                {
                    path: 'cartItems.product',
                    model: 'Product',
                    populate: [
                        { path: 'commerceCategoriesOne', model: 'Brand', select: 'name slug _id' },
                        { path: 'commerceCategoriesTwo', model: 'Category', select: 'name slug _id' },
                        { path: 'commerceCategoriesThree', model: 'SubCategory', select: 'name slug _id' },
                        { path: 'commerceCategoriesFour', model: 'SubCategoryTwo', select: 'name slug _id' },
                        { path: 'typesOfPacks', model: 'PacksType', select: 'name quantity _id' }
                    ]
                },
                {
                    path: 'cartItems.productGroup',
                    model: 'ProductGroup',
                    populate: [
                        { path: 'commerceCategoriesOne', model: 'Brand', select: 'name slug _id' },
                        { path: 'commerceCategoriesTwo', model: 'Category', select: 'name slug _id' },
                        { path: 'commerceCategoriesThree', model: 'SubCategory', select: 'name slug _id' },
                        { path: 'commerceCategoriesFour', model: 'SubCategoryTwo', select: 'name slug _id' },
                        {
                            path: 'products.product',
                            model: 'Product',
                            select: 'sku ProductName eachPrice stockLevel images type primaryUnitsType sellingUOMUnit taxable taxPercentages'
                        }
                    ]
                }
            ]);

        // console.log("car in paginated.cartItemss", cart)

        if (!cart) {
            return res.json(new ApiResponse(200, {
                items: [],
                totals: {},
                brandWiseTotals: {},
                pagination: {},
                outOfStockItems: [],
                stockExceededItems: [] // Add empty stockExceededItems array
            }, "Cart is empty"));
        }

        const sortedCartItems = cart.cartItems.sort((a, b) => {
            const dateA = new Date(a.addedAt || 0);
            const dateB = new Date(b.addedAt || 0);
            return sortOrder === 1 ? dateA - dateB : dateB - dateA;
        });

        // Get cart items count
        const cartItemsCount = sortedCartItems.length;
        const totalPages = Math.ceil(cartItemsCount / limit);

        // Use cart items as they are (no sorting applied)
        const cartItems = cart.cartItems;

        // Calculate totals for ALL cart items and brand-wise totals
        let totalAmount = 0;
        let totalTax = 0;
        let totalQuantity = 0;
        let shippingTax = 0;
        let shippingTaxApplied = false;
        let shippingTaxPercent = 0;
        const shippingRate = Number(req.user.defaultShippingRate || 0);
        const brandWiseTotals = {};
        const data = await MinimumOrderValue.findOne();
        const freeShippingAmount = data.freeShippingAmount || 0;


        // NEW: Identify out of stock items AND stock exceeded items
        const outOfStockItems = [];
        const stockExceededItems = [];

        cartItems.forEach(item => {

            // console.log("cart item amount =", item.amount);

            const itemQuantity = item.packQuentity * item.unitsQuantity;
            const itemSubtotal = itemQuantity * item.amount;

            totalAmount += itemSubtotal;
            totalQuantity += itemQuantity;

            // Initialize stock status variables
            let isOutOfStock = false;
            let isStockExceeded = false;
            let availableStock = 0;

            // Initialize brand variables for this item
            let brand = null;
            let brandId = null;
            let brandName = "Unknown Brand";

            // For products
            if (item.product && item.product._id) {
                availableStock = item.product.stockLevel || 0;

                // Check if item is out of stock
                if (availableStock <= 0) {
                    isOutOfStock = true;
                    outOfStockItems.push({
                        cartItemId: item._id,
                        productId: item.product._id,
                        productGroupId: null,
                        name: item.product.ProductName,
                        sku: item.product.sku,
                        orderedQuantity: itemQuantity,
                        availableStock: availableStock,
                        type: 'product'
                    });
                }
                // Check if ordered quantity exceeds available stock
                else if (itemQuantity > availableStock) {
                    isStockExceeded = true;
                    stockExceededItems.push({
                        cartItemId: item._id,
                        productId: item.product._id,
                        productGroupId: null,
                        name: item.product.ProductName,
                        sku: item.product.sku,
                        orderedQuantity: itemQuantity,
                        availableStock: availableStock,
                        type: 'product'
                    });
                }



                if (item.product.commerceCategoriesOne[0] && item.product.commerceCategoriesOne[0]._id) {
                    brand = item.product.commerceCategoriesOne[0];
                    brandId = brand._id.toString();
                    brandName = brand.name || "Unknown Brand";
                }



                // Calculate tax for products
                if (item.product.taxable && item.product.taxPercentages > 0) {
                    const productSubtotal = itemQuantity * item.amount;
                    totalTax += (productSubtotal * item.product.taxPercentages) / 100;

                    if (!shippingTaxApplied) {
                        shippingTaxPercent = item.product.taxPercentages;
                        shippingTaxApplied = true;
                    }
                }

            }
            // For product groups
            else if (item.productGroup && item.productGroup._id) {

                console.log("ittemm group", item)
                // For product groups, we need to check each product in the group
                let groupOutOfStock = false;
                let groupStockExceeded = false;
                let minStockInGroup = Infinity;

                if (item.productGroup.products && Array.isArray(item.productGroup.products)) {
                    item.productGroup.products.forEach(groupProduct => {
                        if (groupProduct.product && groupProduct.product.stockLevel !== undefined) {
                            const productStock = groupProduct.product.stockLevel || 0;
                            minStockInGroup = Math.min(minStockInGroup, productStock);

                            if (productStock <= 0) {
                                groupOutOfStock = true;
                            } else if (itemQuantity > productStock) {
                                groupStockExceeded = true;
                            }
                        }
                    });
                }

                availableStock = minStockInGroup === Infinity ? 0 : minStockInGroup;

                if (groupOutOfStock) {
                    isOutOfStock = true;
                    outOfStockItems.push({
                        cartItemId: item._id,
                        productId: null,
                        productGroupId: item.productGroup._id,
                        name: item.productGroup.name,
                        sku: item.productGroup.sku,
                        orderedQuantity: itemQuantity,
                        availableStock: availableStock,
                        type: 'product_group'
                    });
                } else if (groupStockExceeded) {
                    isStockExceeded = true;
                    stockExceededItems.push({
                        cartItemId: item._id,
                        productId: null,
                        productGroupId: item.productGroup._id,
                        name: item.productGroup.name,
                        sku: item.productGroup.sku,
                        orderedQuantity: itemQuantity,
                        availableStock: availableStock,
                        type: 'product_group'
                    });
                }

                if (item.productGroup.commerceCategoriesOne && item.productGroup.commerceCategoriesOne[0]._id) {
                    brand = item.productGroup.commerceCategoriesOne[0];
                    brandId = brand._id.toString();
                    brandName = brand.name || "Unknown Brand";
                }

                // Calculate tax for product groups
                if (item.productGroup.taxable && item.productGroup.taxPercentages > 0) {
                    const productGroupSubtotal = itemQuantity * item.amount;
                    totalTax += (productGroupSubtotal * item.productGroup.taxPercentages) / 100;

                    if (!shippingTaxApplied) {
                        shippingTaxPercent = item.productGroup.taxPercentages;
                        shippingTaxApplied = true;
                    }
                }

            }

            // Only add to totals if item is in stock AND doesn't exceed stock level
            if (!isOutOfStock && !isStockExceeded) {
                // Initialize brand in brandWiseTotals if not exists
                if (brandId && !brandWiseTotals[brandId]) {
                    brandWiseTotals[brandId] = {
                        brandId: brandId,
                        brandName: brandName,
                        totalAmount: 0,
                        totalQuantity: 0,
                        totalItems: 0
                    };
                }

                // Update brand-wise totals only if brandId exists
                if (brandId && brandWiseTotals[brandId]) {



                    brandWiseTotals[brandId].totalAmount += itemSubtotal;
                    brandWiseTotals[brandId].totalQuantity += itemQuantity;
                    brandWiseTotals[brandId].totalItems += 1;
                }
            }
        });

        if (shippingTaxApplied && shippingRate > 0 && !(totalAmount >= freeShippingAmount)) {
            shippingTax = (shippingRate * shippingTaxPercent) / 100;
            totalTax += shippingTax;
        }

        const grandTotal = totalAmount + totalTax;


        // Convert brandWiseTotals object to array
        const brandWiseTotalsArray = Object.values(brandWiseTotals).map(brand => ({
            ...brand,
            totalAmount: parseFloat(brand.totalAmount.toFixed(9))
        }));

        // Sort brandWiseTotalsArray by brand name alphabetically
        brandWiseTotalsArray.sort((a, b) => a.brandName.localeCompare(b.brandName));

        // Paginate cart items (no sorting applied)
        const paginatedItems = cartItems.slice(skip, skip + limit);

        // Process images for paginated items
        const processedItems = await Promise.all(
            paginatedItems.map(async (item) => {
                const itemObj = item.toObject();

                // Add stock information to each item for frontend use
                if (item.product && item.product._id) {
                    itemObj.availableStock = item.product.stockLevel || 0;
                    itemObj.orderedQuantity = item.packQuentity * item.unitsQuantity;
                    itemObj.isOutOfStock = (item.product.stockLevel || 0) <= 0;
                    itemObj.isStockExceeded = (item.packQuentity * item.unitsQuantity) > (item.product.stockLevel || 0);
                } else if (item.productGroup && item.productGroup._id) {
                    // For product groups, find the minimum stock level
                    let minStock = Infinity;
                    if (item.productGroup.products && Array.isArray(item.productGroup.products)) {
                        item.productGroup.products.forEach(groupProduct => {
                            if (groupProduct.product && groupProduct.product.stockLevel !== undefined) {
                                minStock = Math.min(minStock, groupProduct.product.stockLevel || 0);
                            }
                        });
                    }
                    itemObj.availableStock = minStock === Infinity ? 0 : minStock;
                    itemObj.orderedQuantity = item.packQuentity * item.unitsQuantity;
                    itemObj.isOutOfStock = itemObj.availableStock <= 0;
                    itemObj.isStockExceeded = itemObj.orderedQuantity > itemObj.availableStock;
                }

                // Process product images
                if (item.product && item.product._id) {
                    const product = item.product;
                    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                        const sku1Images = product.images.filter(img => img && img.includes("_1"));
                        if (sku1Images.length > 0) {
                            itemObj.product.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
                        } else {
                            itemObj.product.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
                        }
                    } else {
                        itemObj.product.images = null;
                    }
                }

                // Process product group images
                if (item.productGroup && item.productGroup._id) {
                    const productGroup = item.productGroup;
                    if (productGroup.thumbnail) {
                        itemObj.productGroup.thumbnail = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${productGroup.thumbnail}`;
                    }
                    if (productGroup.images && Array.isArray(productGroup.images) && productGroup.images.length > 0) {
                        itemObj.productGroup.images = productGroup.images.map(img =>
                            `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                        );
                    }
                }

                return itemObj;
            })
        );

        const responseData = {
            items: processedItems,
            totals: {
                subtotal: parseFloat(totalAmount.toFixed(9)),
                tax: parseFloat(totalTax.toFixed(9)),
                grandTotal: parseFloat(grandTotal.toFixed(9)),
                totalQuantity: totalQuantity,
                totalItems: cartItemsCount - (outOfStockItems.length + stockExceededItems.length) // Only count valid items
            },
            brandWiseTotals: brandWiseTotalsArray,
            pagination: {
                currentPage: page,
                totalPages: totalPages,
                totalItems: cartItemsCount - (outOfStockItems.length + stockExceededItems.length), // Only count valid items
                hasNext: page < totalPages,
                hasPrev: page > 1
            },
            outOfStockItems: outOfStockItems, // All out of stock items in entire cart
            stockExceededItems: stockExceededItems // All stock exceeded items in entire cart
        };

        return res.json(new ApiResponse(200, responseData, "Cart retrieved successfully"));
    } catch (error) {
        console.error("Error fetching paginated cart:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getAllUsersWithCartItems = async (req, res) => {
    try {
        // Find all carts that have items and populate customer details
        const cartsWithItems = await Cart.find({
            'cartItems.0': { $exists: true } // This ensures cartItems array is not empty
        })
            .populate('customer')
            .populate([
                { path: 'cartItems.product', model: 'Product' },
                { path: 'cartItems.productGroup', model: 'ProductGroup' }
            ])
            .lean()
            .sort({ updatedAt: 1 });

        // Extract users from carts and format the response
        const usersWithCartItems = cartsWithItems.map(cart => {
            return {
                user: cart.customer,
                cartId: cart._id,
                totalCartItems: cart.cartItems.length,
                cartItems: cart.cartItems.map(item => ({
                    productId: item.product,
                    productGroupId: item.productGroup,
                    packQuantity: item.packQuentity,
                    packType: item.packType,
                    unitsQuantity: item.unitsQuantity,
                    totalQuantity: item.totalQuantity,
                    amount: item.amount,
                    itemType: item.product ? 'product' : 'productGroup'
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
        console.error("Error fetching users with cart items:", error);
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
    getAllUsersWithCartItems,
    removeMultipleFromCart
};




