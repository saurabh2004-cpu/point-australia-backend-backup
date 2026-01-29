import { parentPort, workerData } from 'worker_threads';

const processOperation = () => {
    try {
        const { operation } = workerData;

        console.log(`Worker: Starting operation ${operation}`);

        switch (operation) {
            case 'validateItems':
                return validateItems();
            case 'validateStock':
                return validateStock();
            case 'buildOrders':
                return buildOrders();
            case 'buildStockUpdates':
                return buildStockUpdates();
            default:
                throw new Error(`Unknown operation: ${operation}`);
        }
    } catch (error) {
        console.error(`Worker error in operation ${workerData.operation}:`, error);
        parentPort.postMessage({
            error: error.message,
            stack: error.stack,
            success: false,
            timestamp: new Date().toISOString()
        });
    }
};

/**
 * OPERATION 1: Validate Items
 * Extracts product SKUs, IDs, and product group IDs from items
 */
const validateItems = () => {
    const { items, chunkIndex } = workerData;

    console.log(`Worker[validateItems]: Processing ${items?.length} items in chunk ${chunkIndex}`);

    if (!items || !Array.isArray(items)) {
        throw new Error('Invalid items data provided to worker');
    }

    const productSkus = [];
    const productGroupIds = [];
    const productIds = [];

    items.forEach((item, index) => {
        try {
            if (item.itemSku) {
                productSkus.push(item.itemSku);
            }
            if (item.product) {
                productIds.push(item.product);
            }
            if (item.productGroup) {
                productGroupIds.push(item.productGroup);
            }
        } catch (itemError) {
            throw new Error(`Error processing item at index ${index}: ${itemError.message}`);
        }
    });

    const result = {
        chunkIndex,
        productSkus,
        productGroupIds,
        productIds,
        itemCount: items.length,
        success: true,
        timestamp: new Date().toISOString()
    };

    console.log(`Worker[validateItems]: Completed chunk ${chunkIndex} - ${productIds.length} product IDs, ${productSkus.length} SKUs, ${productGroupIds.length} groups`);
    parentPort.postMessage(result);
};

/**
 * OPERATION 2: Validate Stock
 * Checks stock levels for all items (both products and product groups)
 */
const validateStock = () => {
    const { items, products, productGroups, chunkIndex } = workerData;

    console.log(`Worker[validateStock]: Validating stock for ${items?.length} items in chunk ${chunkIndex}`);

    if (!items || !Array.isArray(items)) {
        throw new Error('Invalid items data provided to worker');
    }

    // Create maps for efficient O(1) lookup
    const productMap = new Map();
    if (products && Array.isArray(products)) {
        products.forEach(product => {
            if (product.sku) {
                productMap.set(product.sku, product);
            }
            if (product._id) {
                productMap.set(product._id.toString(), product);
            }
        });
    }

    const productGroupMap = new Map();
    if (productGroups && Array.isArray(productGroups)) {
        productGroups.forEach(group => {
            if (group._id) {
                productGroupMap.set(group._id.toString(), group);
            }
        });
    }

    console.log(`Worker[validateStock]: Created maps - Products: ${productMap.size}, Groups: ${productGroupMap.size}`);

    // Validate stock for each item
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let itemEntity = null;

        try {
            // In validateStock function in worker file:
            if (item.productGroup) {
                const group = productGroupMap.get(item.productGroup);

                if (!group) {
                    // Error...
                }

                // Check stock for all products in the group
                if (group.products && Array.isArray(group.products)) {
                    for (const groupProduct of group.products) {
                        // Access the nested product object
                        const product = groupProduct.product;

                        if (!product) {
                            const errorMsg = `Product not found in group ${group.name} for item at index ${i}`;
                            // Handle error...
                        }

                        const requiredQuantity = item.totalQuantity || 0;
                        const availableStock = product.stockLevel || 0;

                        if (availableStock < requiredQuantity) {
                            const errorMsg = `Insufficient stock for product ${product.ProductName || 'Unknown'} in group ${group.name || 'Unknown'}. Required: ${requiredQuantity}, Available: ${availableStock}`;
                            // Handle error...
                        }
                    }
                }
            } else {
                // Validate individual product
                if (item.product) {
                    itemEntity = productMap.get(item.product);
                } else if (item.itemSku) {
                    itemEntity = productMap.get(item.itemSku);
                }

                if (!itemEntity) {
                    const searchMethod = item.product ? 'ID' : 'SKU';
                    const searchValue = item.product || item.itemSku;
                    const errorMsg = `Product with ${searchMethod} ${searchValue} not found (item index: ${i})`;
                    console.error(`Worker[validateStock]: ${errorMsg}`);
                    parentPort.postMessage({
                        error: errorMsg,
                        success: false,
                        chunkIndex,
                        itemIndex: i
                    });
                    return;
                }

                const requiredQuantity = item.totalQuantity || 0;
                const availableStock = itemEntity.stockLevel || 0;

                if (availableStock < requiredQuantity) {
                    const errorMsg = `Insufficient stock for product ${itemEntity.ProductName || 'Unknown'}. Required: ${requiredQuantity}, Available: ${availableStock}`;
                    console.error(`Worker[validateStock]: ${errorMsg}`);
                    parentPort.postMessage({
                        error: errorMsg,
                        success: false,
                        chunkIndex,
                        itemIndex: i
                    });
                    return;
                }
            }
        } catch (itemError) {
            const errorMsg = `Error validating item at index ${i}: ${itemError.message}`;
            console.error(`Worker[validateStock]: ${errorMsg}`);
            parentPort.postMessage({
                error: errorMsg,
                success: false,
                chunkIndex
            });
            return;
        }
    }

    // All validations passed
    const result = {
        chunkIndex,
        itemCount: items.length,
        success: true,
        timestamp: new Date().toISOString()
    };

    console.log(`Worker[validateStock]: All stock validations passed for chunk ${chunkIndex}`);
    parentPort.postMessage(result);
};

