// create sessions and the eway result
const createSession = async (req, res) => {
    const { userName, email } = req.body;

    try {
        const payload = {
            Customer: {
                FirstName: userName,
                CardDetails: {
                    Name: 'Raj Makanjee',
                    Number: '4639251018195123',
                    ExpiryMonth: '09',
                    ExpiryYear: ' 2028',
                    CVN: '118'
                }
            },
            Payment: {
                TotalAmount: 100 // 1 AUD = 100 cents
            },
            TransactionType: "Purchase",
            CreateTokenCustomer: true
        };

        const auth = Buffer.from(
            `${process.env.EWAY_API_KEY}:${process.env.EWAY_API_PASSWORD}`
        ).toString("base64");

        const response = await axios.post('https://api.ewaypayments.com/Transaction', payload, {
            headers: {
                Authorization: `Basic ${auth}`,
                "Content-Type": "application/json"
            }
        });

        console.log("response eway direct connection", response)

        // const { data } = await axios.post(
        //     // "https://api.sandbox.ewaypayments.com/CreateAccessCodeShared.json",
        //     // "https://api.ewaypayments.com/CreateAccessCodeShared.json",
        //     "https://api.ewaypayments.com/Transaction",
        //     payload,
        //     {
        //         auth: {
        //             username: process.env.EWAY_API_KEY,
        //             password: process.env.EWAY_API_PASSWORD,
        //         },
        //     }
        // );

        // console.log("EWAY Session Created ✅:", data);

        res.json(new ApiResponse(200, 'data', "EWAY session created successfully"));
    } catch (error) {
        console.error("❌ EWAY session error:", error.response?.data || error);
        res.status(500).json({ error: "EWAY session creation failed" });
    }
};

const ewayResult = async (req, res) => {
    const { AccessCode, id } = req.params;

    try {
        const { data } = await axios.get(
            `https://api.ewaypayments.com/AccessCode/${AccessCode}`,
            {
                auth: {
                    username: process.env.EWAY_API_KEY,
                    password: process.env.EWAY_API_PASSWORD,
                },
            }
        );

        console.log("✔ EWAY Result:", data);

        if (!data.TransactionStatus) {
            return res.status(400).json({ error: data.ResponseMessage });
        }

        // Extract card info (masked)
        const tokenCustomerId =
            data.TokenCustomerID || data.Customer?.TokenCustomerID;
        const cardDetails = data.Customer?.CardDetails || {};

        const maskedCard = {
            tokenCustomerId,
            cardBrand: cardDetails.CardBrand || null,
            cardHolderName: cardDetails.Name || null,
            last4Digits: cardDetails.Number?.slice(-4) || null,
            expiryMonth: cardDetails.ExpiryMonth || null,
            expiryYear: cardDetails.ExpiryYear || null,
            verified: data.ResponseMessage === "A2000",
        };

        console.log("masked data response", maskedCard)

        res.json(new ApiResponse(200, maskedCard, "Card Token Saved Successfully"));
    } catch (error) {
        console.error("❌ Error retrieving token:", error.response?.data || error);
        res.status(500).json({ error: "Could not retrieve EWAY transaction result" });
    }
};

router.route('/create-session').post(createSession);

router.route('/eway-result/:AccessCode/:id').post(verifyJwt, ewayResult);


