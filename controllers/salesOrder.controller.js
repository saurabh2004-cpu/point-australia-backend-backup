import SalesOrder from '../models/salesOrder.schema.js';
import csv from 'csv-parser';
import fs from 'fs';
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import Product from '../models/products.schema.js';
import { formatDate } from 'date-fns';
import User from '../models/user.schema.js';
import NetTerms from '../models/netTerms.schema.js';
import { create } from 'domain';
import mongoose from 'mongoose';
import ProductGroup from '../models/productGroups.schema.js';
import { buildBulkSalesOrderCreatedHtmlTemplate, sendMail } from '../utils/helper.js';
import Cart from '../models/Cart.schema.js';


const addDays = (date, days) => {
    const result = new Date(date);
    result.setDate(result.getDate() + parseInt(days));
    return result;
};

const AddDays = (date, days) => {

    console.log("before result", date, days)

    const d = new Date(date); // convert string or Date to Date
    if (isNaN(d)) throw new Error("Invalid date provided to AddDays");
    d.setDate(d.getDate() + days);
    console.log("after result", d)
    return d;
};

// Create a new sales order
const createSalesOrder = async (req, res) => {
    const { date, documentNumber, customerName, salesChannel, trackingNumber, shippingAddress, billingAddress, customerPO, itemSku, unitsQuantity, packQuantity, packType, amount, comments } = req.body

    console.log("create sales order date")
    console.log("req.body", req.body)
    try {
        if (!date || !documentNumber || !customerName || !salesChannel || !shippingAddress || !billingAddress || !itemSku || !unitsQuantity || !packQuantity || !amount) {
            return res.json(new ApiResponse(400, null, "All Fields are required"));
        }


        const product = await Product.findOne({ sku: itemSku });
        if (!product) {
            return res.json(new ApiResponse(400, null, "Product not found"));
        }

        const customer = await User.findOne({ customerName: customerName });
        if (!customer) {
            return res.json(new ApiResponse(400, null, "Customer not found"));
        }

        const salesOrder = new SalesOrder({
            date: date ? date : new Date().toISOString().split('T')[0],
            documentNumber: documentNumber,
            customerName,
            salesChannel,
            trackingNumber: trackingNumber ?? '',
            shippingAddress,
            billingAddress,
            customerPO,
            itemSku,
            packQuantity,
            unitsQuantity,
            amount,
            comments: comments || '',
            packType
        });

        const savedOrder = await salesOrder.save();

        if (!savedOrder) {
            return res.json(new ApiResponse(400, null, "Error creating sales order"));
        }



        // In createSalesOrder function, modify the NetTerms creation:
        const netTermDate = savedOrder.date;
        // const netTermsDays = customer.netTerms ? parseInt(customer.netTerms.replace(/\D/g, '')) : 0;
        const netTermsDays = parseInt(customer.netTerms?.replace(/\D/g, '')) || 0;
        const dueDate = AddDays(netTermDate, netTermsDays);

        console.log("due date", dueDate)


        const netterms = await NetTerms.create({
            salesOrderId: savedOrder._id,
            customerId: customer._id,
            netTerms: customer.netTerms,
            dueDate: dueDate
        });

        console.log("created net terms", netterms)

        if (!netterms) {
            return res.json(new ApiResponse(400, null, "Error creating net terms"));
        }

        // product.stockLevel -= (packQuantity * unitsQuantity);
        product.stockLevel -= unitsQuantity * packQuantity;
        await product.save();


        res.json(new ApiResponse(200, savedOrder, "Sales order created successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const AddProductToSalesOrder = async (req, res) => {
    const { date, documentNumber, customerName, salesChannel, trackingNumber, shippingAddress, billingAddress, customerPO, itemSku, unitsQuantity, packQuantity, packType, amount, comments, discountType, discountPercentages, finalAmount } = req.body

    console.log("create sales order date")
    console.log("req.body", req.body)
    try {
        if (!date || !documentNumber || !customerName || !salesChannel || !shippingAddress || !billingAddress || !itemSku || !unitsQuantity || !packQuantity || !amount) {
            return res.json(new ApiResponse(400, null, "All Fields are required"));
        }

        const product = await Product.findOne({ sku: itemSku });
        if (!product) {
            return res.json(new ApiResponse(400, null, "Product not found"));
        }

        const customer = await User.findOne({ customerName: customerName });
        if (!customer) {
            return res.json(new ApiResponse(400, null, "Customer not found"));
        }

        // Check if the product already exists in this sales order
        const existingSalesOrder = await SalesOrder.findOne({
            documentNumber: documentNumber,
            itemSku: itemSku
        });

        let savedOrder;
        let oldQuantity = 0;

        if (existingSalesOrder) {
            // Product already exists in this order - UPDATE it
            console.log("Existing sales order found, updating...");

            // Store old quantity to adjust stock level
            oldQuantity = existingSalesOrder.packQuantity * existingSalesOrder.unitsQuantity;

            // Update the existing order
            existingSalesOrder.packType = packType;
            existingSalesOrder.packQuantity = packQuantity;
            existingSalesOrder.unitsQuantity = unitsQuantity;
            existingSalesOrder.amount = amount;
            existingSalesOrder.finalAmount = finalAmount || amount;
            existingSalesOrder.discountType = discountType || null;
            existingSalesOrder.discountPercentages = discountPercentages || 0;
            existingSalesOrder.comments = comments || '';
            existingSalesOrder.trackingNumber = trackingNumber ?? '';
            existingSalesOrder.shippingAddress = shippingAddress;
            existingSalesOrder.billingAddress = billingAddress;
            existingSalesOrder.customerPO = customerPO;

            savedOrder = await existingSalesOrder.save();

            console.log("Updated existing order", savedOrder);

            // Adjust stock: Add back old quantity, subtract new quantity
            const newQuantity = packQuantity * unitsQuantity;
            const stockAdjustment = oldQuantity - newQuantity;
            product.stockLevel += stockAdjustment;
            await product.save();

            return res.json(new ApiResponse(200, savedOrder, "Sales order updated successfully"));

        } else {
            // Product doesn't exist in this order - CREATE new entry
            console.log("Creating new sales order entry...");

            const salesOrder = new SalesOrder({
                date: date ? date : new Date().toISOString().split('T')[0],
                documentNumber: documentNumber,
                customerName,
                salesChannel,
                trackingNumber: trackingNumber ?? '',
                shippingAddress,
                billingAddress,
                customerPO,
                itemSku,
                packQuantity,
                packType,
                unitsQuantity,
                amount,
                finalAmount: finalAmount || amount,
                discountType: discountType || null,
                discountPercentages: discountPercentages || 0,
                comments: comments || ''
            });

            savedOrder = await salesOrder.save();

            if (!savedOrder) {
                return res.json(new ApiResponse(400, null, "Error creating sales order"));
            }

            console.log("Saved new order", savedOrder);

            // Check if NetTerms already exists for this document number
            const existingNetTerms = await NetTerms.findOne({
                salesOrderId: savedOrder._id
            });

            if (!existingNetTerms) {
                // Create NetTerms only for the first item in the order
                const netTermDate = savedOrder.date;
                const netTermsDays = parseInt(customer.netTerms?.replace(/\D/g, '')) || 0;
                const dueDate = AddDays(netTermDate, netTermsDays);

                console.log("due date", dueDate);

                const netterms = await NetTerms.create({
                    salesOrderId: savedOrder._id,
                    customerId: customer._id,
                    netTerms: customer.netTerms,
                    dueDate: dueDate
                });

                console.log("Created net terms", netterms);

                if (!netterms) {
                    return res.json(new ApiResponse(400, null, "Error creating net terms"));
                }
            }

            // Deduct stock for new order
            product.stockLevel -= unitsQuantity * packQuantity;
            await product.save();

            return res.json(new ApiResponse(200, savedOrder, "Sales order created successfully"));
        }

    } catch (error) {
        console.error("Error in createSalesOrder:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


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
        items,
        customer // Added customer ID from frontend
    } = req.body;

    console.log("Bulk sales order creation started", req.body);
    console.log("Number of items:", items?.length);

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        // Validate required fields
        if (!date || !documentNumber || !customerName || !salesChannel || !shippingAddress || !billingAddress || !items || !Array.isArray(items) || items.length === 0) {
            await session.abortTransaction();
            return res.json(new ApiResponse(400, null, "All required fields are missing or items array is empty"));
        }

        // Validate each item
        for (const item of items) {
            if ((!item.itemSku && (!item.product && !item.productGroup)) || !item.unitsQuantity || !item.packQuantity || !item.amount) {
                await session.abortTransaction();
                return res.json(new ApiResponse(400, null, `Invalid item data: ${JSON.stringify(item)}`));
            }
        }

        // Find customer once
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

        // Separate products and product groups
        const productSkus = [];
        const productGroupIds = [];
        const productIds = [];

        items.forEach(item => {
            if (item.itemSku) {
                productSkus.push(item.itemSku);
            }
            if (item.product) {
                productIds.push(item.product);
            }
            if (item.productGroup) {
                productGroupIds.push(item.productGroup);
            }
        });

        // Fetch products and product groups in parallel
        const [products, productGroups] = await Promise.all([
            Product.find({
                $or: [
                    { sku: { $in: productSkus } },
                    { _id: { $in: productIds } }
                ]
            }).session(session),
            ProductGroup.find({ _id: { $in: productGroupIds } })
                .populate('products')
                .session(session)
        ]);

        // Create maps for easy lookup
        const productMap = new Map();
        products.forEach(product => {
            productMap.set(product.sku, product);
            productMap.set(product._id.toString(), product);
        });

        const productGroupMap = new Map();
        productGroups.forEach(group => {
            productGroupMap.set(group._id.toString(), group);
        });

        // Validate all items exist and have sufficient stock
        for (const item of items) {
            let itemEntity = null;

            if (item.productGroup) {
                // Validate product group
                itemEntity = productGroupMap.get(item.productGroup);
                if (!itemEntity) {
                    await session.abortTransaction();
                    return res.json(new ApiResponse(400, null, `Product group with ID ${item.productGroup} not found`));
                }

                // Check stock for all products in the group
                for (const product of itemEntity.products) {
                    if (product.stockLevel < item.totalQuantity) {
                        await session.abortTransaction();
                        return res.json(new ApiResponse(400, null, `Insufficient stock for product ${product.ProductName} in group ${itemEntity.name}. Required: ${item.totalQuantity}, Available: ${product.stockLevel}`));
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
                    await session.abortTransaction();
                    return res.json(new ApiResponse(400, null, `Product with SKU ${item.itemSku} not found`));
                }

                if (itemEntity.stockLevel < item.totalQuantity) {
                    await session.abortTransaction();
                    return res.json(new ApiResponse(400, null, `Insufficient stock for product ${itemEntity.ProductName}. Required: ${item.totalQuantity}, Available: ${itemEntity.stockLevel}`));
                }
            }
        }

        // Calculate net terms once
        const netTermDate = date;
        const netTermsDays = parseInt(customerDoc.netTerms?.replace(/\D/g, '')) || 0;
        const dueDate = AddDays(netTermDate, netTermsDays);

        // Create all sales orders in bulk
        const salesOrders = items.map(item => {
            const baseOrder = {
                date: date,
                documentNumber: documentNumber,
                customerName: customerName,
                customer: customerDoc._id,
                salesChannel: salesChannel,
                trackingNumber: trackingNumber || '',
                shippingAddress: shippingAddress,
                billingAddress: billingAddress,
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
                // Product group order
                const productGroup = productGroupMap.get(item.productGroup);
                return {
                    ...baseOrder,
                    productGroup: item.productGroup,
                    itemSku: productGroup.sku,
                    productName: productGroup.name,
                    type: 'group'
                };
            } else {
                // Individual product order
                let product = null;
                if (item.product) {
                    product = productMap.get(item.product);
                } else if (item.itemSku) {
                    product = productMap.get(item.itemSku);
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

        const savedOrders = await SalesOrder.insertMany(salesOrders, { session });
        console.log(`Created ${savedOrders.length} sales orders`);

        // Create net terms in bulk
        const netTermsData = savedOrders.map(order => ({
            salesOrderId: order._id,
            customerId: customerDoc._id,
            netTerms: customerDoc.netTerms,
            dueDate: dueDate
        }));

        const createdNetTerms = await NetTerms.insertMany(netTermsData, { session });
        console.log(`Created ${createdNetTerms.length} net terms entries`);

        // Update product stock levels in bulk
        const productUpdates = [];
        const bulkProductOperations = [];

        for (const item of items) {
            if (item.productGroup) {
                // Update stock for all products in the group
                const productGroup = productGroupMap.get(item.productGroup);
                for (const product of productGroup.products) {
                    const quantityToDeduct = item.totalQuantity;

                    productUpdates.push({
                        sku: product.sku,
                        productName: product.ProductName,
                        groupName: productGroup.name,
                        oldStock: product.stockLevel,
                        newStock: product.stockLevel - quantityToDeduct,
                        deducted: quantityToDeduct,
                        type: 'group-product'
                    });

                    bulkProductOperations.push({
                        updateOne: {
                            filter: { _id: product._id },
                            update: { $inc: { stockLevel: -quantityToDeduct } }
                        }
                    });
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
                    const quantityToDeduct = item.totalQuantity;

                    productUpdates.push({
                        sku: product.sku,
                        productName: product.ProductName,
                        oldStock: product.stockLevel,
                        newStock: product.stockLevel - quantityToDeduct,
                        deducted: quantityToDeduct,
                        type: 'individual'
                    });

                    bulkProductOperations.push({
                        updateOne: {
                            filter: { _id: product._id },
                            update: { $inc: { stockLevel: -quantityToDeduct } }
                        }
                    });
                }
            }
        }

        // Execute bulk product update
        if (bulkProductOperations.length > 0) {
            await Product.bulkWrite(bulkProductOperations, { session });
            console.log(`Updated stock levels for ${bulkProductOperations.length} product entries`);
        }

        // Log stock updates for debugging
        console.log("Stock level updates:", productUpdates);

        // Clear customer cart
        try {
            await Cart.findOneAndUpdate(
                { customer: customerDoc._id },
                { $set: { cartItems: [] } },
                { session }
            );
            console.log("Cleared customer cart");
        } catch (cartError) {
            console.warn("Could not clear cart, but order was created:", cartError.message);
            // Don't fail the entire request if cart clearing fails
        }



        await session.commitTransaction();
        console.log("Bulk sales order creation completed successfully");

        await sendMail(
            'Bulk Sales Orders Created',
            customerDoc.customerEmail,
            buildBulkSalesOrderCreatedHtmlTemplate(savedOrders, {
                documentNumber,
                customerName,
                salesChannel,
                date,
                trackingNumber,
                customerPO,
                shippingAddress,
                billingAddress,
                comments,
                summary: {
                    individualProducts: items.filter(item => !item.productGroup).length,
                    productGroups: items.filter(item => item.productGroup).length,
                    totalOrders: savedOrders.length
                }
            })
        );



        const responseData = {
            orders: savedOrders,
            netTerms: createdNetTerms,
            documentNumber: documentNumber,
            totalOrders: savedOrders.length,
            stockUpdates: productUpdates,
            summary: {
                individualProducts: items.filter(item => !item.productGroup).length,
                productGroups: items.filter(item => item.productGroup).length
            }
        };

        res.json(new ApiResponse(200, responseData, `Successfully created ${savedOrders.length} sales orders`));

    } catch (error) {
        await session.abortTransaction();
        console.error("Error in bulk sales order creation:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    } finally {
        session.endSession();
    }
};


// Get all sales orders with optional filtering
const getSalesOrders = async (req, res) => {
    // await SalesOrder.deleteMany({});
    // return
    try {
        const {
            page = 1,
            // limit = 10,
            documentNumber,
            customerName,
            startDate,
            endDate,
            itemSku
        } = req.query;

        // Build match stage for filtering
        let matchStage = {};
        if (documentNumber) matchStage.documentNumber = new RegExp(documentNumber, 'i');
        if (customerName) matchStage.customerName = new RegExp(customerName, 'i');
        if (itemSku) matchStage.itemSku = new RegExp(itemSku, 'i');
        if (startDate || endDate) {
            matchStage.date = {};
            if (startDate) matchStage.date.$gte = new Date(startDate);
            if (endDate) matchStage.date.$lte = new Date(endDate);
        }

        // Aggregate pipeline
        const salesOrders = await SalesOrder.aggregate([
            { $match: matchStage },
            // Group by documentNumber
            {
                $group: {
                    _id: "$documentNumber",
                    // Get the first document for each documentNumber
                    doc: { $first: "$$ROOT" }
                }
            },
            // Replace the root with the first document
            { $replaceRoot: { newRoot: "$doc" } },
            // Sort by date
            { $sort: { createdAt: -1 } },
            // Skip for pagination
            // { $skip: (page - 1) * limit },
            // // Limit results
            // { $limit: parseInt(limit) }
        ]);

        // Get total count of unique documents
        const totalPipeline = [
            { $match: matchStage },
            { $group: { _id: "$documentNumber" } },
            { $count: "total" }
        ];
        const totalResult = await SalesOrder.aggregate(totalPipeline);
        const total = totalResult.length > 0 ? totalResult[0].total : 0;

        res.json(new ApiResponse(200, {
            salesOrders,
            total,
            page: parseInt(page),
        }, "Unique sales orders retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get a single sales order by ID
const getSalesOrder = async (req, res) => {
    try {
        const salesOrder = await SalesOrder.findById(req.params.id);
        console.log("salesOrder", salesOrder)
        if (!salesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }
        res.json(new ApiResponse(200, salesOrder, "Sales order retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get sales orders by customer
const getSalesOrderByCustomer = async (req, res) => {
    try {
        const rawParam = req.params.customer;
        const customerName = decodeURIComponent(rawParam).trim();

        console.log("Raw parameter:", rawParam);
        console.log("Decoded customer name:", customerName);

        // First, check what customer names exist in the database
        const allCustomers = await SalesOrder.distinct('customerName');
        console.log("Available customers:", allCustomers);

        const salesOrders = await SalesOrder.aggregate([
            {
                $match: {
                    customerName: { $regex: new RegExp(`^${customerName}$`, 'i') }
                }
            },
            {
                $group: {
                    _id: "$documentNumber",
                    doc: { $first: "$$ROOT" }
                }
            },
            { $replaceRoot: { newRoot: "$doc" } },
            { $sort: { date: -1 } }
        ]);

        console.log("Found orders:", salesOrders.length);

        if (!salesOrders || salesOrders.length === 0) {
            return res.json(new ApiResponse(404, null, "Sales orders not found"));
        }

        res.json(new ApiResponse(200, salesOrders, "Unique sales orders retrieved successfully"));
    } catch (error) {
        console.error("Error in getSalesOrderByCustomer:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


//get products by-sales order
const getProductsBySalesOrderNumber = async (req, res) => {
    try {
        const salesOrders = await SalesOrder.aggregate([
            {
                $match: { documentNumber: req.params.documentNumber },
            },
            {
                $sort: { date: -1 },
            },
            {
                $lookup: {
                    from: "products",
                    localField: "itemSku",
                    foreignField: "sku",
                    as: "product",
                },
            },
            {
                $lookup: {
                    from: "productgroups",
                    localField: "itemSku",
                    foreignField: "sku",
                    as: "productGroup",
                },
            },
            {
                $addFields: {
                    // Determine if it's a product or product group
                    isProductGroup: { $gt: [{ $size: "$productGroup" }, 0] },
                    // Get the actual product/group data
                    productData: {
                        $cond: {
                            if: { $gt: [{ $size: "$productGroup" }, 0] },
                            then: { $arrayElemAt: ["$productGroup", 0] },
                            else: { $arrayElemAt: ["$product", 0] }
                        }
                    }
                }
            },
            {
                $addFields: {
                    taxApplied: {
                        $cond: {
                            if: "$isProductGroup",
                            then: "$productData.taxable",
                            else: "$productData.taxable"
                        }
                    },
                    taxPercentages: {
                        $cond: {
                            if: "$isProductGroup",
                            then: {
                                $cond: {
                                    if: "$productData.taxable",
                                    then: "$productData.taxPercentages",
                                    else: 0
                                }
                            },
                            else: {
                                $cond: {
                                    if: "$productData.taxable",
                                    then: "$productData.taxPercentages",
                                    else: 0
                                }
                            }
                        }
                    },
                    // Add image URL based on type
                    imageUrl: {
                        $cond: {
                            if: "$isProductGroup",
                            then: {
                                $concat: [
                                    "https://",
                                    process.env.S3_BUCKET_NAME,
                                    ".s3.",
                                    process.env.AWS_REGION,
                                    ".amazonaws.com/product-group-images/",
                                    {
                                        $cond: {
                                            if: "$productData.thumbnail",
                                            then: "$productData.thumbnail",
                                            else: { $concat: ["$itemSku", "_1.jpg"] }
                                        }
                                    }
                                ]
                            },
                            else: {
                                $concat: [
                                    "https://",
                                    process.env.S3_BUCKET_NAME,
                                    ".s3.",
                                    process.env.AWS_REGION,
                                    ".amazonaws.com/product-images/",
                                    {
                                        $cond: {
                                            if: { $gt: [{ $size: { $filter: { input: "$productData.images", as: "img", cond: { $regexMatch: { input: "$$img", regex: "_1" } } } } }, 0] },
                                            then: { $arrayElemAt: [{ $filter: { input: "$productData.images", as: "img", cond: { $regexMatch: { input: "$$img", regex: "_1" } } } }, 0] },
                                            else: { $cond: { if: { $gt: [{ $size: "$productData.images" }, 0] }, then: { $arrayElemAt: ["$productData.images", 0] }, else: { $concat: ["$itemSku", "_1.jpg"] } } }
                                        }
                                    }
                                ]
                            }
                        }
                    },
                    productName: {
                        $cond: {
                            if: "$isProductGroup",
                            then: "$productData.name",
                            else: "$productData.ProductName"
                        }
                    }
                }
            },
            {
                $project: {
                    customerName: 1,
                    documentNumber: 1,
                    date: 1,
                    itemSku: 1,
                    productName: 1,
                    packQuantity: 1,
                    packType: 1,
                    unitsQuantity: 1,
                    totalQuantity: 1,
                    amount: 1,
                    finalAmount: 1,
                    salesChannel: 1,
                    trackingNumber: 1,
                    shippingAddress: 1,
                    billingAddress: 1,
                    customerPO: 1,
                    comments: 1,
                    discountType: 1,
                    discountPercentages: 1,
                    taxApplied: 1,
                    taxPercentages: 1,
                    isProductGroup: 1,
                    imageUrl: 1,
                    createdAt: 1
                },
            },
        ]);

        if (!salesOrders || salesOrders.length === 0) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        res.json(
            new ApiResponse(200, salesOrders, "Sales order retrieved successfully")
        );
    } catch (error) {
        console.error("Error retrieving sales order products:", error);
        throw new ApiError(
            error.statusCode || 500,
            error.message || "Internal server error"
        );
    }
};


// Update a sales order
const updateSalesOrder = async (req, res) => {

    // const {}
    try {

        cconsole.log("req.body", req.body)

        const salesOrder = await SalesOrder.updateMany(
            { documentNumber: req.params.id },
            req.body,
            { new: true, runValidators: true }
        );

        if (!salesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        res.json(new ApiResponse(200, salesOrder, "Sales order updated successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const updateSalesOrderItem = async (req, res) => {
    try {
        const { id } = req.params; // This will be the row _id
        const updateData = req.body;

        console.log("req.body update data", updateData)

        // Validate the ID format (assuming MongoDB ObjectId)
        if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.json(new ApiResponse(400, null, "Invalid sales order item ID"));
        }

        // Validate required fields
        if (updateData.packQuantity && updateData.packQuantity <= 0) {
            return res.json(new ApiResponse(400, null, "Pack quantity must be greater than 0"));
        }

        if (updateData.unitsQuantity && updateData.unitsQuantity <= 0) {
            return res.json(new ApiResponse(400, null, "Units quantity must be greater than 0"));
        }

        // Update the specific sales order item by its _id
        const salesOrder = await SalesOrder.findByIdAndUpdate(
            id,
            updateData,
            {
                new: true,
                runValidators: true
            }
        );

        const stoks = req.body.packQuantity * req.body.unitsQuantity
        const product = await Product.findOne({ sku: req.body.itemSku });

        if (product) {
            product.stockLevel -= stoks;
            await product.save();
        }

        if (!salesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order item not found"));
        }

        res.json(new ApiResponse(200, salesOrder, "Sales order item updated successfully"));
    } catch (error) {
        console.error("Update sales order error:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


// Delete a sales order
const deleteSalesOrder = async (req, res) => {
    try {
        const { id } = req.params;

        // Check if the sales order exists first
        const existingSalesOrder = await SalesOrder.findById(id);
        if (!existingSalesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        // Delete the sales order
        const result = await SalesOrder.deleteOne({ _id: id });

        // Check if the deletion was actually successful
        if (result.deletedCount === 0) {
            return res.json(new ApiResponse(400, null, "Failed to delete sales order"));
        }

        console.log("Sales order deleted successfully:", { id, deletedCount: result.deletedCount });

        res.json(new ApiResponse(200, { deletedId: id }, "Sales order deleted successfully"));
    } catch (error) {
        console.error("Error deleting sales order:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


const importSalesOrders = async (req, res) => {
    try {
        const file = req.file;
        if (!file) {
            return res.status(400).json({ error: "No file uploaded" });
        }

        const filePath = file.path;
        const rows = [];

        // Step 1: Read raw CSV
        await new Promise((resolve, reject) => {
            fs.createReadStream(filePath)
                .pipe(csv({ headers: false })) // Don't auto-use first row as header
                .on("data", (row) => rows.push(row))
                .on("end", resolve)
                .on("error", reject);
        });

        if (rows.length < 4) {
            return res.status(400).json({ error: "CSV does not have enough rows" });
        }

        // Step 2: Find the actual header row (look for "Date" in the first column)
        let headerRowIndex = -1;
        for (let i = 0; i < rows.length; i++) {
            if (rows[i][0] === "Date") {
                headerRowIndex = i;
                break;
            }
        }

        if (headerRowIndex === -1) {
            return res.status(400).json({ error: "Could not find header row with 'Date' column" });
        }

        // Get headers from the identified row
        const headers = Object.values(rows[headerRowIndex]).map((h) => h.trim());

        // Data starts from the row after the header
        const dataRows = rows.slice(headerRowIndex + 1);

        const salesOrders = [];

        for (const rowObj of dataRows) {
            // Skip empty rows
            if (!rowObj || !rowObj[0] || rowObj[0].trim() === "") continue;

            const row = {};
            headers.forEach((header, idx) => {
                row[header] = rowObj[idx] || "";
            });

            // Skip rows that don't have essential data
            if (!row.Date || !row["Document Number"] || !row.Item) continue;

            // Extract numbers from pack description (e.g., "Pack of 6" → 6)
            const packText = row.Units || "";
            let packQty = 0;

            // Handle different pack formats
            if (packText.toLowerCase().includes("pack of")) {
                packQty = parseInt(packText.replace(/\D/g, "")) || 0;
            } else if (packText.toLowerCase().includes("carton of")) {
                packQty = parseInt(packText.replace(/\D/g, "")) || 0;
            } else if (packText.toLowerCase() === "each") {
                packQty = 1;
            } else {
                // Default to 1 if we can't determine
                packQty = 1;
            }

            const qty = Number(row.Quantity) || 0;
            const amount = Number(row.Amount) || 0;

            // Clean up addresses - they might have newlines
            // const shippingAddress = (row["Shipping Address"] || "").replace(/\n/g, ", ");
            // const billingAddress = (row["Billing Address"] || "").replace(/\n/g, ", ");

            const shippingAddress = {
                shippingAddressLineOne: (row["Shipping Address"] || "").replace(/\n/g, ", ")
            };

            const billingAddress = {
                billingAddressLineOne: (row["Billing Address"] || "").replace(/\n/g, ", ")
            };

            const salesOrderData = {
                date: new Date(row.Date),
                documentNumber: row["Document Number"],
                customerName: row.Name,
                salesChannel: row["Sales Channel"],
                trackingNumber: row["Tracking #1"] || null,
                shippingAddress: shippingAddress,
                billingAddress: billingAddress,
                customerPO: row["Customer PO#"] || null,
                itemSku: row.Item,
                packQuantity: packQty,
                unitsQuantity: qty,
                amount: amount,
                packType: row.Units || null,
            };


            // console.log(`product with sku ${row.Item} updated successfully`, updatedProduct);

            try {

                const savedOrder = await SalesOrder.create(salesOrderData);

                if (!savedOrder) {
                    return res.status(400).json({ error: `Error creating sales order with document number ${row["Document Number"]}` });
                }

                const updatedProduct = await Product.findOne({ sku: row.Item });
                if (updatedProduct) {
                    updatedProduct.stockLevel -= qty;
                    await updatedProduct.save();
                }

                // Create NetTerms for this order
                const addDays = (date, days) => {
                    const result = new Date(date);
                    result.setDate(result.getDate() + parseInt(days));
                    return result;
                };

                const customer = await User.findOne({ customerName: row.Name });
                if (customer) {
                    console.log("customet noyt found for tghe sales order with document number", row["Document Number"]);

                    const netTermDate = savedOrder.date;
                    const netTermsDays = customer.netTerms ? parseInt(customer.netTerms.replace(/\D/g, '')) : 0;
                    const dueDate = addDays(netTermDate, netTermsDays);

                    await NetTerms.create({
                        salesOrderId: savedOrder._id,
                        customerId: customer._id,
                        netTerms: customer.netTerms,
                        dueDate: dueDate
                    });
                }


                console.log(`Product with SKU ${row.Item} updated successfully`);
                // importedCount++;
            } catch (error) {
                console.error(`Error creating sales order for ${row["Document Number"]}:`, error);
            }
        }

        return res.json(new ApiResponse(200, null, ` sales orders imported successfully`));

        // if (salesOrders.length > 0) {
        //     await SalesOrder.insertMany(salesOrders);
        //     console.log(`✅ ${salesOrders.length} sales orders imported successfully!`);
        //     return res.json(new ApiResponse(200, null, `${salesOrders.length} sales orders imported successfully`));
        // } else {
        //     return res.json(new ApiResponse(400, null, "No valid records found in CSV"));
        // }
    } catch (err) {
        console.error("❌ Error importing sales orders:", err);
        return res.json(new ApiResponse(500, null, "Failed to import sales orders"));
    }
};

//  sales orders to CSV
const exportSalesOrders = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        let query = {};
        if (startDate || endDate) {
            query.date = {};
            if (startDate) query.date.$gte = new Date(startDate);
            if (endDate) query.date.$lte = new Date(endDate);
        }

        const salesOrders = await SalesOrder.find(query).sort({ date: -1 });

        if (salesOrders.length === 0) {
            return res.json(new ApiResponse(404, null, "No sales orders found"));
        }

        // Create the exact same header structure as the import CSV
        const headerRow1 = ',Order number,Customer Name,Dropdown Menu,Tracking Number,,,Text Field (Customer Gives PO number to add in Invoice),Item SKU,Pack Quantity,Units Quantity,Final Item Amount';
        const headerRow2 = ',,,,,,,,,,,';
        const headerRow3 = 'Date,Document Number,Name,Sales Channel,Tracking #1,Shipping Address,Billing Address,Customer PO#,Item,Units,Quantity,Amount';

        // Prepare CSV content with the exact same structure
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add data rows
        for (const order of salesOrders) {
            const row = [
                order.date,
                order.documentNumber || '',
                order.customerName || '',
                order.salesChannel || '',
                order.trackingNumber || '',
                order.shippingAddressLineOne || '',
                order.billingAddressLineOne || '',
                order.customerPO || '',
                order.itemSku || '',
                // Convert pack quantity back to descriptive format
                order.packQuantity === 1 ? 'Each' : `Pack of ${order.packQuantity}`,
                order.unitsQuantity || '',
                order.amount ? `${order.amount} ` : '0.00 ' // Add space after amount like in CSV
            ];

            // Escape fields that contain commas by wrapping in quotes
            const escapedRow = row.map(field => {
                const fieldString = String(field || '');
                if (fieldString.includes(',') || fieldString.includes('"') || fieldString.includes('\n')) {
                    return `"${fieldString.replace(/"/g, '""')}"`;
                }
                return fieldString;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=sales-orders-export.csv');

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting sales orders:', error);
        throw new ApiError(500, 'Failed to export sales orders');
    }
};

// Get sales statistics
const getSalesStats = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        let matchStage = {};
        if (startDate || endDate) {
            matchStage.date = {};
            if (startDate) matchStage.date.$gte = new Date(startDate);
            if (endDate) matchStage.date.$lte = new Date(endDate);
        }

        const stats = await SalesOrder.aggregate([
            { $match: matchStage },
            {
                $group: {
                    _id: null,
                    totalOrders: { $sum: 1 },
                    totalRevenue: { $sum: '$finalAmount' },
                    totalQuantity: { $sum: '$quantity' },
                    avgOrderValue: { $avg: '$finalAmount' }
                }
            }
        ]);

        const channelStats = await SalesOrder.aggregate([
            { $match: matchStage },
            {
                $group: {
                    _id: '$salesChannel',
                    count: { $sum: 1 },
                    revenue: { $sum: '$finalAmount' }
                }
            }
        ]);

        const topProducts = await SalesOrder.aggregate([
            { $match: matchStage },
            {
                $group: {
                    _id: '$itemSku',
                    count: { $sum: 1 },
                    revenue: { $sum: '$finalAmount' },
                    quantity: { $sum: '$quantity' }
                }
            },
            { $sort: { revenue: -1 } },
            { $limit: 10 }
        ]);


        res.json(new ApiResponse(200, {
            overall: stats[0] || {
                totalOrders: 0,
                totalRevenue: 0,
                totalQuantity: 0,
                avgOrderValue: 0
            },
            byChannel: channelStats,
            topProducts
        }, "Sales statistics retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getLatestDocumentNumber = async (req, res) => {
    try {
        const latestSalesOrder = await SalesOrder.findOne()
            .sort({ createdAt: -1 })
            .select('documentNumber createdAt')
            .lean();

        if (!latestSalesOrder) {
            return res.json(new ApiResponse(200, null, "No sales orders found"));
        }

        res.json(new ApiResponse(200, {
            documentNumber: latestSalesOrder.documentNumber,
            createdAt: latestSalesOrder.createdAt
        }, "Latest document number retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, 'Failed to retrieve latest document number');
    }
};

const getRecentPurchasesByCustomer = async (req, res) => {

    try {
        const customerName = req.user.customerName.trim();

        console.log("customer name :-", customerName)


        if (!customerName) {
            return res.json(new ApiResponse(400, null, "Customer name is required"));
        }

        // 🔹 Pagination and filters
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 5;
        const skip = (page - 1) * limit;
        const { from, to, sortBy, sortOrder } = req.query;

        // 🔹 Match conditions
        let matchStage = { customerName };

        if (from && to) {
            matchStage.date = { $gte: from, $lte: to };
        } else if (from) {
            matchStage.date = { $gte: from };
        } else if (to) {
            matchStage.date = { $lte: to };
        }

        // 🔹 Sorting
        let sortStage = { createdAt: -1 };
        if (sortBy === "productName") {
            sortStage = { "product.ProductName": sortOrder === "asc" ? 1 : -1 };
        } else if (sortBy === "price") {
            sortStage = { totalAmount: sortOrder === "asc" ? 1 : -1 };
        } else if (sortBy === "date") {
            sortStage = { date: sortOrder === "asc" ? 1 : -1 };
        }

        // 🔹 Aggregate pipeline for unique purchases with calculated total amounts
        const pipeline = [
            { $match: matchStage },
            {
                $addFields: {
                    // Calculate total for each line item
                    itemTotalAmount: {
                        $multiply: [
                            "$amount",
                            { $toDouble: { $ifNull: ["$packQuantity", "0"] } },
                            { $toDouble: { $ifNull: ["$unitsQuantity", "0"] } }
                        ]
                    },
                    itemTotalFinalAmount: {
                        $multiply: [
                            "$finalAmount",
                            { $toDouble: { $ifNull: ["$packQuantity", "0"] } },
                            { $toDouble: { $ifNull: ["$unitsQuantity", "0"] } }
                        ]
                    }
                }
            },
            {
                $group: {
                    _id: "$documentNumber",
                    documentNumber: { $first: "$documentNumber" },
                    date: { $first: "$date" },
                    customerName: { $first: "$customerName" },
                    salesChannel: { $first: "$salesChannel" },
                    trackingNumber: { $first: "$trackingNumber" },
                    shippingAddress: { $first: "$shippingAddress" },
                    billingAddress: { $first: "$billingAddress" },
                    customerPO: { $first: "$customerPO" },
                    createdAt: { $first: "$createdAt" },
                    // Sum all calculated amounts for this documentNumber
                    totalAmount: { $sum: "$itemTotalAmount" },
                    totalFinalAmount: { $sum: "$itemTotalFinalAmount" },
                    // Collect all items in this order
                    items: {
                        $push: {
                            itemSku: "$itemSku",
                            packQuantity: "$packQuantity",
                            packType: "$packType",
                            unitsQuantity: "$unitsQuantity",
                            amount: "$amount",
                            finalAmount: "$finalAmount",
                            itemTotalAmount: "$itemTotalAmount",
                            itemTotalFinalAmount: "$itemTotalFinalAmount",
                            discountType: "$discountType",
                            discountPercentages: "$discountPercentages"
                        }
                    },
                    // Keep first item info for backward compatibility
                    itemSku: { $first: "$itemSku" },
                    packQuantity: { $first: "$packQuantity" },
                    unitsQuantity: { $first: "$unitsQuantity" },
                    itemCount: { $sum: 1 } // Count number of items in order
                },
            },
            { $sort: sortStage },
            { $skip: skip },
            { $limit: limit },
            {
                $project: {
                    _id: 0,
                    documentNumber: 1,
                    date: 1,
                    itemSku: 1,
                    packQuantity: 1,
                    unitsQuantity: 1,
                    amount: "$totalAmount", // Use calculated total amount
                    finalAmount: "$totalFinalAmount", // Use calculated total final amount
                    createdAt: 1,
                    customerName: 1,
                    salesChannel: 1,
                    trackingNumber: 1,
                    shippingAddress: 1,
                    billingAddress: 1,
                    customerPO: 1,
                    items: 1, // Include all items with their calculated totals
                    itemCount: 1 // Number of items in this order
                },
            },
        ];

        const recentPurchases = await SalesOrder.aggregate(pipeline);

        // 🔹 Count unique total
        const totalPipeline = [
            { $match: matchStage },
            { $group: { _id: "$documentNumber" } },
            { $count: "total" },
        ];
        const totalResult = await SalesOrder.aggregate(totalPipeline);
        const totalOrders = totalResult.length > 0 ? totalResult[0].total : 0;

        if (!recentPurchases.length) {
            return res.json(
                new ApiResponse(
                    200,
                    {
                        orders: [],
                        pagination: {
                            currentPage: page,
                            totalPages: 0,
                            totalOrders: 0,
                            hasNext: false,
                            hasPrev: false,
                            limit,
                        },
                        filters: { from, to, sortBy, sortOrder },
                    },
                    "No recent purchases found for this customer"
                )
            );
        }

        // 🔹 Attach product info (for the first item in order)
        const purchasesWithProducts = await Promise.all(
            recentPurchases.map(async (purchase) => {
                const product = await Product.findOne({ sku: purchase.itemSku }).lean();

                if (product) {
                    purchase.product = product;
                    const sku1Images = (product.images || []).filter((img) => img.includes("_1"));

                    if (sku1Images.length > 0) {
                        purchase.product.imageUrl = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
                    } else {
                        purchase.product.imageUrl = null;
                    }
                } else {
                    purchase.product = null;
                }

                return purchase;
            })
        );

        // 🔹 Pagination info
        const totalPages = Math.ceil(totalOrders / limit);
        const hasNext = page < totalPages;
        const hasPrev = page > 1;

        // 🔹 Send response
        return res.json(
            new ApiResponse(
                200,
                {
                    orders: purchasesWithProducts,
                    pagination: {
                        currentPage: page,
                        totalPages,
                        totalOrders,
                        hasNext,
                        hasPrev,
                        limit,
                    },
                    filters: { from, to, sortBy, sortOrder },
                },
                "Unique recent purchases retrieved successfully"
            )
        );
    } catch (error) {
        console.error("Error retrieving recent purchases:", error);
        throw new ApiError(500, "Failed to retrieve recent purchases");
    }
};


const getSalesOrderByDocumentNumber = async (req, res) => {
    try {
        const salesOrder = await SalesOrder.findOne({ documentNumber: req.params.documentNumber }).lean();

        if (!salesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        res.json(new ApiResponse(200, salesOrder, "Sales order retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, 'Failed to retrieve sales order by document number');
    }
};

const getSalesOrdersByDocumentNumber = async (req, res) => {
    try {
        const salesOrder = await SalesOrder.find({ documentNumber: req.params.documentNumber }).lean();

        if (!salesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        res.json(new ApiResponse(200, salesOrder, "Sales order retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, 'Failed to retrieve sales order by document number');
    }
};

const getSalesOrderByDateFrame = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        if (!startDate || !endDate) {
            return res.json(new ApiResponse(400, null, "Start date and end date are required"));
        }

        // Since the date field is stored as string in "YYYY-MM-DD" format,
        // we can directly compare with the string values
        let matchStage = {
            date: {
                $gte: startDate,  // Use string directly
                $lte: endDate     // Use string directly
            }
        };

        console.log('Date filter:', matchStage); // Debug log

        // Aggregate pipeline - same structure as getSalesOrders
        const salesOrders = await SalesOrder.aggregate([
            { $match: matchStage },
            // Group by documentNumber to get unique sales orders
            {
                $group: {
                    _id: "$documentNumber",
                    // Get the first document for each documentNumber
                    doc: { $first: "$$ROOT" }
                }
            },
            // Replace the root with the first document
            { $replaceRoot: { newRoot: "$doc" } },
            // Sort by date
            { $sort: { date: -1 } }
        ]);

        console.log('Found sales orders:', salesOrders.length); // Debug log

        // Get total count of unique documents
        const totalPipeline = [
            { $match: matchStage },
            { $group: { _id: "$documentNumber" } },
            { $count: "total" }
        ];
        const totalResult = await SalesOrder.aggregate(totalPipeline);
        const total = totalResult.length > 0 ? totalResult[0].total : 0;

        res.json(new ApiResponse(200, {
            salesOrders,
            total,
            dateRange: {
                from: startDate,
                to: endDate
            }
        }, "Unique sales orders by date frame retrieved successfully"));
    } catch (error) {
        console.error('Error in getSalesOrderByDateFrame:', error);
        throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve sales orders by date frame");
    }
};

const exportSalesOrdersByDateFrame = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        let query = {};
        if (startDate || endDate) {
            query.date = {};
            if (startDate) query.date.$gte = new Date(startDate);
            if (endDate) query.date.$lte = new Date(endDate);
        }

        const salesOrders = await SalesOrder.find(query).sort({ date: -1 });

        if (salesOrders.length === 0) {
            return res.json(new ApiResponse(404, null, "No sales orders found"));
        }

        // Create the exact same header structure as the import CSV
        const headerRow1 = ',Order number,Customer Name,Dropdown Menu,Tracking Number,,,Text Field (Customer Gives PO number to add in Invoice),Item SKU,Pack Quantity,Units Quantity,Final Item Amount';
        const headerRow2 = ',,,,,,,,,,,';
        const headerRow3 = 'Date,Document Number,Name,Sales Channel,Tracking #1,Shipping Address,Billing Address,Customer PO#,Item,Units,Quantity,Amount';

        // Prepare CSV content with the exact same structure
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add data rows
        for (const order of salesOrders) {
            const row = [
                order.date,
                order.documentNumber || '',
                order.customerName || '',
                order.salesChannel || '',
                order.trackingNumber || '',
                order.shippingAddressLineOne || '',
                order.billingAddressLineOne || '',
                order.customerPO || '',
                order.itemSku || '',
                // Convert pack quantity back to descriptive format
                order.packQuantity === 1 ? 'Each' : `Pack of ${order.packQuantity}`,
                order.unitsQuantity || '',
                order.amount ? `${order.amount} ` : '0.00 ' // Add space after amount like in CSV
            ];

            // Escape fields that contain commas by wrapping in quotes
            const escapedRow = row.map(field => {
                const fieldString = String(field || '');
                if (fieldString.includes(',') || fieldString.includes('"') || fieldString.includes('\n')) {
                    return `"${fieldString.replace(/"/g, '""')}"`;
                }
                return fieldString;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=sales-orders-export.csv');

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting sales orders:', error);
        throw new ApiError(500, 'Failed to export sales orders');
    }
};

const exportSalesOrdersByDocumentNumber = async (req, res) => {
    try {
        const { documentNumber } = req.query;

        if (!documentNumber) {
            throw new ApiError(400, "Document number is required");
        }

        // Find all sales orders with the specified document number
        const salesOrders = await SalesOrder.find({ documentNumber }).sort({ date: -1 });

        if (salesOrders.length === 0) {
            return res.json(new ApiResponse(404, null, `No sales orders found with document number: ${documentNumber}`));
        }

        // Create the exact same header structure as the import CSV
        const headerRow1 = ',Order number,Customer Name,Dropdown Menu,Tracking Number,,,Text Field (Customer Gives PO number to add in Invoice),Item SKU,Pack Quantity,Units Quantity,Final Item Amount';
        const headerRow2 = ',,,,,,,,,,,';
        const headerRow3 = 'Date,Document Number,Name,Sales Channel,Tracking #1,Shipping Address,Billing Address,Customer PO#,Item,Units,Quantity,Amount';

        // Prepare CSV content with the exact same structure
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add data rows
        for (const order of salesOrders) {
            // Handle address formatting - extract line one from address objects
            const shippingAddressLineOne = order.shippingAddress?.line1 ||
                order.shippingAddress?.addressLine1 ||
                order.shippingAddress?.street ||
                '';

            const billingAddressLineOne = order.billingAddress?.line1 ||
                order.billingAddress?.addressLine1 ||
                order.billingAddress?.street ||
                '';

            const row = [
                order.date,
                order.documentNumber || '',
                order.customerName || '',
                order.salesChannel || '',
                order.trackingNumber || '',
                shippingAddressLineOne,
                billingAddressLineOne,
                order.customerPO || '',
                order.itemSku || '',
                // Convert pack quantity back to descriptive format
                order.packQuantity === 1 || order.packQuantity === '1' ? 'Each' : `Pack of ${order.packQuantity}`,
                order.unitsQuantity || '',
                order.finalAmount ? `${order.finalAmount} ` : (order.amount ? `${order.amount} ` : '0.00 ') // Add space after amount like in CSV
            ];

            // Escape fields that contain commas by wrapping in quotes
            const escapedRow = row.map(field => {
                const fieldString = String(field || '');
                if (fieldString.includes(',') || fieldString.includes('"') || fieldString.includes('\n')) {
                    return `"${fieldString.replace(/"/g, '""')}"`;
                }
                return fieldString;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=sales-orders-${documentNumber}.csv`);

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting sales orders by document number:', error);
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(500, 'Failed to export sales orders');
    }
};



export {
    createSalesOrder,
    getSalesOrders,
    getSalesOrder,
    getSalesOrderByCustomer,
    getProductsBySalesOrderNumber,
    updateSalesOrder,
    deleteSalesOrder,
    importSalesOrders,
    exportSalesOrders,
    getSalesStats,
    updateSalesOrderItem,
    getLatestDocumentNumber,
    getRecentPurchasesByCustomer,
    getSalesOrderByDocumentNumber,
    getSalesOrdersByDocumentNumber,
    getSalesOrderByDateFrame,
    exportSalesOrdersByDateFrame,
    createBulkSalesOrder,
    exportSalesOrdersByDocumentNumber,
    AddProductToSalesOrder
};