/**
 * OPERATION 3: Build Orders
 * Creates sales order objects ready for MongoDB insertion
 */
// const buildOrders = () => {
//     const { items, baseData, products, productGroups } = workerData;

//     console.log(`Worker[buildOrders]: Building orders for ${items?.length} items`);

//     // Validate worker data
//     if (!items || !Array.isArray(items) || items.length === 0) {
//         throw new Error('Invalid items data provided to worker');
//     }

//     if (!baseData) {
//         throw new Error('Base data is required');
//     }

//     // Create maps for efficient O(1) lookup
//     const productMap = new Map();
//     if (products && Array.isArray(products)) {
//         products.forEach(product => {
//             if (product.sku) {
//                 productMap.set(product.sku, product);
//             }
//             if (product._id) {
//                 productMap.set(product._id.toString(), product);
//             }
//         });
//     }

//     const productGroupMap = new Map();
//     if (productGroups && Array.isArray(productGroups)) {
//         productGroups.forEach(group => {
//             if (group._id) {
//                 productGroupMap.set(group._id.toString(), group);
//             }
//         });
//     }

//     console.log(`Worker[buildOrders]: Created maps - Products: ${productMap.size}, Groups: ${productGroupMap.size}`);

//     // Build order objects for each item
//     const orders = items.map((item, index) => {
//         try {
//             // Base order structure common to all orders
//             const baseOrder = {
//                 date: baseData.date,
//                 documentNumber: baseData.documentNumber,
//                 customerName: baseData.customerName,
//                 customer: baseData.customerId,
//                 salesChannel: baseData.salesChannel,
//                 trackingNumber: baseData.trackingNumber || '',
//                 shippingAddress: baseData.shippingAddress,
//                 billingAddress: baseData.billingAddress,
//                 customerPO: baseData.customerPO || '',
//                 packQuantity: item.packQuantity,
//                 packType: item.packType || 'Each',
//                 unitsQuantity: item.unitsQuantity,
//                 totalQuantity: item.totalQuantity,
//                 amount: item.amount,
//                 comments: baseData.comments || '',
//                 discountType: item.discountType || null,
//                 discountPercentages: item.discountPercentages || 0,
//                 taxable: item.taxable || false,
//                 taxPercentages: item.taxPercentage || 0
//             };

//             // Check if this is a product group order
//             if (item.productGroup) {
//                 const productGroup = productGroupMap.get(item.productGroup);

//                 if (!productGroup) {
//                     console.error(`Worker[buildOrders]: Product group not found - ID: ${item.productGroup}`);
//                     throw new Error(`Product group with ID ${item.productGroup} not found in map (item index: ${index})`);
//                 }