// sales order bulk sale order create
const createBulkSalesOrder = async (req, res) => {
    const {
        date,
        documentNumber,
        customerName,
        salesChannel,
        trackingNumber,
        shippingAddress,
        billingAddress,
        customerPO,
        comments,
        customer,
        card
    } = req.body;

    console.log("create bulk sales order body", req.body.card)

    const cart = await Cart.findOne({ customer: customer }).populate('cartItems.product cartItems.productGroup').exec();
    const cartItems = cart.cartItems || [];

    console.log("cart items", cart.cartItems)
    console.log("cartitems product", cartItems[0].product)

    const items = cartItems.map(cartItem => {
        // Extract product details
        const product = cartItem.product;
        const productGroup = cartItem.productGroup;
        const isProductGroup = !!productGroup;

        return {
            unitsQuantity: cartItem.unitsQuantity,
            packQuantity: cartItem.packQuentity,
            totalQuantity: cartItem.totalQuantity,
            amount: cartItem.amount,
            packType: cartItem.packType,
            discountType: cartItem.discountType,
            discountPercentages: cartItem.discountPercentages,
            itemSku: isProductGroup ? '' : (product?.sku || ''),
            productName: product?.ProductName || '',
            eachPrice: cartItem?.product?.eachPrice || cartItem?.productGroup?.price || 0,
            taxable: cartItem?.product?.taxable || cartItem.productGroup?.taxable || false,
            taxPercentage: cartItem?.product?.taxPercentages || cartItem?.productGroup?.taxPercentages || 0,
            type: isProductGroup ? 'group' : 'individual',
            product: isProductGroup ? '' : (product?._id?.toString() || ''),
            productGroup: isProductGroup ? productGroup._id.toString() : '',

        };
    });

    console.log("transformed items", items);

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const startTime = Date.now();
        console.log(`Processing ${items?.length || 0} items...`);

        // Validate required fields
        if (!date || !documentNumber || !customerName || !salesChannel ||
            !shippingAddress || !billingAddress || !items ||
            !Array.isArray(items) || items.length === 0) {
            await session.abortTransaction();
            return res.json(new ApiResponse(400, null, "All required fields are missing or items array is empty"));
        }

        // Basic item validation
        for (const item of items) {
            if ((!item.itemSku && (!item.product && !item.productGroup)) ||
                !item.unitsQuantity || !item.packQuantity || !item.amount) {
                await session.abortTransaction();
                return res.json(new ApiResponse(400, null, `Invalid item data: ${JSON.stringify(item)}`));
            }
        }

        // Find customer
        const customerDoc = await User.findOne({
            $or: [
                { customerName: customerName },
                { _id: customer }
            ]
        }).session(session);

        if (!customerDoc) {
            await session.abortTransaction();
            return res.json(new ApiResponse(400, null, "Customer not found"));
        }

        // Use workers only if items > 20, otherwise process normally
        const USE_WORKERS = items.length > 20;
        const workerPath = path.resolve(__dirname, "../workers/bulkOrderWorker.js");

        let allProductSkus = [];
        let allProductIds = [];
        let allProductGroupIds = [];

        if (USE_WORKERS) {
            console.log('Using worker threads for processing');

            // Split items into chunks for parallel processing
            const CHUNK_SIZE = Math.ceil(items.length / (os.cpus().length - 1));
            const itemChunks = [];
            for (let i = 0; i < items.length; i += CHUNK_SIZE) {
                itemChunks.push(items.slice(i, i + CHUNK_SIZE));
            }

            // Process chunks in parallel
            const validationPromises = itemChunks.map((chunk, index) =>
                runWorker(workerPath, {
                    operation: 'validateItems',
                    items: chunk,
                    chunkIndex: index
                })
            );

            const validationResults = await Promise.all(validationPromises);

            // Combine results
            allProductSkus = validationResults.flatMap(r => r.productSkus || []);
            allProductIds = validationResults.flatMap(r => r.productIds || []);
            allProductGroupIds = validationResults.flatMap(r => r.productGroupIds || []);
        } else {
            console.log('Processing without worker threads');
            // Process without workers for small batches
            items.forEach(item => {
                if (item.itemSku) allProductSkus.push(item.itemSku);
                if (item.product) allProductIds.push(item.product);
                if (item.productGroup) allProductGroupIds.push(item.productGroup);
            });
        }

        console.log(`Validation completed in ${Date.now() - startTime}ms`);
        console.log(`Products to fetch: ${allProductIds.length} by ID, ${allProductSkus.length} by SKU, ${allProductGroupIds.length} groups`);

        // Fetch products and product groups in parallel
        const fetchStart = Date.now();
        const [products, productGroups] = await Promise.all([
            Product.find({
                $or: [
                    { sku: { $in: allProductSkus } },
                    { _id: { $in: allProductIds } }
                ]
            }).session(session).lean(),
            ProductGroup.find({ _id: { $in: allProductGroupIds } })
                .populate('products')
                .session(session)
                .lean()
        ]);

        console.log(`Database fetch completed in ${Date.now() - fetchStart}ms`);
        console.log(`Fetched ${products.length} products and ${productGroups.length} product groups`);

        // Validate stock
        const stockStart = Date.now();
        if (USE_WORKERS) {
            const CHUNK_SIZE = Math.ceil(items.length / 4);
            const itemChunks = [];
            for (let i = 0; i < items.length; i += CHUNK_SIZE) {
                itemChunks.push(items.slice(i, i + CHUNK_SIZE));
            }

            const stockValidationPromises = itemChunks.map((chunk, index) =>
                runWorker(workerPath, {
                    operation: 'validateStock',
                    items: chunk,
                    products: products.map(p => ({
                        _id: p._id.toString(),
                        sku: p.sku,
                        ProductName: p.ProductName,
                        stockLevel: p.stockLevel
                    })),
                    productGroups: productGroups.map(g => ({
                        _id: g._id.toString(),
                        name: g.name,
                        sku: g.sku,
                        products: g.products ? g.products.map(p => ({
                            _id: p._id.toString(),
                            sku: p.sku,
                            ProductName: p.ProductName,
                            stockLevel: p.stockLevel
                        })) : []
                    })),
                    chunkIndex: index
                })
            );

            const stockResults = await Promise.all(stockValidationPromises);
            const stockError = stockResults.find(r => r.error);

            if (stockError) {
                await session.abortTransaction();
                return res.json(new ApiResponse(400, null, stockError.error));
            }
        } else {
            // Manual stock validation for small batches
            const productMap = new Map();
            products.forEach(p => {
                productMap.set(p.sku, p);
                productMap.set(p._id.toString(), p);
            });

            const productGroupMap = new Map();
            productGroups.forEach(g => productGroupMap.set(g._id.toString(), g));

            for (const item of items) {
                if (item.productGroup) {
                    const group = productGroupMap.get(item.productGroup);
                    if (!group) {
                        await session.abortTransaction();
                        return res.json(new ApiResponse(400, null, `Product group ${item.productGroup} not found`));
                    }
                    for (const prod of group.products) {
                        if (prod.stockLevel < item.totalQuantity) {
                            await session.abortTransaction();
                            return res.json(new ApiResponse(400, null, `Insufficient stock for ${prod.ProductName}. Required: ${item.totalQuantity}, Available: ${prod.stockLevel}`));
                        }
                    }
                } else {
                    const product = item.product ? productMap.get(item.product) : productMap.get(item.itemSku);
                    if (!product) {
                        await session.abortTransaction();
                        return res.json(new ApiResponse(400, null, `Product not found for ${item.product || item.itemSku}`));
                    }
                    if (product.stockLevel < item.totalQuantity) {
                        await session.abortTransaction();
                        return res.json(new ApiResponse(400, null, `Insufficient stock for ${product.ProductName}. Required: ${item.totalQuantity}, Available: ${product.stockLevel}`));
                    }
                }
            }
        }

        console.log(`Stock validation completed in ${Date.now() - stockStart}ms`);

        // Calculate net terms
        const netTermDate = date;
        const netTermsDays = parseInt(customerDoc.netTerms?.replace(/\D/g, '')) || 0;
        const dueDate = AddDays(netTermDate, netTermsDays);

        // Build sales orders
        const ordersStart = Date.now();
        let salesOrders;
        let useWorkerSuccess = false;

        if (USE_WORKERS) {
            try {
                const ordersResult = await runWorker(workerPath, {
                    operation: 'buildOrders',
                    items,
                    baseData: {
                        date,
                        documentNumber,
                        customerName,
                        customerId: customerDoc._id.toString(),
                        salesChannel,
                        trackingNumber: trackingNumber || '',
                        shippingAddress,
                        billingAddress,
                        customerPO: customerPO || '',
                        comments: comments || ''
                    },
                    products: products.map(p => ({
                        _id: p._id.toString(),
                        sku: p.sku,
                        ProductName: p.ProductName,
                        stockLevel: p.stockLevel
                    })),
                    productGroups: productGroups.map(g => ({
                        _id: g._id.toString(),
                        name: g.name,
                        sku: g.sku,
                        products: g.products ? g.products.map(p => ({
                            _id: p._id.toString(),
                            sku: p.sku,
                            ProductName: p.ProductName,
                            stockLevel: p.stockLevel
                        })) : []
                    }))
                });

                salesOrders = ordersResult.orders;
                useWorkerSuccess = true;
                console.log('Worker successfully built orders');

            } catch (workerError) {
                console.warn('Worker failed, falling back to main thread:', workerError.message);
                useWorkerSuccess = false;
            }
        }

        // If workers failed or we're not using them, use main thread
        if (!USE_WORKERS || !useWorkerSuccess) {
            console.log('Building orders in main thread...');
            const productMap = new Map();
            products.forEach(p => {
                productMap.set(p.sku, p);
                productMap.set(p._id.toString(), p);
            });

            const productGroupMap = new Map();
            productGroups.forEach(g => productGroupMap.set(g._id.toString(), g));

            salesOrders = items.map(item => {
                const baseOrder = {
                    date, documentNumber, customerName,
                    customer: customerDoc._id,
                    salesChannel, trackingNumber: trackingNumber || '',
                    shippingAddress, billingAddress,
                    customerPO: customerPO || '',
                    packQuantity: item.packQuantity,
                    packType: item.packType || 'Each',
                    unitsQuantity: item.unitsQuantity,
                    totalQuantity: item.totalQuantity,
                    amount: item.amount,
                    comments: comments || '',
                    discountType: item.discountType,
                    discountPercentages: item.discountPercentages,
                    taxable: item.taxable || false,
                    taxPercentages: item.taxPercentage || 0
                };

                if (item.productGroup) {
                    const group = productGroupMap.get(item.productGroup);
                    if (!group) {
                        throw new Error(`Product group ${item.productGroup} not found`);
                    }
                    return {
                        ...baseOrder,
                        productGroup: item.productGroup,
                        itemSku: group.sku,
                        productName: group.name,
                        type: 'group'
                    };
                } else {
                    const product = item.product ? productMap.get(item.product) : productMap.get(item.itemSku);
                    if (!product) {
                        throw new Error(`Product ${item.product || item.itemSku} not found`);
                    }
                    return {
                        ...baseOrder,
                        product: product._id,
                        itemSku: product.sku,
                        productName: product.ProductName,
                        type: 'individual'
                    };
                }
            });
        }

        console.log(`Orders built in ${Date.now() - ordersStart}ms`);

        // Insert orders
        const insertStart = Date.now();
        const savedOrders = await SalesOrder.insertMany(salesOrders, { session });
        console.log(`Created ${savedOrders.length} sales orders in ${Date.now() - insertStart}ms`);

        // Create net terms
        const netTermsData = savedOrders.map(order => ({
            salesOrderId: order._id,
            customerId: customerDoc._id,
            netTerms: customerDoc.netTerms,
            dueDate: dueDate
        }));

        const createdNetTerms = await NetTerms.insertMany(netTermsData, { session });

        // Build and execute stock updates
        const stockUpdateStart = Date.now();
        let stockUpdatesResult;
        let stockWorkerSuccess = false;

        if (USE_WORKERS) {
            try {
                stockUpdatesResult = await runWorker(workerPath, {
                    operation: 'buildStockUpdates',
                    items,
                    products: products.map(p => ({
                        _id: p._id.toString(),
                        sku: p.sku,
                        ProductName: p.ProductName,
                        stockLevel: p.stockLevel
                    })),
                    productGroups: productGroups.map(g => ({
                        _id: g._id.toString(),
                        name: g.name,
                        sku: g.sku,
                        products: g.products ? g.products.map(p => ({
                            _id: p._id.toString(),
                            sku: p.sku,
                            ProductName: p.ProductName,
                            stockLevel: p.stockLevel
                        })) : []
                    }))
                });
                stockWorkerSuccess = true;
            } catch (workerError) {
                console.warn('Stock update worker failed, falling back to main thread:', workerError.message);
                stockWorkerSuccess = false;
            }
        }

        // If workers failed or we're not using them, use main thread
        if (!USE_WORKERS || !stockWorkerSuccess) {
            // Build stock updates manually
            const bulkOperations = [];
            const productUpdates = [];
            const productMap = new Map();
            products.forEach(p => {
                productMap.set(p.sku, p);
                productMap.set(p._id.toString(), p);
            });

            const productGroupMap = new Map();
            productGroups.forEach(g => productGroupMap.set(g._id.toString(), g));

            items.forEach(item => {
                if (item.productGroup) {
                    const group = productGroupMap.get(item.productGroup);
                    if (group && group.products) {
                        group.products.forEach(prod => {
                            bulkOperations.push({
                                updateOne: {
                                    filter: { _id: prod._id },
                                    update: { $inc: { stockLevel: -item.totalQuantity } }
                                }
                            });
                            productUpdates.push({
                                sku: prod.sku,
                                productName: prod.ProductName,
                                deducted: item.totalQuantity,
                                type: 'group-product'
                            });
                        });
                    }
                } else {
                    const product = item.product ? productMap.get(item.product) : productMap.get(item.itemSku);
                    if (product) {
                        bulkOperations.push({
                            updateOne: {
                                filter: { _id: product._id },
                                update: { $inc: { stockLevel: -item.totalQuantity } }
                            }
                        });
                        productUpdates.push({
                            sku: product.sku,
                            productName: product.ProductName,
                            deducted: item.totalQuantity,
                            type: 'individual'
                        });
                    }
                }
            });

            stockUpdatesResult = { bulkOperations, productUpdates };
        }

        if (stockUpdatesResult.bulkOperations.length > 0) {
            const bulkWriteStart = Date.now();
            await Product.bulkWrite(stockUpdatesResult.bulkOperations, { session });
            console.log(`Stock updates completed in ${Date.now() - bulkWriteStart}ms`);
        }

        // // Clear cart
        // try {
        //     await Cart.findOneAndUpdate(
        //         { customer: customerDoc._id },
        //         { $set: { cartItems: [] } },
        //         { session }
        //     );
        //     console.log('Cart cleared successfully');
        // } catch (cartError) {
        //     console.warn("Cart clear warning:", cartError.message);
        // }

        await session.commitTransaction();

        const totalTime = Date.now() - startTime;
        console.log(`Total processing time: ${totalTime}ms (${(totalTime / items.length).toFixed(2)}ms per item)`);

        // Send email asynchronously
        sendMail(
            'Bulk Sales Orders Created',
            customerDoc.customerEmail,
            buildBulkSalesOrderCreatedHtmlTemplate(savedOrders, {
                documentNumber, customerName, salesChannel, date,
                trackingNumber, customerPO, shippingAddress,
                billingAddress, comments,
                summary: {
                    individualProducts: items.filter(i => !i.productGroup).length,
                    productGroups: items.filter(i => i.productGroup).length,
                    totalOrders: savedOrders.length
                }
            })
        ).catch(err => console.error('Email error:', err));

        const responseData = {
            orders: savedOrders,
            netTerms: createdNetTerms,
            documentNumber,
            totalOrders: savedOrders.length,
            stockUpdates: stockUpdatesResult.productUpdates || [],
            processingTime: `${totalTime}ms`,
            summary: {
                individualProducts: items.filter(i => !i.productGroup).length,
                productGroups: items.filter(i => i.productGroup).length
            }
        };

        res.json(new ApiResponse(200, responseData, `Successfully created ${savedOrders.length} sales orders`));

    } catch (error) {
        await session.abortTransaction();
        console.error("Error in bulk sales order creation:", error);
        res.json(new ApiResponse(500, null, error.message || "Internal server error"));
    } finally {
        session.endSession();
    }
};
//worker file  = import { parentPort, workerData } from 'worker_threads';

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
            if (item.productGroup) {
                // Validate product group
                itemEntity = productGroupMap.get(item.productGroup);

                if (!itemEntity) {
                    const errorMsg = `Product group with ID ${item.productGroup} not found (item index: ${i})`;
                    console.error(`Worker[validateStock]: ${errorMsg}`);
                    parentPort.postMessage({
                        error: errorMsg,
                        success: false,
                        chunkIndex
                    });
                    return;
                }

                // Check stock for all products in the group
                if (itemEntity.products && Array.isArray(itemEntity.products)) {
                    for (const product of itemEntity.products) {
                        const requiredQuantity = item.totalQuantity || 0;
                        const availableStock = product.stockLevel || 0;

                        if (availableStock < requiredQuantity) {
                            const errorMsg = `Insufficient stock for product ${product.ProductName || 'Unknown'} in group ${itemEntity.name || 'Unknown'}. Required: ${requiredQuantity}, Available: ${availableStock}`;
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
    console.log(`Worker[buildOrders]: Item types - ${items.filter(i => i.productGroup).length} groups, ${items.filter(i => !i.productGroup).length} individual products`);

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
        try {
            console.log(`Worker[buildOrders]: Processing item ${index} - type: ${item.productGroup ? 'group' : 'individual'}, productGroup: ${item.productGroup}, product: ${item.product}, itemSku: ${item.itemSku}`);

            // Base order structure common to all orders
            const baseOrder = {
                date: baseData.date,
                documentNumber: baseData.documentNumber,
                customerName: baseData.customerName,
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
                taxPercentages: item.taxPercentage || 0
            };

            // Check if this is a product group order
            if (item.productGroup) {
                const productGroup = productGroupMap.get(item.productGroup);

                if (!productGroup) {
                    console.error(`Worker[buildOrders]: Product group not found - ID: ${item.productGroup}`);
                    throw new Error(`Product group with ID ${item.productGroup} not found in map (item index: ${index})`);
                }

                console.log(`Worker[buildOrders]: Creating group order for ${productGroup.name} (SKU: ${productGroup.sku})`);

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
                    console.log(`Worker[buildOrders]: Looking up product by ID ${item.product} - found: ${!!product}`);
                }

                if (!product && item.itemSku) {
                    product = productMap.get(item.itemSku);
                    console.log(`Worker[buildOrders]: Looking up product by SKU ${item.itemSku} - found: ${!!product}`);
                }

                if (!product) {
                    const searchMethod = item.product ? 'ID' : 'SKU';
                    const searchValue = item.product || item.itemSku;
                    console.error(`Worker[buildOrders]: Product search failed - Method: ${searchMethod}, Value: ${searchValue}, Available SKUs: ${Array.from(productMap.keys()).join(', ')}`);
                    throw new Error(`Product not found for item at index ${index}. Product ${searchMethod}: ${searchValue}`);
                }

                console.log(`Worker[buildOrders]: Creating individual order for ${product.ProductName} (SKU: ${product.sku})`);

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

    const result = {
        orders,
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
                // Update stock for all products in the group
                const productGroup = productGroupMap.get(item.productGroup);

                if (!productGroup) {
                    throw new Error(`Product group with ID ${item.productGroup} not found (item index: ${i})`);
                }

                if (productGroup.products && Array.isArray(productGroup.products)) {
                    for (const product of productGroup.products) {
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