//                 return {
//                     ...baseOrder,
//                     productGroup: item.productGroup,
//                     itemSku: productGroup.sku || '',
//                     productName: productGroup.name || 'Unnamed Group',
//                     type: 'group'
//                 };
//             } else {
//                 // Individual product order
//                 let product = null;

//                 // Try to find product by ID first, then by SKU
//                 if (item.product) {
//                     product = productMap.get(item.product);
//                     if (!product) {
//                         console.error(`Worker[buildOrders]: Product not found by ID - ID: ${item.product}`);
//                     }
//                 } else if (item.itemSku) {
//                     product = productMap.get(item.itemSku);
//                     if (!product) {
//                         console.error(`Worker[buildOrders]: Product not found by SKU - SKU: ${item.itemSku}`);
//                     }
//                 }

//                 if (!product) {
//                     const searchMethod = item.product ? 'ID' : 'SKU';
//                     const searchValue = item.product || item.itemSku;
//                     console.error(`Worker[buildOrders]: Product search failed - Method: ${searchMethod}, Value: ${searchValue}, Map size: ${productMap.size}`);
//                     throw new Error(`Product not found for item at index ${index}. Product ${searchMethod}: ${searchValue}`);
//                 }

//                 return {
//                     ...baseOrder,
//                     product: product._id.toString(),
//                     itemSku: product.sku || '',
//                     productName: product.ProductName || 'Unnamed Product',
//                     type: 'individual'
//                 };
//             }
//         } catch (itemError) {
//             console.error(`Worker[buildOrders]: Error processing item ${index}:`, item);
//             throw new Error(`Error processing item at index ${index}: ${itemError.message}`);
//         }
//     });

//     // Validate that we created orders for all items
//     if (orders.length !== items.length) {
//         throw new Error(`Order count mismatch. Expected ${items.length}, got ${orders.length}`);
//     }

//     const result = {
//         orders,
//         success: true,
//         itemCount: items.length,
//         timestamp: new Date().toISOString()
//     };

//     console.log(`Worker[buildOrders]: Successfully built ${orders.length} orders`);
//     parentPort.postMessage(result);
// };


const buildOrders = () => {
    const { items, baseData, products, productGroups } = workerData;

    console.log(`Worker[buildOrders]: Building orders for ${items?.length} items`);

    // Validate worker data
    if (!items || !Array.isArray(items) || items.length === 0) {
        throw new Error('Invalid items data provided to worker');
    }

    if (!baseData) {
        throw new Error('Base data is required');
    }

    // Create maps for efficient O(1) lookup
    const productMap = new Map();
    if (products && Array.isArray(products)) {
        products.forEach(product => {
            if (product.sku) {
                productMap.set(product.sku, product);
            }
            if (product._id) {
                productMap.set(product._id.toString(), product);
            }
        });
    }

    const productGroupMap = new Map();
    if (productGroups && Array.isArray(productGroups)) {
        productGroups.forEach(group => {
            if (group._id) {
                productGroupMap.set(group._id.toString(), group);
            }
        });
    }

    console.log(`Worker[buildOrders]: Created maps - Products: ${productMap.size}, Groups: ${productGroupMap.size}`);

    // Build order objects for each item
    const orders = items.map((item, index) => {

        // console.log("item in worker")
        // console.log("item,discount", item.totalDiscount)

        // return

        try {
            // Base order structure common to all orders
            const baseOrder = {
                date: baseData.date,
                documentNumber: baseData.documentNumber,
                subTotal: Number(baseData.subTotal || 0).toFixed(9),
                taxAmount: Number(baseData.taxAmount || 0).toFixed(9),
                shippingRate: Number(baseData.shippingRate || 0).toFixed(9),
                totalAmount: Number(baseData.totalAmount || 0).toFixed(9),
                customerName: baseData.customerName,
                customerNumber: baseData.customerNumber,
                customer: baseData.customerId,
                salesChannel: baseData.salesChannel,
                trackingNumber: baseData.trackingNumber || '',
                shippingAddress: baseData.shippingAddress,
                billingAddress: baseData.billingAddress,
                customerPO: baseData.customerPO || '',
                packQuantity: item.packQuantity,
                packType: item.packType || 'Each',
                unitsQuantity: item.unitsQuantity,
                totalQuantity: item.totalQuantity,
                amount: item.amount,
                comments: baseData.comments || '',
                discountType: item.discountType || null,
                discountPercentages: item.discountPercentages || 0,
                taxable: item.taxable || false,
                taxPercentages: item.taxPercentage || 0,
                creditCard: baseData.creditCard || {}, // ADD CARD DATA HERE
                totalDiscount: (item.eachPrice - item.amount) * item.totalQuantity,
                salesRep: baseData.salesRep
            };

            // Check if this is a product group order
            if (item.productGroup) {
                const productGroup = productGroupMap.get(item.productGroup);

                if (!productGroup) {
                    console.error(`Worker[buildOrders]: Product group not found - ID: ${item.productGroup}`);
                    throw new Error(`Product group with ID ${item.productGroup} not found in map (item index: ${index})`);
                }

                return {
                    ...baseOrder,
                    productGroup: item.productGroup,
                    itemSku: productGroup.sku || '',
                    productName: productGroup.name || 'Unnamed Group',
                    type: 'group'
                };
            } else {
                // Individual product order
                let product = null;

                // Try to find product by ID first, then by SKU
                if (item.product) {
                    product = productMap.get(item.product);
                } else if (item.itemSku) {
                    product = productMap.get(item.itemSku);
                }

                if (!product) {
                    const searchMethod = item.product ? 'ID' : 'SKU';
                    const searchValue = item.product || item.itemSku;
                    console.error(`Worker[buildOrders]: Product search failed - Method: ${searchMethod}, Value: ${searchValue}, Available SKUs: ${Array.from(productMap.keys()).join(', ')}`);
                    throw new Error(`Product not found for item at index ${index}. Product ${searchMethod}: ${searchValue}`);
                }

                return {
                    ...baseOrder,
                    product: product._id.toString(),
                    itemSku: product.sku || '',
                    productName: product.ProductName || 'Unnamed Product',
                    type: 'individual'
                };
            }
        } catch (itemError) {
            console.error(`Worker[buildOrders]: Error processing item ${index}:`, item);
            throw new Error(`Error processing item at index ${index}: ${itemError.message}`);
        }
    });

    // Validate that we created orders for all items
    if (orders.length !== items.length) {
        throw new Error(`Order count mismatch. Expected ${items.length}, got ${orders.length}`);
    }

    // --- AGGREGATE BEST SELLER DATA ---
    const bestSellerMap = new Map(); // Key: 'p:ID' or 'g:ID', Value: { count, categories... }

    items.forEach(item => {
        let key = null;
        let categories = {}; // Extract categories from product/group map

        if (item.productGroup) {
            key = `g:${item.productGroup}`;
            const group = productGroupMap.get(item.productGroup);
            if (group) {
                categories = {
                    commerceCategoriesOne: group.commerceCategoriesOne || null,
                    commerceCategoriesTwo: group.commerceCategoriesTwo || null,
                    commerceCategoriesThree: group.commerceCategoriesThree || null,
                    commerceCategoriesFour: group.commerceCategoriesFour || null
                };
            }
        } else {
            // Find product ID for key
            let productId = item.product;
            let product = null;

            if (productId) {
                product = productMap.get(productId);
            } else if (item.itemSku) {
                product = productMap.get(item.itemSku);
                if (product) productId = product._id?.toString();
            }

            if (productId) {
                key = `p:${productId}`;
                if (product) {
                    categories = {
                        commerceCategoriesOne: product.commerceCategoriesOne || null,
                        commerceCategoriesTwo: product.commerceCategoriesTwo || null,
                        commerceCategoriesThree: product.commerceCategoriesThree || null,
                        commerceCategoriesFour: product.commerceCategoriesFour || null
                    };
                }
            }
        }

        if (key) {
            if (!bestSellerMap.has(key)) {
                bestSellerMap.set(key, {
                    quantity: 0,
                    type: key.startsWith('p:') ? 'product' : 'group',
                    id: key.substring(2),
                    ...categories
                });
            }

            const entry = bestSellerMap.get(key);
            entry.quantity += (item.totalQuantity || 0);
        }
    });

    // Convert map to array for main thread processing
    const bestSellerUpdates = Array.from(bestSellerMap.values());

    console.log(`Worker[buildOrders]: Aggregated ${bestSellerUpdates.length} best seller updates`);

    const result = {
        orders,
        bestSellerUpdates,
        success: true,
        itemCount: items.length,
        timestamp: new Date().toISOString()
    };

    console.log(`Worker[buildOrders]: Successfully built ${orders.length} orders`);
    parentPort.postMessage(result);
};

/**
 * OPERATION 4: Build Stock Updates
 * Prepares MongoDB bulkWrite operations for stock level updates
 */
const buildStockUpdates = () => {
    const { items, products, productGroups } = workerData;

    console.log(`Worker[buildStockUpdates]: Building stock updates for ${items?.length} items`);

    if (!items || !Array.isArray(items)) {
        throw new Error('Invalid items data provided to worker');
    }

    // Create maps for easy lookup
    const productMap = new Map();
    if (products && Array.isArray(products)) {
        products.forEach(product => {
            if (product.sku) {
                productMap.set(product.sku, product);
            }
            if (product._id) {
                productMap.set(product._id.toString(), product);
            }
        });
    }

    const productGroupMap = new Map();
    if (productGroups && Array.isArray(productGroups)) {
        productGroups.forEach(group => {
            if (group._id) {
                productGroupMap.set(group._id.toString(), group);
            }
        });
    }

    console.log(`Worker[buildStockUpdates]: Created maps - Products: ${productMap.size}, Groups: ${productGroupMap.size}`);

    const productUpdates = [];
    const bulkOperations = [];
    const processedProductIds = new Set(); // Track processed products to avoid duplicates

    for (let i = 0; i < items.length; i++) {
        const item = items[i];

        try {
            if (item.productGroup) {
                const productGroup = productGroupMap.get(item.productGroup);

                if (!productGroup) {
                    throw new Error(`Product group with ID ${item.productGroup} not found`);
                }

                if (productGroup.products && Array.isArray(productGroup.products)) {
                    for (const groupProduct of productGroup.products) {
                        const product = groupProduct.product;

                        if (!product) continue;

                        const quantityToDeduct = item.totalQuantity || 0;
                        const productId = product._id.toString();

                        if (processedProductIds.has(productId)) {
                            continue;
                        }
                        processedProductIds.add(productId);

                        productUpdates.push({
                            sku: product.sku || '',
                            productName: product.ProductName || 'Unknown',
                            groupName: productGroup.name || 'Unknown Group',
                            oldStock: product.stockLevel || 0,
                            newStock: (product.stockLevel || 0) - quantityToDeduct,
                            deducted: quantityToDeduct,
                            type: 'group-product'
                        });

                        bulkOperations.push({
                            updateOne: {
                                filter: { _id: product._id },
                                update: { $inc: { stockLevel: -quantityToDeduct } }
                            }
                        });
                    }
                }
            } else {
                // Update stock for individual product
                let product = null;

                if (item.product) {
                    product = productMap.get(item.product);
                } else if (item.itemSku) {
                    product = productMap.get(item.itemSku);
                }

                if (product) {
                    const quantityToDeduct = item.totalQuantity || 0;
                    const productId = product._id.toString();

                    // Skip if already processed (avoid duplicate updates)
                    if (processedProductIds.has(productId)) {
                        continue;
                    }
                    processedProductIds.add(productId);

                    productUpdates.push({
                        sku: product.sku || '',
                        productName: product.ProductName || 'Unknown',
                        oldStock: product.stockLevel || 0,
                        newStock: (product.stockLevel || 0) - quantityToDeduct,
                        deducted: quantityToDeduct,
                        type: 'individual'
                    });

                    bulkOperations.push({
                        updateOne: {
                            filter: { _id: product._id },
                            update: { $inc: { stockLevel: -quantityToDeduct } }
                        }
                    });
                }
            }
        } catch (itemError) {
            throw new Error(`Error processing stock update for item at index ${i}: ${itemError.message}`);
        }
    }

    const result = {
        productUpdates,
        bulkOperations,
        operationCount: bulkOperations.length,
        success: true,
        timestamp: new Date().toISOString()
    };

    console.log(`Worker[buildStockUpdates]: Built ${bulkOperations.length} stock update operations`);
    parentPort.postMessage(result);
};

// Execute the operation
processOperation();