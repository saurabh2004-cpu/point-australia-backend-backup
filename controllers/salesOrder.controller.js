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
import { buildBulkSalesOrderCreatedHtmlTemplate, formatAddress, sendMail } from '../utils/helper.js';
import Cart from '../models/Cart.schema.js';
import path, { dirname, parse } from 'path';
import { Worker } from 'worker_threads';
import { fileURLToPath } from 'url';
import os from 'os';
import axios from 'axios';
import Tax from '../models/tax.schema.js';
import PDFDocument from "pdfkit";
import MinimumOrderValue from '../models/minimumOrderValue.schema.js';
import { lookup } from 'dns';
import BestSeller from '../models/bestSellingProducts.schema.js';



const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);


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

const createSalesOrder = async (req, res) => {
    const {
        date,
        documentNumber,
        customerName,
        salesChannel,
        trackingNumber,
        shippingAddress,
        billingAddress,
        customerPO,
        itemSku,
        unitsQuantity,
        packQuantity,
        packType,
        comments,
        amount,
        isProductGroup,
        customerNumber,
        shippingRate,
        subTotal,
        taxAmount,
        totalAmount
    } = req.body;

    console.log("Creating sales order with datas:", req.body);

    try {
        // Validation
        if (!date || !documentNumber || !customerName || !salesChannel ||
            !shippingAddress || !billingAddress || !itemSku || !unitsQuantity ||
            !packQuantity || !amount || !customerNumber) {
            return res.json(new ApiResponse(400, null, "All required fields are missing"));
        }

        const existingSalesOrder = await SalesOrder.findOne({ documentNumber });
        if (existingSalesOrder) {
            return res.json(new ApiResponse(400, null, `Sales order with document number "${documentNumber}" already exists`));
        }

        let item = null;
        let product = null;
        let productGroup = null;
        let taxable = false;
        let taxPercentages = 0;

        // Handle product group vs individual product
        if (isProductGroup) {
            productGroup = await ProductGroup.findOne({ sku: itemSku });
            if (!productGroup) {
                return res.json(new ApiResponse(404, null, `Product group with SKU "${itemSku}" not found`));
            }
            item = productGroup;
            taxable = productGroup.taxable || false;
            taxPercentages = productGroup.taxPercentages || 0;
            console.log("Processing product group:", productGroup.name, "Price:", productGroup.price);
        } else {
            product = await Product.findOne({ sku: itemSku });
            if (!product) {
                return res.json(new ApiResponse(404, null, `Product with SKU "${itemSku}" not found`));
            }
            item = product;
            taxable = product.taxable || false;
            taxPercentages = product.taxPercentages || 0;
            console.log("Processing product:", product.ProductName, "Price:", product.eachPrice);
        }

        // Find customer
        const customer = await User.findOne({ customerId: customerNumber });
        if (!customer) {
            return res.json(new ApiResponse(404, null, `Customer "${customerName}" not found`));
        }

        console.log("Found customer:", customer.customerName, "Shipping rate from frontend:", shippingRate);

        // Parse quantities
        const packQty = parseFloat(packQuantity);
        const unitsQty = parseFloat(unitsQuantity);
        const unitPrice = parseFloat(amount);

        if (isNaN(packQty) || packQty <= 0) {
            return res.json(new ApiResponse(400, null, "Invalid pack quantity"));
        }
        if (isNaN(unitsQty) || unitsQty <= 0) {
            return res.json(new ApiResponse(400, null, "Invalid units quantity"));
        }
        if (isNaN(unitPrice) || unitPrice <= 0) {
            return res.json(new ApiResponse(400, null, "Invalid unit price"));
        }

        const totalQuantity = packQty * unitsQty;

        // Parse amounts from frontend (already calculated)
        const parsedSubTotal = parseFloat(subTotal) || 0;
        const parsedTaxAmount = parseFloat(taxAmount) || 0;
        const parsedShippingRate = parseFloat(shippingRate) || 0;
        const parsedTotalAmount = parseFloat(totalAmount) || 0;

        console.log("Amounts from frontend:", {
            unitPrice,
            totalQuantity,
            subTotal: parsedSubTotal,
            taxAmount: parsedTaxAmount,
            taxPercentages,
            shippingRate: parsedShippingRate,
            totalAmount: parsedTotalAmount
        });

        // Validate amounts (optional - you can add validation if needed)
        // For example, verify that subTotal = unitPrice * totalQuantity
        const calculatedSubTotal = unitPrice * totalQuantity;
        if (Math.abs(calculatedSubTotal - parsedSubTotal) > 0.01) {
            console.warn(`Subtotal mismatch: Calculated ${calculatedSubTotal}, Received ${parsedSubTotal}`);
        }

        // Check stock availability
        if (!isProductGroup && product) {
            if (product.stockLevel < totalQuantity) {
                return res.json(new ApiResponse(400, null,
                    `Insufficient stock. Available: ${product.stockLevel}, Required: ${totalQuantity}`));
            }
        } else if (isProductGroup && productGroup && productGroup.products) {
            // Check stock for all products in the group
            for (const groupProduct of productGroup.products) {
                const individualProduct = await Product.findById(groupProduct.product);
                if (individualProduct) {
                    const requiredQuantity = totalQuantity * (groupProduct.unitsQuantity || 1);
                    if (individualProduct.stockLevel < requiredQuantity) {
                        return res.json(new ApiResponse(400, null,
                            `Insufficient stock for ${individualProduct.sku}. Available: ${individualProduct.stockLevel}, Required: ${requiredQuantity}`));
                    }
                }
            }
        }

        // Create sales order - USE AMOUNTS FROM FRONTEND
        const salesOrder = new SalesOrder({
            date: date || new Date().toISOString().split('T')[0],
            documentNumber: documentNumber,
            customerNumber: customerNumber,
            customerName: customerName,
            salesChannel: salesChannel,
            trackingNumber: trackingNumber || '',
            shippingAddress: shippingAddress,
            billingAddress: billingAddress,
            customerPO: customerPO || '',
            itemSku: itemSku,
            packQuantity: packQuantity.toString(),
            packType: packType,
            unitsQuantity: unitsQuantity.toString(),
            amount: unitPrice,
            subTotal: parsedSubTotal,
            taxAmount: parsedTaxAmount,
            shippingRate: parsedShippingRate,
            totalAmount: parsedTotalAmount,
            finalAmount: unitPrice,
            comments: comments || ''
        });

        const savedOrder = await salesOrder.save();
        if (!savedOrder) {
            return res.json(new ApiResponse(500, null, "Failed to save sales order"));
        }

        console.log("Sales order saved successfully:", savedOrder._id);

        // Create net terms
        const netTermDate = savedOrder.date;
        const netTermsDays = parseInt(customer.netTerms?.replace(/\D/g, '')) || 0;
        const dueDate = AddDays(netTermDate, netTermsDays);

        const netterms = await NetTerms.create({
            salesOrderId: savedOrder._id,
            customerId: customer._id,
            netTerms: customer.netTerms,
            dueDate: dueDate
        });

        if (!netterms) {
            console.warn("Net terms creation failed, but sales order was created");
        }

        // Update stock levels
        if (!isProductGroup && product) {
            // For individual products
            product.stockLevel -= totalQuantity;
            await product.save();
            console.log("Updated stock for product:", product.sku, "New stock:", product.stockLevel);
        } else if (isProductGroup && productGroup && productGroup.products) {
            // For product groups, deduct stock from all products in the group
            for (const groupProduct of productGroup.products) {
                const individualProduct = await Product.findById(groupProduct.product);
                if (individualProduct) {
                    const requiredQuantity = totalQuantity * (groupProduct.unitsQuantity || 1);
                    individualProduct.stockLevel -= requiredQuantity;
                    await individualProduct.save();
                    console.log(`Updated stock for ${individualProduct.sku}, Deducted: ${requiredQuantity}, New stock: ${individualProduct.stockLevel}`);
                }
            }
        }

        res.json(new ApiResponse(200, savedOrder, "Sales order created successfully"));

    } catch (error) {
        console.error("Error in createSalesOrder:", error);
        return res.json(new ApiResponse(500, null, error.message || "Internal server error"));
    }
};


const AddProductToSalesOrder = async (req, res) => {
    const {
        date, documentNumber, customerName, customerNumber, salesChannel,
        trackingNumber, shippingAddress, billingAddress, customerPO,
        itemSku, unitsQuantity, packQuantity, packType, amount,
        comments, discountType, discountPercentages, finalAmount,
        isProductGroup, shippingRate
    } = req.body;

    console.log("req.bodyyyy", req.body);

    try {
        if (!date || !documentNumber || !customerName || !customerNumber || !salesChannel || !shippingAddress || !billingAddress || !itemSku || !unitsQuantity || !packQuantity || !amount) {
            return res.json(new ApiResponse(400, null, "All Fields are required"));
        }

        let item = null;
        let product = null;
        let productGroup = null;
        let taxable = false;
        let taxPercentages = 0;

        // Handle product group vs individual product
        if (isProductGroup) {
            productGroup = await ProductGroup.findOne({ sku: itemSku });
            if (!productGroup) {
                return res.json(new ApiResponse(400, null, "Product group not found"));
            }
            item = productGroup;
            taxable = productGroup.taxable || false;
            taxPercentages = productGroup.taxPercentages || 0;
            console.log("Processing product group:", productGroup.name);
        } else {
            product = await Product.findOne({ sku: itemSku });
            if (!product) {
                return res.json(new ApiResponse(400, null, "Product not found"));
            }
            item = product;
            taxable = product.taxable || false;
            taxPercentages = product.taxPercentages || 0;
        }

        let customer = await User.findOne({ customerId: customerNumber }).populate('netTerms');
        if (!customer) {
            customer = await User.findOne({ _id: customerNumber });
        }
        if (!customer) {
            return res.json(new ApiResponse(400, null, "Customer not found"));
        }

        // STEP 1: Calculate subtotal, taxAmount, and totalAmount for this item
        const itemSubTotal = parseFloat(unitsQuantity) * parseFloat(packQuantity) * parseFloat(amount);
        let itemTaxAmount = 0;

        if (taxable && taxPercentages > 0) {
            itemTaxAmount = (itemSubTotal * taxPercentages) / 100;
        }

        const itemTotalAmount = itemSubTotal + itemTaxAmount;

        console.log("Item calculations:", {
            itemSubTotal,
            itemTaxAmount,
            itemTotalAmount
        });

        // STEP 2: Get existing totals from other items in the same document number
        const existingOrdersWithSameDoc = await SalesOrder.find({
            documentNumber: documentNumber,
            itemSku: { $ne: itemSku } // Exclude current item if updating
        });

        let existingSubTotal = existingOrdersWithSameDoc[0]?.subTotal || 0;
        let existingTaxAmount = existingOrdersWithSameDoc[0]?.taxAmount || 0;
        let existingTotalAmount = existingOrdersWithSameDoc[0]?.totalAmount || 0;
        const existingShippingRate = existingOrdersWithSameDoc[0]?.shippingRate || 0;

        // existingOrdersWithSameDoc.forEach(order => {
        //     existingSubTotal += order.subTotal || 0;
        //     existingTaxAmount += order.taxAmount || 0;
        //     existingTotalAmount += order.totalAmount || 0;
        // });

        console.log("Existing totals:", {
            existingSubTotal,
            existingTaxAmount,
            existingTotalAmount
        });

        // STEP 3: Calculate new cumulative totals
        const newCumulativeSubTotal = existingSubTotal + itemSubTotal;
        const newCumulativeTaxAmount = existingTaxAmount + itemTaxAmount;
        const newCumulativeTotalAmount = newCumulativeSubTotal + newCumulativeTaxAmount + existingShippingRate;

        console.log("New cumulative totals:", {
            newCumulativeSubTotal,
            newCumulativeTaxAmount,
            newCumulativeTotalAmount
        });

        // Check if the product already exists in this sales order
        const existingSalesOrder = await SalesOrder.findOne({
            documentNumber: documentNumber,
            itemSku: itemSku
        });

        let savedOrder;
        let oldQuantity = 0;
        let oldItemSubTotal = 0;
        let oldItemTaxAmount = 0;

        if (existingSalesOrder) {
            // Product already exists in this order - UPDATE it
            console.log("Existing sales order found, updating...");

            // Store old values to adjust totals
            oldItemSubTotal = existingSalesOrder.subTotal || 0;
            oldItemTaxAmount = existingSalesOrder.taxAmount || 0;

            if (!isProductGroup) {
                oldQuantity = parseFloat(existingSalesOrder.packQuantity) * parseFloat(existingSalesOrder.unitsQuantity);
            }

            // Update the existing order with new item-level calculations
            existingSalesOrder.packType = packType;
            existingSalesOrder.packQuantity = packQuantity;
            existingSalesOrder.unitsQuantity = unitsQuantity;
            existingSalesOrder.amount = amount;
            existingSalesOrder.finalAmount = finalAmount || amount;
            existingSalesOrder.discountType = discountType || null;
            existingSalesOrder.discountPercentages = discountPercentages || '0';
            existingSalesOrder.comments = comments || '';
            existingSalesOrder.trackingNumber = trackingNumber || '';
            existingSalesOrder.shippingAddress = shippingAddress;
            existingSalesOrder.billingAddress = billingAddress;
            existingSalesOrder.customerPO = customerPO;
            existingSalesOrder.shippingRate = existingShippingRate;

            // Set item-level totals
            existingSalesOrder.subTotal = itemSubTotal;
            existingSalesOrder.taxAmount = itemTaxAmount;
            existingSalesOrder.totalAmount = itemTotalAmount;

            savedOrder = await existingSalesOrder.save();

            // Adjust stock only for individual products
            if (!isProductGroup && product) {
                const newQuantity = parseFloat(packQuantity) * parseFloat(unitsQuantity);
                const stockAdjustment = oldQuantity - newQuantity;
                product.stockLevel += stockAdjustment;
                await product.save();
                console.log("Updated stock for individual product:", product.sku, "New stock:", product.stockLevel);
            }

            // STEP 4: Update all other orders with the same document number
            const adjustedSubTotal = newCumulativeSubTotal - oldItemSubTotal;
            const adjustedTaxAmount = newCumulativeTaxAmount - oldItemTaxAmount;
            const adjustedTotalAmount = adjustedSubTotal + adjustedTaxAmount + existingShippingRate;

            await SalesOrder.updateMany(
                {
                    documentNumber: documentNumber,
                    _id: { $ne: savedOrder._id } // Don't update the current order again
                },
                {
                    $set: {
                        subTotal: adjustedSubTotal,
                        taxAmount: adjustedTaxAmount,
                        totalAmount: adjustedTotalAmount,
                        shippingRate: existingShippingRate
                    }
                }
            );

            console.log("Updated all orders with document number:", documentNumber);

            return res.json(new ApiResponse(200, savedOrder, "Sales order updated successfully"));

        } else {
            // Product doesn't exist in this order - CREATE new entry
            console.log("Creating new sales order entry...");

            const salesOrder = new SalesOrder({
                date: date || new Date().toISOString().split('T')[0],
                documentNumber: documentNumber,
                customerNumber,
                customerName,
                salesChannel,
                trackingNumber: trackingNumber || '',
                shippingAddress,
                billingAddress,
                customerPO,
                itemSku: itemSku,
                packQuantity,
                packType,
                unitsQuantity,
                amount,
                finalAmount: finalAmount || amount,
                discountType: discountType || null,
                discountPercentages: discountPercentages || '0',
                comments: comments || '',
                shippingRate: existingShippingRate,
                // Set item-level totals for this new item
                subTotal: newCumulativeSubTotal,
                taxAmount: newCumulativeTaxAmount,
                totalAmount: newCumulativeTotalAmount
            });

            savedOrder = await salesOrder.save();

            if (!savedOrder) {
                return res.json(new ApiResponse(400, null, "Error creating sales order"));
            }

            console.log("Saved new order", savedOrder);

            // Check if NetTerms already exists
            const existingNetTerms = await NetTerms.findOne({
                salesOrderId: savedOrder._id
            });

            if (!existingNetTerms) {
                const netTermDate = savedOrder.date;
                const netTermsDays = parseInt(customer.netTerms?.daysCount) || 0;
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

            // Deduct stock only for individual products
            if (!isProductGroup && product) {
                const totalQuantity = parseFloat(unitsQuantity) * parseFloat(packQuantity);
                product.stockLevel -= totalQuantity;
                await product.save();
                console.log("Deducted stock for individual product:", product.sku, "New stock:", product.stockLevel);
            } else if (isProductGroup && productGroup && productGroup.products) {
                // For product groups, deduct stock from individual products
                for (const groupProduct of productGroup.products) {
                    const individualProduct = await Product.findById(groupProduct.product);
                    if (individualProduct) {
                        const totalQuantity = parseFloat(unitsQuantity) * parseFloat(packQuantity);
                        individualProduct.stockLevel -= totalQuantity;
                        await individualProduct.save();
                        console.log(`Deducted stock for ${individualProduct.sku}, New stock: ${individualProduct.stockLevel}`);
                    }
                }
            }

            // STEP 4: Update all orders with the same document number with cumulative totals
            await SalesOrder.updateMany(
                {
                    documentNumber: documentNumber,
                    _id: { $ne: savedOrder._id } // Don't update the just-created order
                },
                {
                    $set: {
                        subTotal: newCumulativeSubTotal,
                        taxAmount: newCumulativeTaxAmount,
                        totalAmount: newCumulativeTotalAmount,
                        shippingRate: existingShippingRate
                    }
                }
            );

            // Also update the current order with cumulative totals
            savedOrder.subTotal = newCumulativeSubTotal;
            savedOrder.taxAmount = newCumulativeTaxAmount;
            savedOrder.totalAmount = newCumulativeTotalAmount;
            await savedOrder.save();

            console.log("Updated all orders with cumulative totals for document number:", documentNumber);

            return res.json(new ApiResponse(200, savedOrder, "Sales order created successfully"));
        }

    } catch (error) {
        console.error("Error in AddProductToSalesOrder:", error);
        return res.json(new ApiResponse(500, null, error.message || "Internal server error"));
    }
};

const runWorker = (workerPath, workerData) => {
    return new Promise((resolve, reject) => {
        const worker = new Worker(workerPath, { workerData });

        const timeout = setTimeout(() => {
            worker.terminate();
            reject(new Error('Worker timeout after 30 seconds'));
        }, 30000);

        worker.on('message', (result) => {
            clearTimeout(timeout);
            if (result.success) {
                resolve(result);
            } else {
                reject(new Error(result.error || 'Worker operation failed'));
            }
        });

        worker.on('error', (error) => {
            clearTimeout(timeout);
            reject(error);
        });

        worker.on('exit', (code) => {
            clearTimeout(timeout);
            if (code !== 0) {
                reject(new Error(`Worker stopped with exit code ${code}`));
            }
        });
    });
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
        customer,
        salesRep,
        card
    } = req.body;

    console.log("create bulk sales order", customer);

    // const bestsellers = await BestSeller.find({});
    // console.log("best sellers", bestsellers.length);
    // return res.json(new ApiResponse(400, null, "Error creating sales order"));

    const cart = await Cart.findOne({ customer: customer._id }).populate('cartItems.product cartItems.productGroup').exec();
    const cartItems = cart.cartItems || [];

    let taxPercentage = 0;
    let bestSellers = [];
    let existingBestSellers = [];

    const items = cartItems.map(cartItem => {
        const product = cartItem.product;
        const productGroup = cartItem.productGroup;
        const isProductGroup = !!productGroup;

        // Calculate line item total first
        const lineItemTotal = cartItem.amount * cartItem.totalQuantity;

        // Calculate tax on the line item total
        taxPercentage = cartItem?.product?.taxPercentages || cartItem?.productGroup?.taxPercentages || 0;
        const taxAmount = (lineItemTotal * taxPercentage) / 100;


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
            eachPrice: cartItem.product ? cartItem?.product?.eachPrice : cartItem?.productGroup?.price || 0,
            taxable: cartItem?.product?.taxable || cartItem.productGroup?.taxable || false,
            taxPercentage: cartItem?.product?.taxPercentages || cartItem?.productGroup?.taxPercentages || null,
            taxAmount: taxAmount,
            type: isProductGroup ? 'group' : 'individual',
            product: isProductGroup ? '' : (product?._id?.toString() || ''),
            productGroup: isProductGroup ? productGroup._id.toString() : '',
            eachPrice: cartItem.product ? cartItem.product.comparePrice ? cartItem.product.comparePrice : cartItem?.product?.eachPrice : cartItem.productGroup.comparePrice ? cartItem.productGroup.comparePrice : cartItem?.productGroup?.price || 0,
        };
    });

    //create best seller data
    // cartItems.map(async cartItem => {
    //     // /create best seller data
    //     const productId = cartItem.product;
    //     const productGroupId = cartItem.productGroup;

    //     const orConditions = [];

    //     if (mongoose.Types.ObjectId.isValid(productId)) {
    //         orConditions.push({ product: productId });
    //     }

    //     if (mongoose.Types.ObjectId.isValid(productGroupId)) {
    //         orConditions.push({ productGroup: productGroupId });
    //     }

    //     const existingItems = await BestSeller.find({});

    //     const existingItem = existingItems.find(item => orConditions.every(condition => item[Object.keys(condition)[0]] === Object.values(condition)[0]));

    //     if (orConditions.length > 0 && existingItem) {

    //         if (existingItem) {
    //             existingBestSellers.push({
    //                 updateOne: {
    //                     filter: { _id: existingItem._id },
    //                     update: { $inc: { sellingQuantity: item.totalQuantity } }
    //                 }
    //             });
    //         }
    //     } else if (!existingItem) {

    //         const bestSellerData = {
    //             sellingQuantity: cartItem.totalQuantity,
    //             commerceCategoriesOne: cartItem.product ? cartItem.product.commerceCategoriesOne : cartItem.productGroup.commerceCategoriesOne || null,
    //             commerceCategoriesTwo: cartItem.product ? cartItem.product.commerceCategoriesTwo : cartItem.productGroup.commerceCategoriesTwo || null,
    //             commerceCategoriesThree: cartItem.product ? cartItem.product.commerceCategoriesThree : cartItem.productGroup.commerceCategoriesThree || null,
    //             commerceCategoriesFour: cartItem.product ? cartItem.product.commerceCategoriesFour : cartItem.productGroup.commerceCategoriesFour || null,
    //         };

    //         if (mongoose.Types.ObjectId.isValid(productId)) {
    //             bestSellerData.product = productId;
    //         }

    //         if (mongoose.Types.ObjectId.isValid(productGroupId)) {
    //             bestSellerData.productGroup = productGroupId;
    //         }

    //         bestSellers.push(bestSellerData);
    //     }

    // })


    // Use workers only if items > 20, otherwise process normally
    const USE_WORKERS = items.length > 20;

    // Fetch existing best sellers ONCE before the loop IF NOT USING WORKERS
    if (!USE_WORKERS) {
        const existingItems = await BestSeller.find({});

        await Promise.all(cartItems.map(async cartItem => {
            const productId = cartItem.product;
            const productGroupId = cartItem.productGroup;
            const isProductGroup = !!productGroupId;

            const orConditions = [];

            if (mongoose.Types.ObjectId.isValid(productId)) {
                orConditions.push({ product: productId });
            }

            if (mongoose.Types.ObjectId.isValid(productGroupId)) {
                orConditions.push({ productGroup: productGroupId });
            }

            // Use the pre-fetched list
            const existingItem = existingItems.find(item => orConditions.every(condition => item[Object.keys(condition)[0]]?.toString() === Object.values(condition)[0]?.toString()));

            if (orConditions.length > 0 && existingItem) {
                existingBestSellers.push({
                    updateOne: {
                        filter: { _id: existingItem._id },
                        update: { $inc: { sellingQuantity: cartItem.totalQuantity } }
                    }
                });
            } else if (!existingItem) {
                const bestSellerData = {
                    sellingQuantity: cartItem.totalQuantity,
                    commerceCategoriesOne: cartItem.product ? cartItem.product.commerceCategoriesOne : cartItem.productGroup?.commerceCategoriesOne || null,
                    commerceCategoriesTwo: cartItem.product ? cartItem.product.commerceCategoriesTwo : cartItem.productGroup?.commerceCategoriesTwo || null,
                    commerceCategoriesThree: cartItem.product ? cartItem.product.commerceCategoriesThree : cartItem.productGroup?.commerceCategoriesThree || null,
                    commerceCategoriesFour: cartItem.product ? cartItem.product.commerceCategoriesFour : cartItem.productGroup?.commerceCategoriesFour || null,
                };

                if (mongoose.Types.ObjectId.isValid(productId)) {
                    bestSellerData.product = productId;
                }

                if (mongoose.Types.ObjectId.isValid(productGroupId)) {
                    bestSellerData.productGroup = productGroupId;
                }

                bestSellers.push(bestSellerData);
            }
        }));
    }

    const data = await MinimumOrderValue.findOne();
    const freeShippingAmount = data.freeShippingAmount || 0;

    const subTotal = parseFloat(items.reduce((total, item) => total + item.amount * item.totalQuantity, 0) * 100) / 100;
    const taxAmount = parseFloat(items.reduce((total, item) => total + item.taxAmount, 0) * 100) / 100;
    const shippingTaxAmount = parseFloat(((subTotal >= freeShippingAmount ? 0 : customer?.defaultShippingRate || 0) * taxPercentage) / 100 * 100) / 100;
    const shippingRate = parseFloat((subTotal >= freeShippingAmount ? 0 : customer?.defaultShippingRate || 0) * 100) / 100;

    const totalAmount = parseFloat((subTotal + taxAmount + shippingRate + shippingTaxAmount) * 100) / 100;


    // const originalSubTotal = parseFloat(items.reduce((total, item) => total + item.eachPrice * item.totalQuantity, 0) * 100) / 100;
    // const totalDiscount = originalSubTotal - subTotal

    console.log("tax percentages", taxPercentage)
    console.log("tax amount ", taxAmount);
    console.log("default shiiping  amount ", customer?.defaultShippingRate || 0)
    console.log("shiiping tax amount ", shippingTaxAmount)
    console.log("total tax amiunt ", taxAmount + shippingTaxAmount)
    console.log("grand total amount ", totalAmount)

    // return res.json(new ApiResponse(200, null, "Sales order created successfully"));



    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const startTime = Date.now();
        console.log(`Processing ${items?.length || 0} items...`);

        // Validate required fields
        if (!date || !documentNumber || !customerName || !customer || !salesChannel ||
            !shippingAddress || !billingAddress || !items ||
            !Array.isArray(items) || items.length === 0) {
            await session.abortTransaction();
            return res.json(new ApiResponse(400, null, "All required fields are missing or items array is empty"));
        }

        // Basic item validation
        for (const item of items) {
            if ((!item.itemSku && (!item.product && !item.productGroup)) ||
                !item.unitsQuantity || !item.packQuantity) {
                await session.abortTransaction();
                return res.json(new ApiResponse(400, null, `Invalid item data: ${JSON.stringify(item)}`));
            }
        }

        // Find customer
        const customerDoc = await User.findOne({
            $or: [
                { customerId: customer.customerId },
            ]
        }).populate('netTerms')
            .session(session)


        console.log("customer doc in create sales orders", customerDoc)

        if (!customerDoc) {
            await session.abortTransaction();
            return res.json(new ApiResponse(400, null, "Customer not found"));
        }

        // Use workers only if items > 20, otherwise process normally
        // const USE_WORKERS = items.length > 20; // MOVED UP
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
                .populate({
                    path: 'products.product',
                    select: '_id sku ProductName stockLevel eachPrice taxPercentages' // Select only needed fields
                })
                .session(session)
                .lean()
        ]);

        console.log("products ", products)
        console.log("products groups ", productGroups)

        const tax = await Tax.find({})
        const shippingTaxableAmount = (parseFloat(subTotal >= freeShippingAmount ? 0 : customerDoc.defaultShippingRate) * tax[0].percentage) / 100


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
                            // Access the populated product
                            product: p.product ? {
                                _id: p.product._id.toString(),
                                sku: p.product.sku,
                                ProductName: p.product.ProductName,
                                stockLevel: p.product.stockLevel
                            } : null,
                            packType: p.packType,
                            packQuantity: p.packQuantity,
                            unitsQuantity: p.unitsQuantity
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
        const netTermsDays = parseInt(customerDoc.netTerms?.daysCount) || 0;
        console.log("net term dayss", netTermsDays)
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
                        subTotal,
                        taxAmount: taxAmount + shippingTaxableAmount,
                        totalAmount: totalAmount,
                        shippingRate,
                        customerName,
                        customerNumber: customer.customerId,
                        // customerId: customerDoc._id.toString(),
                        salesChannel,
                        trackingNumber: trackingNumber || '',
                        shippingAddress,
                        billingAddress,
                        customerPO: customerPO || '',
                        comments: comments || '',
                        creditCard: card, // ADD CARD DATA HERE,
                        salesRep: salesRep || null,

                    },
                    products: products.map(p => ({
                        _id: p._id.toString(),
                        sku: p.sku,
                        ProductName: p.ProductName,
                        stockLevel: p.stockLevel,
                        commerceCategoriesOne: p.commerceCategoriesOne ? p.commerceCategoriesOne.map(id => id.toString()) : [],
                        commerceCategoriesTwo: p.commerceCategoriesTwo ? p.commerceCategoriesTwo.map(id => id.toString()) : [],
                        commerceCategoriesThree: p.commerceCategoriesThree ? p.commerceCategoriesThree.map(id => id.toString()) : [],
                        commerceCategoriesFour: p.commerceCategoriesFour ? p.commerceCategoriesFour.map(id => id.toString()) : []
                    })),
                    productGroups: productGroups.map(g => ({
                        _id: g._id.toString(),
                        name: g.name,
                        sku: g.sku,
                        commerceCategoriesOne: g.commerceCategoriesOne ? g.commerceCategoriesOne.map(id => id.toString()) : [],
                        commerceCategoriesTwo: g.commerceCategoriesTwo ? g.commerceCategoriesTwo.map(id => id.toString()) : [],
                        commerceCategoriesThree: g.commerceCategoriesThree ? g.commerceCategoriesThree.map(id => id.toString()) : [],
                        commerceCategoriesFour: g.commerceCategoriesFour ? g.commerceCategoriesFour.map(id => id.toString()) : [],
                        products: g.products ? g.products.map(p => ({
                            _id: p._id.toString(),
                            sku: p.sku,
                            ProductName: p.ProductName,
                            stockLevel: p.stockLevel
                        })) : []
                    }))
                });

                salesOrders = ordersResult.orders;

                // Process BestSellers from worker result
                if (ordersResult.bestSellerUpdates && Array.isArray(ordersResult.bestSellerUpdates)) {
                    ordersResult.bestSellerUpdates.forEach(update => {
                        const filter = update.type === 'product' ? { product: update.id } : { productGroup: update.id };

                        existingBestSellers.push({
                            updateOne: {
                                filter: filter,
                                update: {
                                    $inc: { sellingQuantity: update.quantity },
                                    $setOnInsert: {
                                        commerceCategoriesOne: update.commerceCategoriesOne,
                                        commerceCategoriesTwo: update.commerceCategoriesTwo,
                                        commerceCategoriesThree: update.commerceCategoriesThree,
                                        commerceCategoriesFour: update.commerceCategoriesFour,
                                        product: update.type === 'product' ? update.id : null,
                                        productGroup: update.type === 'group' ? update.id : null
                                    }
                                },
                                upsert: true
                            }
                        });
                    });
                }

                useWorkerSuccess = true;
                console.log('Worker successfully built orders');

            } catch (workerError) {
                console.warn('Worker failed, falling back to main thread:', workerError.message);
                useWorkerSuccess = false;
            }
        }

        // If workers failed or we're not using them, use main thread
        if (!USE_WORKERS || !useWorkerSuccess) {
            console.log('Building orders in main thread...',);

            const productMap = new Map();
            products.forEach(p => {
                productMap.set(p.sku, p);
                productMap.set(p._id.toString(), p);
            });

            const productGroupMap = new Map();
            productGroups.forEach(g => productGroupMap.set(g._id.toString(), g));

            salesOrders = items.map(item => {
                console.log("item.amount :- ", item.amount)
                console.log("item.eachPrice :- ", item.eachPrice)

                const baseOrder = {
                    date,
                    documentNumber,
                    subTotal,
                    taxAmount: taxAmount + shippingTaxableAmount,
                    shippingRate,
                    totalAmount,
                    customerName,
                    customerNumber: customerDoc.customerId,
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
                    taxPercentages: item.taxPercentage || 0,
                    creditCard: card,// ADD CARD DATA HERE
                    totalDiscount: (item.eachPrice - item.amount) * item.totalQuantity || 0,
                    salesRep: salesRep || null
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
        const savedBestSellers = await BestSeller.insertMany(bestSellers, { session });
        await BestSeller.bulkWrite(existingBestSellers, { session });


        console.log(`Created ${savedOrders.length} sales orders in ${Date.now() - insertStart}ms`);
        console.log(`Createddd ${savedBestSellers.length} bestSellers in ${Date.now() - insertStart}ms`, savedBestSellers);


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

        await session.commitTransaction();

        // clear customers Cart after order is created
        await Cart.findOneAndDelete({ customer: customerDoc._id });

        const totalTime = Date.now() - startTime;
        console.log(`Total processing time: ${totalTime}ms (${(totalTime / items.length).toFixed(2)}ms per item)`);

        // Send email asynchronously
        // sendMail(
        //     'Sales Order Created',
        //     customerDoc.customerEmail,
        //     buildBulkSalesOrderCreatedHtmlTemplate(savedOrders, {
        //         documentNumber, customerName: customerDoc.customerName, salesChannel, date,
        //         trackingNumber, customerPO, shippingAddress,
        //         billingAddress, comments,
        //         summary: {
        //             individualProducts: items.filter(i => !i.productGroup).length,
        //             productGroups: items.filter(i => i.productGroup).length,
        //             totalOrders: savedOrders.length
        //         },
        //         items: salesOrders,
        //     })
        // ).catch(err => console.error('Email error:', err));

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
        if (session.inTransaction()) {
            await session.abortTransaction();
        }
        console.error("Error in bulk sales order creation:", error);
        res.json(new ApiResponse(500, null, error.message || "Internal server error"));
    } finally {
        session.endSession();
    }
};

const createBulkSalesOrderAdmin = async (req, res) => {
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
        items,
        card
    } = req.body;

    console.log("create bulk sales order adminn", req.body);

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const startTime = Date.now();
        console.log(`Processing ${items?.length || 0} items...`);

        // Validate required fields
        if (!date || !documentNumber || !customerName || !customer || !salesChannel ||
            !shippingAddress || !billingAddress || !items ||
            !Array.isArray(items) || items.length === 0) {
            await session.abortTransaction();
            return res.status(400).json(new ApiResponse(400, null, "All required fields are missing or items array is empty"));
        }

        // Basic item validation
        for (const item of items) {
            if (!item.itemSku || !item.productName ||
                item.unitsQuantity === undefined || item.packQuantity === undefined ||
                item.amount === undefined || item.amount === null) {
                await session.abortTransaction();
                return res.status(400).json(new ApiResponse(400, null,
                    `Invalid item data: Missing required fields for SKU ${item.itemSku}`));
            }
        }

        // Find customer
        let customerDoc;
        if (typeof customer === 'string') {
            customerDoc = await User.findOne({
                $or: [
                    { customerId: customer },
                    { _id: customer }
                ]
            }).populate('netTerms')
                .session(session);
        } else {
            // If customer is already an object with _id
            customerDoc = await User.findById(customer._id)
                .populate('netTerms')
                .session(session);
        }

        // console.log("customer doc in create sales orders", customerDoc);

        if (!customerDoc) {
            await session.abortTransaction();
            return res.status(404).json(new ApiResponse(404, null, "Customer not found"));
        }

        // Get shipping rate from customer or default
        const shippingRate = parseFloat(customerDoc.defaultShippingRate || 0);

        // Calculate ORDER TOTALS from frontend data
        const orderSubTotal = items.reduce((total, item) =>
            total + (parseFloat(item.subTotal) || 0), 0);
        const orderTaxAmount = items.reduce((total, item) =>
            total + (parseFloat(item.taxAmount) || 0), 0);
        const orderTotalAmount = orderSubTotal + orderTaxAmount + shippingRate;

        console.log("ORDER TOTALS:", {
            documentNumber: documentNumber,
            subTotal: orderSubTotal,
            taxAmount: orderTaxAmount,
            shippingRate: shippingRate,
            totalAmount: orderTotalAmount,
            numberOfItems: items.length
        });

        // Separate individual products and product groups
        const individualProductSkus = [];
        const productGroupSkus = [];

        items.forEach(item => {
            if (item.isProductGroup) {
                productGroupSkus.push(item.itemSku);
            } else {
                individualProductSkus.push(item.itemSku);
            }
        });

        console.log(`Fetching: ${individualProductSkus.length} individual products, ${productGroupSkus.length} product groups`);
        console.log("Individual products:", individualProductSkus);
        console.log("Product groups:", productGroupSkus);

        // Fetch products and product groups in parallel
        const fetchStart = Date.now();
        const [products, productGroups] = await Promise.all([
            Product.find({ sku: { $in: individualProductSkus } })
                .session(session)
                .lean(),
            ProductGroup.find({ sku: { $in: productGroupSkus } })
                .populate({
                    path: 'products.product',
                    select: '_id sku ProductName stockLevel eachPrice'
                })
                .session(session)
                .lean()
        ]);

        console.log(`Database fetch completed in ${Date.now() - fetchStart}ms`);
        console.log(`Fetched ${products.length} products:`, products.map(p => p.sku));
        console.log(`Fetched ${productGroups.length} product groups:`, productGroups.map(g => g.sku));

        // Create maps for easy lookup
        const productMap = new Map();
        products.forEach(p => {
            productMap.set(p.sku, p);
        });

        const productGroupMap = new Map();
        productGroups.forEach(g => {
            productGroupMap.set(g.sku, g);
        });

        // Check if all items were found
        const notFoundItems = [];

        items.forEach(item => {
            if (item.isProductGroup) {
                if (!productGroupMap.has(item.itemSku)) {
                    notFoundItems.push(`Product group with SKU "${item.itemSku}" not found`);
                }
            } else {
                if (!productMap.has(item.itemSku)) {
                    notFoundItems.push(`Product with SKU "${item.itemSku}" not found`);
                }
            }
        });

        if (notFoundItems.length > 0) {
            await session.abortTransaction();
            return res.status(400).json(new ApiResponse(400, null, notFoundItems.join('; ')));
        }

        // Validate stock for each item
        const stockStart = Date.now();
        const stockErrors = [];

        for (const item of items) {
            // Calculate total quantity
            const packQty = parseInt(item.packQuantity) || 0;
            const unitsQty = parseInt(item.unitsQuantity) || 0;
            const totalQuantity = packQty * unitsQty;

            if (item.isProductGroup) {
                const group = productGroupMap.get(item.itemSku);

                if (!group) {
                    stockErrors.push(`Product group with SKU "${item.itemSku}" not found`);
                    continue;
                }

                // Check stock for all products in the group
                if (group.products && group.products.length > 0) {
                    for (const groupProduct of group.products) {
                        if (groupProduct.product) {
                            if (groupProduct.product.stockLevel < totalQuantity) {
                                stockErrors.push(
                                    `Insufficient stock for ${groupProduct.product.ProductName || 'Unknown'} in group "${group.name || item.productName}". ` +
                                    `Required: ${totalQuantity}, Available: ${groupProduct.product.stockLevel}`
                                );
                            }
                        }
                    }
                }

            } else {
                const product = productMap.get(item.itemSku);

                if (!product) {
                    stockErrors.push(`Product with SKU "${item.itemSku}" not found`);
                    continue;
                }

                if (product.stockLevel < totalQuantity) {
                    stockErrors.push(
                        `Insufficient stock for ${product.ProductName || item.productName}. ` +
                        `Required: ${totalQuantity}, Available: ${product.stockLevel}`
                    );
                }
            }
        }

        if (stockErrors.length > 0) {
            await session.abortTransaction();
            console.log("Stock validation errors:", stockErrors);
            return res.status(400).json(new ApiResponse(400, null, stockErrors.join('; ')));
        }

        console.log(`Stock validation completed in ${Date.now() - stockStart}ms`);

        // Create sales orders for each item
        const salesOrders = items.map(item => {
            // Calculate total quantity for this item
            const packQty = parseInt(item.packQuantity) || 0;
            const unitsQty = parseInt(item.unitsQuantity) || 0;
            const totalQuantity = packQty * unitsQty;

            // Calculate tax percentage
            const subTotal = parseFloat(item.subTotal) || 0;
            const taxAmount = parseFloat(item.taxAmount) || 0;
            const taxPercentages = subTotal > 0 ? (taxAmount / subTotal) * 100 : 0;

            // Get product or product group
            let productId = null;
            let productGroupId = null;

            if (item.isProductGroup) {
                const group = productGroupMap.get(item.itemSku);
                productGroupId = group?._id || null;
            } else {
                const product = productMap.get(item.itemSku);
                productId = product?._id || null;
            }

            return {
                date,
                documentNumber,
                customerName,
                customerNumber: customerDoc.customerId,
                salesChannel,
                trackingNumber: trackingNumber || '',
                shippingAddress,
                billingAddress,
                customerPO: customerPO || '',
                itemSku: item.itemSku,
                productName: item.productName || 'Unknown Product',
                packQuantity: item.packQuantity.toString(),
                packType: item.packType || 'Each',
                unitsQuantity: item.unitsQuantity.toString(),
                amount: parseFloat(item.amount) || 0,
                // ORDER-WIDE totals (same for all orders with same document number)
                subTotal: orderSubTotal,
                taxAmount: orderTaxAmount,
                shippingRate: shippingRate,
                totalAmount: orderTotalAmount,
                finalAmount: orderTotalAmount,
                comments: comments || '',
                discountType: item.discountType || null,
                discountPercentages: item.discountPercentages || '0',
                taxable: item.taxable || false,
                taxPercentages: taxPercentages,
                creditCard: card || null,
                // Reference to product or product group
                product: productId,
                productGroup: productGroupId,
                isProductGroup: item.isProductGroup || false
            };
        });

        // DEBUG: Log first sales order before insertion
        console.log("DEBUG: First sales order object to insert:", JSON.stringify(salesOrders[0], null, 2));
        console.log("DEBUG: Total sales orders to create:", salesOrders.length);

        // Insert orders
        const insertStart = Date.now();
        console.log("DEBUG: Attempting to insert orders...");

        try {
            const savedOrders = await SalesOrder.insertMany(salesOrders, { session });


            console.log(`Created ${savedOrders.length} sales orders in ${Date.now() - insertStart}ms`);
            console.log("DEBUG: Successfully inserted orders. First order ID:", savedOrders[0]?._id);
            // console.log("DEBUG: Successfully inserted best sellers.. First order ID:", savedBestSellers);

            // Calculate net terms
            const netTermDate = date;
            const netTermsDays = parseInt(customerDoc.netTerms?.daysCount) || 0;
            console.log("net term days", netTermsDays);
            const dueDate = AddDays(netTermDate, netTermsDays);

            // Create net terms
            const netTermsData = savedOrders.map(order => ({
                salesOrderId: order._id,
                customerId: customerDoc._id,
                netTerms: customerDoc.netTerms,
                dueDate: dueDate
            }));

            const createdNetTerms = await NetTerms.insertMany(netTermsData, { session });

            // Update stock levels
            const stockUpdateStart = Date.now();
            const bulkOperations = [];
            const productUpdates = [];

            for (const item of items) {
                const packQty = parseInt(item.packQuantity) || 0;
                const unitsQty = parseInt(item.unitsQuantity) || 0;
                const totalQuantity = packQty * unitsQty;

                if (item.isProductGroup) {
                    const group = productGroupMap.get(item.itemSku);
                    if (group && group.products) {
                        group.products.forEach(groupProduct => {
                            if (groupProduct.product) {
                                bulkOperations.push({
                                    updateOne: {
                                        filter: { _id: groupProduct.product._id },
                                        update: { $inc: { stockLevel: -totalQuantity } }
                                    }
                                });
                                productUpdates.push({
                                    sku: groupProduct.product.sku,
                                    productName: groupProduct.product.ProductName,
                                    deducted: totalQuantity,
                                    type: 'group-product',
                                    groupName: group.name || item.productName
                                });
                            }
                        });
                    }
                } else {
                    const product = productMap.get(item.itemSku);
                    if (product) {
                        bulkOperations.push({
                            updateOne: {
                                filter: { _id: product._id },
                                update: { $inc: { stockLevel: -totalQuantity } }
                            }
                        });
                        productUpdates.push({
                            sku: product.sku,
                            productName: product.ProductName,
                            deducted: totalQuantity,
                            type: 'individual'
                        });
                    }
                }
            }

            if (bulkOperations.length > 0) {
                const bulkWriteStart = Date.now();
                await Product.bulkWrite(bulkOperations, { session });
                console.log(`Stock updates completed in ${Date.now() - bulkWriteStart}ms`);
            }

            await session.commitTransaction();

            const totalTime = Date.now() - startTime;
            console.log(`Total processing time: ${totalTime}ms (${(totalTime / items.length).toFixed(2)}ms per item)`);

            // Send email asynchronously
            if (customerDoc.customerEmail) {
                // sendMail(
                //     'Bulk Sales Orders Created',
                //     customerDoc.customerEmail,
                //     buildBulkSalesOrderCreatedHtmlTemplate(savedOrders, {
                //         documentNumber, customerName, salesChannel, date,
                //         trackingNumber, customerPO, shippingAddress,
                //         billingAddress, comments,
                //         summary: {
                //             totalOrders: savedOrders.length,
                //             totalAmount: orderTotalAmount,
                //             subTotal: orderSubTotal,
                //             taxAmount: orderTaxAmount,
                //             shippingRate: shippingRate,
                //             individualProducts: items.filter(i => !i.isProductGroup).length,
                //             productGroups: items.filter(i => i.isProductGroup).length
                //         }
                //     })
                // ).catch(err => console.error('Email error:', err));
            }

            const responseData = {
                orders: savedOrders,
                netTerms: createdNetTerms,
                documentNumber,
                totalOrders: savedOrders.length,
                stockUpdates: productUpdates,
                processingTime: `${totalTime}ms`,
                orderTotals: {
                    subTotal: orderSubTotal,
                    taxAmount: orderTaxAmount,
                    shippingRate: shippingRate,
                    totalAmount: orderTotalAmount
                },
                summary: {
                    totalItems: items.length,
                    individualProducts: items.filter(i => !i.isProductGroup).length,
                    productGroups: items.filter(i => i.isProductGroup).length
                }
            };

            console.log("SUCCESS: Sending response with", savedOrders.length, "orders");
            res.status(200).json(new ApiResponse(200, responseData, `Successfully created ${savedOrders.length} sales orders`));

        } catch (insertError) {
            console.error("ERROR in SalesOrder.insertMany():", insertError.message);
            console.error("Insert error details:", insertError);
            throw insertError; // This will be caught by the outer catch block
        }

    } catch (error) {
        if (session.inTransaction()) {
            await session.abortTransaction();
        }
        console.error("=== FATAL ERROR DETAILS ===");
        console.error("Error message:", error.message);
        console.error("Error stack:", error.stack);
        console.error("Error name:", error.name);
        console.error("Error code:", error.code);

        // Check if it's a MongoDB validation error
        if (error.name === 'ValidationError') {
            console.error("MongoDB Validation Errors:", error.errors);
        }

        console.error("=== END ERROR DETAILS ===");
        res.status(500).json(new ApiResponse(500, null, error.message || "Internal server error"));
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

            {
                $lookup: {
                    from: 'salesreps',
                    localField: 'salesRep',
                    foreignField: '_id',
                    as: 'salesRepDetails',
                    pipeline: [
                        {
                            $project: {
                                name: 1,
                                email: 1,
                                role: 1
                            }
                        }
                    ]
                }
            },

            // Unwind to convert array to object (or null if no match)
            {
                $unwind: {
                    path: '$salesRepDetails',
                    preserveNullAndEmptyArrays: true
                }
            },

            {
                $addFields: {
                    salesRep: {
                        $cond: {
                            if: { $ifNull: ['$salesRepDetails', false] },
                            then: '$salesRepDetails',
                            else: null
                        }
                    }
                }
            },

            {
                $project: {
                    salesRepDetails: 0
                }
            },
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
        const { documentNumber } = req.params;
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10; // Default limit 10
        const skip = (page - 1) * limit;

        const pipeline = [
            {
                $match: { documentNumber: documentNumber },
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

            // Add pagination for products within an order
            { $skip: skip },
            { $limit: limit },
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
                    deliveryVendor: 1,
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
        ];

        // Get total count for pagination
        const totalCount = await SalesOrder.countDocuments({ documentNumber: documentNumber });

        const salesOrders = await SalesOrder.aggregate(pipeline);

        if (!salesOrders || salesOrders.length === 0) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        const totalPages = Math.ceil(totalCount / limit);
        const hasNext = page < totalPages;
        const hasPrev = page > 1;

        res.json(
            new ApiResponse(200, {
                products: salesOrders,
                pagination: {
                    currentPage: page,
                    totalPages: totalPages,
                    totalProducts: totalCount,
                    hasNext: hasNext,
                    hasPrev: hasPrev,
                    limit: limit
                }
            }, "Sales order products retrieved successfully")
        );
    } catch (error) {
        console.error("Error retrieving sales order products:", error);
        throw new ApiError(
            error.statusCode || 500,
            error.message || "Internal server error"
        );
    }
};


//get products by-sales order
const getProductsBySalesOrderNumberDashboard = async (req, res) => {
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
                $lookup: {
                    from: "salesreps",
                    localField: "salesRep",
                    foreignField: "_id",
                    as: "salesRep",
                    pipeline: [
                        {
                            $project: {
                                _id: 1,
                                name: 1,
                                email: 1,
                                role: 1
                            }
                        }
                    ]
                },
            },

            {
                $unwind: {
                    path: '$salesRep',
                    preserveNullAndEmptyArrays: true
                }
            },

            {
                $addFields: {
                    salesRep: {
                        $cond: {
                            if: { $ifNull: ['$salesRep', false] },
                            then: '$salesRep',
                            else: null
                        }
                    }
                }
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
                $addFields: {
                    subTotal: { $round: ["$subTotal", 2] },
                    taxAmount: { $round: ["$taxAmount", 2] },
                    shippingRate: { $round: ["$shippingRate", 2] },
                    totalAmount: { $round: ["$totalAmount", 2] },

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
                    deliveryVendor: 1,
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
                    createdAt: 1,
                    creditCard: 1,
                    subTotal: 1,
                    taxAmount: 1,
                    shippingRate: 1,
                    totalAmount: 1,
                    customerNumber: 1,
                    salesRep: 1,
                    status: 1,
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

    try {
        const {
            customerName,
            salesChannel,
            billingAddress,
            shippingAddress,
            trackingNumber,
            date,
            deliveryVendor,
            comments,
            shippingRate
        } = req.body;
        // delete req.body.deliveryVendor;

        const salesOrder = await SalesOrder.updateMany(
            { documentNumber: req.params.id },
            {
                customerName,
                salesChannel,
                billingAddress,
                shippingAddress,
                trackingNumber,
                date,
                comments
            },
            { new: true, runValidators: true }
        );

        if (req.body.deliveryVendor && req.body.deliveryVendor !== '') {
            const deliveryVendorId = req?.body?.deliveryVendor
            await SalesOrder.updateMany({ documentNumber: req.params.id }, { deliveryVendor: deliveryVendorId })
        }

        if (!salesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        // STEP: Handle shippingRate update and recalculate totals
        if (shippingRate !== undefined) {
            const documentNumber = req.params.id;

            // Fetch all orders with the same documentNumber
            const allOrdersWithSameDoc = await SalesOrder.find({
                documentNumber: documentNumber
            });

            if (allOrdersWithSameDoc.length === 0) {
                return res.json(new ApiResponse(404, null, "No sales orders found with this document number"));
            }

            // Calculate cumulative subtotal from all items
            let cumulativeSubTotal = 0;
            let taxPercentageToUse = 0;
            let hasTaxableItems = false;

            for (const order of allOrdersWithSameDoc) {
                // Calculate item-level subtotal
                const itemSubTotal = parseFloat(order.unitsQuantity || 0) *
                    parseFloat(order.packQuantity || 0) *
                    parseFloat(order.amount || 0);

                // Get tax info from the product or product group
                let taxable = false;
                let taxPercentages = 0;

                if (order.isProductGroup) {
                    const productGroup = await ProductGroup.findOne({ sku: order.itemSku });
                    if (productGroup) {
                        taxable = productGroup.taxable || false;
                        taxPercentages = productGroup.taxPercentages || 0;
                    }
                } else {
                    const product = await Product.findOne({ sku: order.itemSku });
                    if (product) {
                        taxable = product.taxable || false;
                        taxPercentages = product.taxPercentages || 0;
                    }
                }

                // Store tax percentage from first taxable item (for shipping rate tax)
                if (taxable && taxPercentages > 0 && !hasTaxableItems) {
                    taxPercentageToUse = taxPercentages;
                    hasTaxableItems = true;
                }

                // Add to cumulative subtotal
                cumulativeSubTotal += itemSubTotal;
            }

            // Apply tax on (subTotal + shippingRate)
            const newShippingRate = parseFloat(shippingRate);
            const taxableBase = cumulativeSubTotal + newShippingRate;

            // Calculate total tax amount (applied on subtotal + shipping)
            let cumulativeTaxAmount = 0;
            if (hasTaxableItems && taxPercentageToUse > 0) {
                cumulativeTaxAmount = (taxableBase * taxPercentageToUse) / 100;
            }

            // Calculate final total: subtotal + shippingRate + tax
            const cumulativeTotalAmount = cumulativeSubTotal + newShippingRate + cumulativeTaxAmount;

            console.log("Shipping rate recalculation (tax on subtotal + shipping):", {
                cumulativeSubTotal,
                newShippingRate,
                taxableBase,
                taxPercentageToUse,
                cumulativeTaxAmount,
                cumulativeTotalAmount
            });

            // Update ALL entries with the same documentNumber with synchronized values
            await SalesOrder.updateMany(
                { documentNumber: documentNumber },
                {
                    subTotal: cumulativeSubTotal,
                    taxAmount: cumulativeTaxAmount,
                    shippingRate: newShippingRate,
                    totalAmount: cumulativeTotalAmount,
                    finalAmount: cumulativeTotalAmount
                }
            );

            console.log(`Updated ${allOrdersWithSameDoc.length} orders with new shipping rate and recalculated totals`);
        }

        res.json(new ApiResponse(200, salesOrder, "Sales order updated successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


// const updateSalesOrderItem = async (req, res) => {
//     try {
//         const { id, documentNumber } = req.params;
//         const updateData = req.body;

//         delete updateData.deliveryVendor;

//         console.log("req.body edit so item", updateData);

//         // Validate the ID format
//         if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
//             return res.json(new ApiResponse(400, null, "Invalid sales order item ID"));
//         }

//         // Validate required fields
//         if (updateData.packQuantity && parseFloat(updateData.packQuantity) <= 0) {
//             return res.json(new ApiResponse(400, null, "Pack quantity must be greater than 0"));
//         }

//         if (updateData.unitsQuantity && parseFloat(updateData.unitsQuantity) <= 0) {
//             return res.json(new ApiResponse(400, null, "Units quantity must be greater than 0"));
//         }

//         // STEP 1: Get the existing sales order BEFORE updating
//         const existingSalesOrder = await SalesOrder.findById(id);
//         if (!existingSalesOrder) {
//             return res.json(new ApiResponse(404, null, "Sales order item not found"));
//         }

//         console.log("Existing sales order:", existingSalesOrder);

//         // STEP 2: Store old values
//         const oldPackQuantity = parseFloat(existingSalesOrder.packQuantity);
//         const oldUnitsQuantity = parseFloat(existingSalesOrder.unitsQuantity);
//         const perUnitPrice = parseFloat(existingSalesOrder.amount); // This is per-unit price
//         const oldTotalQuantity = oldPackQuantity * oldUnitsQuantity;
//         const oldItemSubTotal = perUnitPrice * oldTotalQuantity;

//         // Get tax info from product or product group
//         const itemSku = updateData.itemSku || existingSalesOrder.itemSku;
//         let product = await Product.findOne({ sku: itemSku });
//         let productGroup = null;
//         let taxable = false;
//         let taxPercentages = 0;
//         let isProductGroup = false;

//         if (product) {
//             taxable = product.taxable || false;
//             taxPercentages = product.taxPercentages || 0;
//         } else {
//             productGroup = await ProductGroup.findOne({ sku: itemSku });
//             if (productGroup) {
//                 isProductGroup = true;
//                 taxable = productGroup.taxable || false;
//                 taxPercentages = productGroup.taxPercentages || 0;
//             }
//         }

//         // Calculate old tax amount (based on total item amount)
//         let oldItemTaxAmount = 0;
//         if (taxable && taxPercentages > 0) {
//             oldItemTaxAmount = (oldItemSubTotal * taxPercentages) / 100;
//         }

//         const oldItemTotalAmount = oldItemSubTotal + oldItemTaxAmount;

//         console.log("Old item calculations:", {
//             oldTotalQuantity,
//             oldItemSubTotal,
//             oldItemTaxAmount,
//             oldItemTotalAmount,
//             perUnitPrice
//         });

//         // STEP 3: Calculate NEW item-level totals
//         const newPackQuantity = parseFloat(updateData.packQuantity || existingSalesOrder.packQuantity);
//         const newUnitsQuantity = parseFloat(updateData.unitsQuantity || existingSalesOrder.unitsQuantity);

//         // IMPORTANT: Keep the same per-unit price
//         const newTotalQuantity = newPackQuantity * newUnitsQuantity;
//         const newItemSubTotal = perUnitPrice * newTotalQuantity;

//         // Calculate tax on total item amount
//         let newItemTaxAmount = 0;
//         if (taxable && taxPercentages > 0) {
//             newItemTaxAmount = (newItemSubTotal * taxPercentages) / 100;
//         }

//         const newItemTotalAmount = newItemSubTotal + newItemTaxAmount;

//         console.log("New item calculations:", {
//             newTotalQuantity,
//             newItemSubTotal,
//             newItemTaxAmount,
//             newItemTotalAmount,
//             perUnitPrice
//         });

//         // STEP 4: Calculate differences
//         const subTotalDifference = newItemSubTotal - oldItemSubTotal;
//         const taxAmountDifference = newItemTaxAmount - oldItemTaxAmount;

//         console.log("Differences:", {
//             subTotalDifference,
//             taxAmountDifference
//         });

//         // STEP 5: Get current cumulative totals
//         const currentCumulativeSubTotal = parseFloat(existingSalesOrder.subTotal) || 0;
//         const currentCumulativeTaxAmount = parseFloat(existingSalesOrder.taxAmount) || 0;
//         const shippingRate = parseFloat(existingSalesOrder.shippingRate) || 0;

//         // STEP 6: Calculate new cumulative totals
//         const newCumulativeSubTotal = currentCumulativeSubTotal + subTotalDifference;
//         const newCumulativeTaxAmount = currentCumulativeTaxAmount + taxAmountDifference;
//         const newCumulativeTotalAmount = newCumulativeSubTotal + newCumulativeTaxAmount + shippingRate;

//         console.log("New cumulative totals:", {
//             newCumulativeSubTotal,
//             newCumulativeTaxAmount,
//             newCumulativeTotalAmount
//         });

//         // STEP 7: Update stock levels
//         const quantityDifference = newTotalQuantity - oldTotalQuantity;

//         if (!isProductGroup && product) {
//             product.stockLevel -= quantityDifference;
//             await product.save();
//             console.log("Updated stock for product:", product.sku, "Change:", -quantityDifference, "New stock:", product.stockLevel);
//         } else if (isProductGroup && productGroup && productGroup.products) {
//             for (const groupProduct of productGroup.products) {
//                 const individualProduct = await Product.findById(groupProduct.product);
//                 if (individualProduct) {
//                     individualProduct.stockLevel -= quantityDifference;
//                     await individualProduct.save();
//                     console.log(`Updated stock for ${individualProduct.sku}, Change: ${-quantityDifference}, New stock: ${individualProduct.stockLevel}`);
//                 }
//             }
//         }

//         // STEP 8: Update the sales order
//         const updatedSalesOrder = await SalesOrder.findByIdAndUpdate(
//             id,
//             {
//                 ...updateData,
//                 amount: perUnitPrice, // Keep per-unit price unchanged
//                 subTotal: newCumulativeSubTotal,
//                 taxAmount: newCumulativeTaxAmount,
//                 totalAmount: newCumulativeTotalAmount,
//                 shippingRate: shippingRate
//             },
//             {
//                 new: true,
//                 runValidators: true
//             }
//         );

//         if (!updatedSalesOrder) {
//             return res.json(new ApiResponse(404, null, "Sales order item not found"));
//         }

//         console.log("Updated sales order:", updatedSalesOrder);

//         // STEP 9: Update all other sales orders with the same document number
//         if (documentNumber) {
//             await SalesOrder.updateMany(
//                 {
//                     documentNumber: documentNumber,
//                     _id: { $ne: id }
//                 },
//                 {
//                     $set: {
//                         subTotal: newCumulativeSubTotal,
//                         taxAmount: newCumulativeTaxAmount,
//                         totalAmount: newCumulativeTotalAmount,
//                         shippingRate: shippingRate
//                     }
//                 }
//             );

//             console.log("Updated all orders with document number:", documentNumber);
//         }

//         res.json(new ApiResponse(200, updatedSalesOrder, "Sales order item updated successfully"));
//     } catch (error) {
//         console.error("Update sales order error:", error);
//         throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
//     }
// };


// Delete a sales order

const updateSalesOrderItem = async (req, res) => {
    try {
        const { id, documentNumber } = req.params;
        const updateData = req.body;

        delete updateData.deliveryVendor;

        console.log("req.body edit so item", updateData);

        // Validate the ID format
        if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.json(new ApiResponse(400, null, "Invalid sales order item ID"));
        }

        // Validate required fields
        if (updateData.packQuantity && parseFloat(updateData.packQuantity) <= 0) {
            return res.json(new ApiResponse(400, null, "Pack quantity must be greater than 0"));
        }

        if (updateData.unitsQuantity && parseFloat(updateData.unitsQuantity) <= 0) {
            return res.json(new ApiResponse(400, null, "Units quantity must be greater than 0"));
        }

        // Validate Amount if provided
        if (updateData.amount !== undefined && parseFloat(updateData.amount) <= 0) {
            return res.json(new ApiResponse(400, null, "Unit price must be greater than 0"));
        }

        // STEP 1: Get the existing sales order BEFORE updating
        const existingSalesOrder = await SalesOrder.findById(id);
        if (!existingSalesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order item not found"));
        }

        console.log("Existing sales order:", existingSalesOrder);

        // STEP 2: Store old values for diff calculation
        const oldPackQuantity = parseFloat(existingSalesOrder.packQuantity);
        const oldUnitsQuantity = parseFloat(existingSalesOrder.unitsQuantity);
        const oldPerUnitPrice = parseFloat(existingSalesOrder.amount);
        const oldTotalQuantity = oldPackQuantity * oldUnitsQuantity;
        // Recalculate old subtotal based on stored unit price to ensure accuracy
        const oldItemSubTotal = oldPerUnitPrice * oldTotalQuantity;

        // Get tax info from product or product group
        const itemSku = updateData.itemSku || existingSalesOrder.itemSku;
        let product = await Product.findOne({ sku: itemSku });
        let productGroup = null;
        let taxable = false;
        let taxPercentages = 0;
        let isProductGroup = false;

        if (product) {
            taxable = product.taxable || false;
            taxPercentages = product.taxPercentages || 0;
        } else {
            productGroup = await ProductGroup.findOne({ sku: itemSku });
            if (productGroup) {
                isProductGroup = true;
                taxable = productGroup.taxable || false;
                taxPercentages = productGroup.taxPercentages || 0;
            }
        }

        // Calculate old tax amount
        let oldItemTaxAmount = 0;
        if (taxable && taxPercentages > 0) {
            oldItemTaxAmount = (oldItemSubTotal * taxPercentages) / 100;
        }

        const oldItemTotalAmount = oldItemSubTotal + oldItemTaxAmount;

        // STEP 3: Calculate NEW item-level totals
        const newPackQuantity = parseFloat(updateData.packQuantity || existingSalesOrder.packQuantity);
        const newUnitsQuantity = parseFloat(updateData.unitsQuantity || existingSalesOrder.unitsQuantity);

        // FIX: Use new amount from frontend if provided (handles discounts), otherwise keep old
        const newPerUnitPrice = updateData.amount !== undefined
            ? parseFloat(updateData.amount)
            : oldPerUnitPrice;

        const newTotalQuantity = newPackQuantity * newUnitsQuantity;
        const newItemSubTotal = newPerUnitPrice * newTotalQuantity;

        // Calculate new tax calculation
        let newItemTaxAmount = 0;
        if (taxable && taxPercentages > 0) {
            newItemTaxAmount = (newItemSubTotal * taxPercentages) / 100;
        }

        const newItemTotalAmount = newItemSubTotal + newItemTaxAmount;

        console.log("Recalculation:", {
            old: { price: oldPerUnitPrice, subTotal: oldItemSubTotal },
            new: { price: newPerUnitPrice, subTotal: newItemSubTotal }
        });

        // STEP 4: Calculate differences
        const subTotalDifference = newItemSubTotal - oldItemSubTotal;
        const taxAmountDifference = newItemTaxAmount - oldItemTaxAmount;

        // STEP 5: Get current cumulative totals (from item itself or parent order tracking?)
        // Assuming SalesOrder items track the cumulative total of the 'Document' they belong to.
        const currentCumulativeSubTotal = parseFloat(existingSalesOrder.subTotal) || 0;
        const currentCumulativeTaxAmount = parseFloat(existingSalesOrder.taxAmount) || 0;
        const shippingRate = parseFloat(existingSalesOrder.shippingRate) || 0;

        // STEP 6: Calculate new cumulative totals
        const newCumulativeSubTotal = currentCumulativeSubTotal + subTotalDifference;
        const newCumulativeTaxAmount = currentCumulativeTaxAmount + taxAmountDifference;
        const newCumulativeTotalAmount = newCumulativeSubTotal + newCumulativeTaxAmount + shippingRate;

        // STEP 7: Update stock levels
        const quantityDifference = newTotalQuantity - oldTotalQuantity;

        if (quantityDifference !== 0) {
            if (!isProductGroup && product) {
                product.stockLevel -= quantityDifference;
                await product.save();
                console.log("Updated stock for product:", product.sku, "Change:", -quantityDifference);
            } else if (isProductGroup && productGroup && productGroup.products) {
                for (const groupProduct of productGroup.products) {
                    const individualProduct = await Product.findById(groupProduct.product);
                    if (individualProduct) {
                        individualProduct.stockLevel -= quantityDifference;
                        await individualProduct.save();
                    }
                }
            }
        }

        // STEP 8: Update the sales order item
        const updatedSalesOrder = await SalesOrder.findByIdAndUpdate(
            id,
            {
                ...updateData,
                amount: newPerUnitPrice, // UPDATED: Save the new discounted/calculated price
                subTotal: newCumulativeSubTotal,
                taxAmount: newCumulativeTaxAmount,
                totalAmount: newCumulativeTotalAmount,
                shippingRate: shippingRate,
                // Ensure discount fields are saved (they are in ...updateData, but good to be explicit mentally)
                discountType: updateData.discountType,
                discountPercentages: updateData.discountPercentages
            },
            {
                new: true,
                runValidators: true
            }
        );

        if (!updatedSalesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order item not found"));
        }

        // STEP 9: Update all other sales orders with the same document number
        if (documentNumber) {
            await SalesOrder.updateMany(
                {
                    documentNumber: documentNumber,
                    _id: { $ne: id }
                },
                {
                    $set: {
                        subTotal: newCumulativeSubTotal,
                        taxAmount: newCumulativeTaxAmount,
                        totalAmount: newCumulativeTotalAmount,
                        shippingRate: shippingRate
                    }
                }
            );
        }

        res.json(new ApiResponse(200, updatedSalesOrder, "Sales order item updated successfully"));
    } catch (error) {
        console.error("Update sales order error:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const deleteSalesOrder = async (req, res) => {
    try {
        const { documentNumber } = req.params;

        // Check if the sales order exists first
        const existingSalesOrder = await SalesOrder.findOne({ documentNumber });
        if (!existingSalesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        // Delete the sales order
        const result = await SalesOrder.deleteMany({ documentNumber });

        // Check if the deletion was actually successful
        if (result.deletedCount === 0) {
            return res.json(new ApiResponse(400, null, "Failed to delete sales order"));
        }

        console.log("Sales order deleted successfully:", { documentNumber, deletedCount: result.deletedCount });

        res.json(new ApiResponse(200, { deletedId: documentNumber }, "Sales order deleted successfully"));
    } catch (error) {
        console.error("Error deleting sales order:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


const deleteSalesOrderById = async (req, res) => {
    try {
        const { id, documentNumber } = req.params;

        if (!id) {
            return res.json(new ApiResponse(404, null, "Sales order ID is required"));
        }

        if (!documentNumber) {
            return res.json(new ApiResponse(404, null, "Document number is required"));
        }

        console.log("delete sales order by id", id, "documentNumber", documentNumber);

        // Check if the sales order exists first
        const existingSalesOrder = await SalesOrder.findById(id);
        if (!existingSalesOrder) {
            return res.json(new ApiResponse(404, null, "Sales order not found"));
        }

        // STEP 1: Calculate the item-level totals that need to be deducted
        const itemSubTotal = parseFloat(existingSalesOrder.unitsQuantity) * parseFloat(existingSalesOrder.packQuantity) * parseFloat(existingSalesOrder.amount);

        // Get tax info from product or product group
        let taxable = false;
        let taxPercentages = 0;

        if (existingSalesOrder.itemSku) {
            // Try to find product first
            const product = await Product.findOne({ sku: existingSalesOrder.itemSku });
            if (product) {
                taxable = product.taxable || false;
                taxPercentages = product.taxPercentages || 0;
            } else {
                // Try product group
                const productGroup = await ProductGroup.findOne({ sku: existingSalesOrder.itemSku });
                if (productGroup) {
                    taxable = productGroup.taxable || false;
                    taxPercentages = productGroup.taxPercentages || 0;
                }
            }
        }

        let itemTaxAmount = 0;
        if (taxable && taxPercentages > 0) {
            itemTaxAmount = (itemSubTotal * taxPercentages) / 100;
        }

        const itemTotalAmount = itemSubTotal + itemTaxAmount;

        console.log("Item to be deleted calculations:", {
            itemSubTotal,
            itemTaxAmount,
            itemTotalAmount
        });

        // STEP 2: Get current cumulative totals from any document with same documentNumber
        const otherOrdersWithSameDoc = await SalesOrder.findOne({
            documentNumber: documentNumber,
            _id: { $ne: id } // Exclude the order being deleted
        });

        let currentSubTotal = existingSalesOrder.subTotal || 0;
        let currentTaxAmount = existingSalesOrder.taxAmount || 0;
        let currentTotalAmount = existingSalesOrder.totalAmount || 0;
        const currentShippingRate = existingSalesOrder.shippingRate || 0;


        console.log("Current cumulative totals:", {
            currentSubTotal,
            currentTaxAmount,
            currentTotalAmount,
            currentShippingRate
        });

        // STEP 3: Calculate new cumulative totals after deletion
        const newCumulativeSubTotal = currentSubTotal - itemSubTotal;
        const newCumulativeTaxAmount = currentTaxAmount - itemTaxAmount;
        const newCumulativeTotalAmount = newCumulativeSubTotal + newCumulativeTaxAmount + currentShippingRate;

        console.log("New cumulative totals after deletion:", {
            newCumulativeSubTotal,
            newCumulativeTaxAmount,
            newCumulativeTotalAmount
        });

        // STEP 4: Restore stock for the deleted item
        const deletedItemQuantity = parseFloat(existingSalesOrder.unitsQuantity) * parseFloat(existingSalesOrder.packQuantity);

        // Check if it's a product or product group and restore stock accordingly
        const product = await Product.findOne({ sku: existingSalesOrder.itemSku });
        if (product) {
            product.stockLevel += deletedItemQuantity;
            await product.save();
            console.log("Restored stock for product:", product.sku, "New stock:", product.stockLevel);
        } else {
            const productGroup = await ProductGroup.findOne({ sku: existingSalesOrder.itemSku });
            if (productGroup && productGroup.products) {
                // Restore stock for each product in the group
                for (const groupProduct of productGroup.products) {
                    const individualProduct = await Product.findById(groupProduct.product);
                    if (individualProduct) {
                        individualProduct.stockLevel += deletedItemQuantity;
                        await individualProduct.save();
                        console.log(`Restored stock for ${individualProduct.sku}, New stock: ${individualProduct.stockLevel}`);
                    }
                }
            }
        }

        // STEP 5: Delete the sales order
        const result = await SalesOrder.deleteOne({ _id: id });

        if (result.deletedCount === 0) {
            return res.json(new ApiResponse(400, null, "Failed to delete sales order"));
        }

        console.log("Sales order deleted successfully:", { id, deletedCount: result.deletedCount });

        // STEP 6: Update all remaining orders with the same document number
        if (otherOrdersWithSameDoc) {
            // There are other orders with the same documentNumber
            await SalesOrder.updateMany(
                { documentNumber: documentNumber },
                {
                    $set: {
                        subTotal: newCumulativeSubTotal >= 0 ? newCumulativeSubTotal : 0,
                        taxAmount: newCumulativeTaxAmount >= 0 ? newCumulativeTaxAmount : 0,
                        totalAmount: newCumulativeTotalAmount >= 0 ? newCumulativeTotalAmount : 0,
                        shippingRate: currentShippingRate
                    }
                }
            );

            console.log("Updated remaining orders with document number:", documentNumber);
        } else {
            console.log("No remaining orders with document number:", documentNumber);
        }

        res.json(new ApiResponse(200, {
            deletedId: id,
            newTotals: {
                subTotal: newCumulativeSubTotal >= 0 ? newCumulativeSubTotal : 0,
                taxAmount: newCumulativeTaxAmount >= 0 ? newCumulativeTaxAmount : 0,
                totalAmount: newCumulativeTotalAmount >= 0 ? newCumulativeTotalAmount : 0
            }
        }, "Sales order deleted successfully"));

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


const importBulkSalesOrders = async (req, res) => {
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
                .pipe(csv({ headers: false }))
                .on("data", (row) => rows.push(row))
                .on("end", resolve)
                .on("error", reject);
        });

        if (rows.length < 4) {
            return res.status(400).json({ error: "CSV does not have enough rows" });
        }

        // Step 2: Find the actual header row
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

        // Process data into structured format - DON'T filter duplicates here
        const salesOrderData = [];

        for (const rowObj of dataRows) {
            if (!rowObj || !rowObj[0] || rowObj[0].trim() === "") continue;

            const row = {};
            headers.forEach((header, idx) => {
                row[header] = rowObj[idx] || "";
            });

            // Skip rows that don't have essential data
            if (!row.Date || !row["Document Number"] || !row.Item || !row["Customer Id"]) continue;

            salesOrderData.push(row);
        }

        if (salesOrderData.length === 0) {
            return res.status(400).json({ error: "No valid records found in CSV" });
        }

        console.log(`Processing ${salesOrderData.length} rows from CSV`);

        // Use fewer workers for better performance
        const NUM_WORKERS = os.cpus().length;
        const CHUNK_SIZE = Math.ceil(salesOrderData.length / NUM_WORKERS);
        const chunks = [];
        for (let i = 0; i < salesOrderData.length; i += CHUNK_SIZE) {
            chunks.push(salesOrderData.slice(i, i + CHUNK_SIZE));
        }

        // Create workers
        const workers = [];
        const workerPromises = [];

        for (let i = 0; i < chunks.length; i++) {
            const workerPath = path.join(__dirname, "../workers/importSalesOrderWorker.js");

            console.log("Starting worker", i, "with", chunks[i].length, "items");

            const worker = new Worker(workerPath, {
                workerData: {
                    chunk: chunks[i]
                }
            });

            workers.push(worker);

            const promise = new Promise((resolve, reject) => {
                worker.on('message', (message) => {
                    if (message.type === 'success') {
                        resolve(message.data);
                    } else {
                        reject(new Error(message.error));
                    }
                });

                worker.on('error', (error) => {
                    console.error(`Worker ${i} error:`, error);
                    reject(error);
                });

                worker.on('exit', (code) => {
                    if (code !== 0) {
                        console.error(`Worker ${i} exited with code:`, code);
                        reject(new Error(`Worker stopped with exit code ${code}`));
                    }
                });
            });

            workerPromises.push(promise);
        }

        // Wait for all workers to complete
        const results = await Promise.allSettled(workerPromises);

        // Aggregate results
        let totalSuccess = 0;
        let totalErrors = 0;
        const allErrorMessages = [];

        results.forEach((result, index) => {
            if (result.status === 'fulfilled') {
                totalSuccess += result.value.success;
                totalErrors += result.value.errors;
                allErrorMessages.push(...result.value.errorMessages);
            } else {
                totalErrors += chunks[index]?.length || 0;
                allErrorMessages.push(`Worker ${index} failed: ${result.reason.message}`);
            }
        });

        // Clean up workers
        workers.forEach(worker => {
            worker.terminate();
        });

        // Delete the uploaded file
        fs.unlinkSync(filePath);

        return res.json(new ApiResponse(
            200,
            {
                totalProcessed: totalSuccess + totalErrors,
                success: totalSuccess,
                errors: totalErrors,
                errorMessages: allErrorMessages.slice(0, 10)
            },
            `Sales orders imported successfully. Success: ${totalSuccess}, Errors: ${totalErrors}`
        ));

    } catch (err) {
        console.error("❌ Error importing sales orders:", err);

        // Clean up file on error
        if (req.file && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
        }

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
        const headerRow1 = ',Order number,,Customer Name,Dropdown Menu,Tracking Number,,,Text Field (Customer Gives PO number to add in Invoice),Item SKU,Pack Quantity,Units Quantity,Final Item Amount';
        const headerRow2 = ',,,,,,,,,,,';
        const headerRow3 = 'Date,Document Number,Customer Id,Name,Sales Channel,Tracking #1,Shipping Address,Billing Address,Customer PO#,Item,Units,Quantity,Amount';

        // Prepare CSV content with the exact same structure
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;






        // Add data rows
        for (const order of salesOrders) {

            console.log("first sales order", salesOrders[0])

            const row = [
                order.date,
                order.documentNumber || '',
                order.customerNumber || '',
                order.customerName || '',
                order.salesChannel || '',
                order.trackingNumber || '',

                // For shipping address
                formatAddress(order.shippingAddress),

                // For billing address  
                formatAddress(order.billingAddress, 'billing'),

                order.customerPO || '',
                order.itemSku || '',
                // Convert pack quantity back to descriptive format
                order.packQuantity === 1 ? 'Each' : `Pack of ${order.packQuantity}`,
                order.unitsQuantity || '',
                order.totalAmount ? `${order.totalAmount.toFixed(2)} ` : '0.00 ' // Add space after amount like in CSV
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
        const result = await SalesOrder.aggregate([
            {
                $addFields: {
                    numericDocNo: {
                        $toInt: { $substr: ["$documentNumber", 2, -1] }
                    }
                }
            },
            { $sort: { numericDocNo: -1 } },
            { $limit: 1 },
            { $project: { documentNumber: 1 } }
        ]);

        if (!result.length) {
            return res.json(new ApiResponse(200, null, "No sales orders found"));
        }

        res.json(
            new ApiResponse(
                200,
                { documentNumber: result[0].documentNumber },
                "Latest document number retrieved successfully"
            )
        );

    } catch (error) {
        throw new ApiError(500, "Failed to retrieve latest document number");
    }
};


const getRecentPurchasesByCustomer = async (req, res) => {

    try {
        const customerNumber = req.user.customerId.trim();

        console.log("customerNumber", customerNumber)

        if (!customerNumber) {
            return res.json(new ApiResponse(400, null, "Customer name is required"));
        }

        // 🔹 Pagination and filters
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 5;
        const skip = (page - 1) * limit;
        const { from, to, sortBy, sortOrder } = req.query;

        console.log(`from: ${from}, to: ${to}, sortBy: ${sortBy}, sortOrder: ${sortOrder}`);

        // 🔹 Match conditions
        let matchStage = { customerNumber };

        if (from && to) {
            matchStage.date = { $gte: from, $lte: to };
        } else if (from) {
            matchStage.date = { $gte: from };
        } else if (to) {
            matchStage.date = { $lte: to };
        }

        // 🔹 Sorting
        let sortStage = { createdAt: -1 };

        console.log("sort stage", sortStage)

        // 🔹 Aggregate pipeline for unique purchases with calculated total amounts
        const pipeline = [
            { $match: matchStage },

            {
                $lookup: {
                    from: "deliveryvendors",
                    localField: "deliveryVendor",
                    foreignField: "_id",
                    as: "deliveryVendorInfo"
                }
            },

            {
                $addFields: {
                    deliveryVendor: { $arrayElemAt: ["$deliveryVendorInfo", 0] },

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
                    creditCard: { $first: "$creditCard" },
                    deliveryVendor: { $first: "$deliveryVendor" },

                    // Get the cumulative totals from the first document (they should all be the same for same documentNumber)
                    subTotal: { $first: "$subTotal" },
                    taxAmount: { $first: "$taxAmount" },
                    totalAmount: { $first: "$totalAmount" },
                    shippingRate: { $first: "$shippingRate" },

                    // Sum all calculated amounts for this documentNumber (for backward compatibility)
                    calculatedTotalAmount: { $sum: "$itemTotalAmount" },
                    calculatedTotalFinalAmount: { $sum: "$itemTotalFinalAmount" },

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
                    amount: "$calculatedTotalAmount", // For backward compatibility
                    finalAmount: "$calculatedTotalFinalAmount", // For backward compatibility
                    createdAt: 1,
                    customerName: 1,
                    salesChannel: 1,
                    trackingNumber: 1,
                    shippingAddress: 1,
                    billingAddress: 1,
                    customerPO: 1,
                    items: 1,
                    itemCount: 1,
                    creditCard: 1,
                    deliveryVendor: 1,

                    // Return the cumulative totals from schema
                    subTotal: 1,
                    taxAmount: 1,
                    totalAmount: 1,
                    shippingRate: 1
                },
            },
        ];

        const recentPurchases = await SalesOrder.aggregate(pipeline);

        console.log("recent purchases", recentPurchases)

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
        const { documentNumber } = req.params;

        const salesOrders = await SalesOrder.aggregate([
            {
                $match: {
                    documentNumber: documentNumber
                }
            },

            // Lookup Product
            {
                $lookup: {
                    from: "products",
                    localField: "itemSku",
                    foreignField: "sku",
                    as: "product"
                }
            },

            // Lookup Product Group
            {
                $lookup: {
                    from: "productgroups",
                    localField: "itemSku",
                    foreignField: "sku",
                    as: "productGroup"
                }
            },

            // Decide which name to use
            {
                $addFields: {
                    productName: {
                        $cond: {
                            if: { $gt: [{ $size: "$product" }, 0] },
                            then: { $arrayElemAt: ["$product.ProductName", 0] },
                            else: {
                                $cond: {
                                    if: { $gt: [{ $size: "$productGroup" }, 0] },
                                    then: { $arrayElemAt: ["$productGroup.name", 0] },
                                    else: null
                                }
                            }
                        }
                    }
                }
            },

            // Format numbers safely
            {
                $addFields: {
                    subTotal: { $round: ["$subTotal", 2] },
                    taxAmount: { $round: ["$taxAmount", 2] },
                    shippingRate: { $round: ["$shippingRate", 2] },
                    totalAmount: { $round: ["$totalAmount", 2] },
                    finalAmount: { $round: ["$finalAmount", 2] },
                    totalDiscount: { $round: ["$totalDiscount", 2] }
                }
            },

            // Cleanup unwanted lookup arrays
            {
                $project: {
                    product: 0,
                    productGroup: 0
                }
            }
        ]);

        if (!salesOrders.length) {
            return res.json(
                new ApiResponse(404, null, "Sales order not found")
            );
        }

        res.json(
            new ApiResponse(200, salesOrders, "Sales order retrieved successfully")
        );

    } catch (error) {
        console.error(error);
        throw new ApiError(500, "Failed to retrieve sales order by document number");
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

        console.log("Start date:", startDate, "End date:", endDate);

        let query = {};
        if (startDate || endDate) {
            // Since date is stored as String in your schema, we need to query differently
            query.date = {};
            if (startDate) {
                // Convert startDate to string format that matches your date field
                const startDateStr = new Date(startDate).toISOString().split('T')[0];
                query.date.$gte = startDateStr;
            }
            if (endDate) {
                // Convert endDate to string format that matches your date field
                const endDateStr = new Date(endDate).toISOString().split('T')[0];
                query.date.$lte = endDateStr;
            }
        }

        const salesOrders = await SalesOrder.find(query).sort({ date: -1 });

        console.log(`Found ${salesOrders.length} sales orders`);

        if (salesOrders.length === 0) {
            return res.json(new ApiResponse(404, null, "No sales orders found"));
        }

        // Create the exact same header structure as the import CSV
        const headerRow1 = ',Order number,,Customer Name,Dropdown Menu,Tracking Number,,,Text Field (Customer Gives PO number to add in Invoice),Item SKU,Pack Quantity,Units Quantity,Final Item Amount';
        const headerRow2 = ',,,,,,,,,,,';
        const headerRow3 = 'Date,Document Number,Customer Id,Name,Sales Channel,Tracking #1,Shipping Address,Billing Address,Customer PO#,Item,Units,Quantity,Amount';

        // Prepare CSV content with the exact same structure
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add data rows
        for (const order of salesOrders) {
            // Create row with correct column mapping
            const row = [
                order.date || '',
                order.documentNumber || '',
                order.customerNumber || '',
                order.customerName || '',
                order.salesChannel || '',
                order.trackingNumber || '',
                formatAddress(order.shippingAddress),
                formatAddress(order.billingAddress, 'billing'),
                order.customerPO || '',
                order.itemSku || '',
                // Convert pack quantity back to descriptive format
                // Since packQuantity is stored as String, convert to number first
                order.packQuantity === '1' ? 'Each' : `Pack of ${order.packQuantity}`,
                order.unitsQuantity || '',
                order.totalAmount ? `${order.totalAmount.toFixed(2)} ` : '0.00 ' // Add space after amount like in CSV
            ];

            // Log the first order for debugging
            if (salesOrders.indexOf(order) === 0) {
                console.log("First order data:");
                console.log("Date:", order.date);
                console.log("Document Number:", order.documentNumber);
                console.log("Row length:", row.length);
                console.log("Row:", row);
            }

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
        const headerRow1 = ',Order number,,Customer Name,Dropdown Menu,Tracking Number,,,Text Field (Customer Gives PO number to add in Invoice),Item SKU,Pack Quantity,Units Quantity,Final Item Amount';
        const headerRow2 = ',,,,,,,,,,,';
        const headerRow3 = 'Date,Document Number,Customer Id,Name,Sales Channel,Tracking #1,Shipping Address,Billing Address,Customer PO#,Item,Units,Quantity,Amount';

        // Prepare CSV content with the exact same structure
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add data rows
        for (const order of salesOrders) {
            // Handle address formatting - extract line one from address objects
            const shippingAddressLineOne = formatAddress(order.shippingAddress);

            const billingAddressLineOne = formatAddress(order.billingAddress, 'billing');

            const row = [
                order.date,
                order.documentNumber || '',
                order.customerNumber || '',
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
                order.totalAmount ? `${order.totalAmount.toFixed(2)} ` : (order.amount ? `${order.amount} ` : '0.00 ') // Add space after amount like in CSV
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

const createPayment = async (req, res) => {
    const { cardNumber, cvn, expiryMonth, expiryYear, firstName, fullName, lastName, totalAmount, invoiceReference } = req.body

    console.log("original totalamount", totalAmount)
    const amt = Math.round(parseFloat(totalAmount) * 100);
    console.log("Amount in cents:", amt)
    console.log("create payment totalss type ", typeof amt);


    const apiKey = process.env.EWAY_API_KEY;
    const apiPassword = process.env.EWAY_API_PASSWORD;
    const credentials = Buffer.from(`${apiKey}:${apiPassword}`).toString('base64');

    if (!cardNumber || !cvn || !expiryMonth || !expiryYear) {
        return res.json(new ApiResponse(400, null, "Please Fill All Card Details"));
    }

    try {

        const ewayResponse = await axios.post(
            'https://api.ewaypayments.com/Transaction',
            {
                "Customer": {
                    "FirstName": firstName,
                    "LastName": lastName,
                    "Email": req.user.customerEmail,
                    "Phone": req.user.customerPhone,

                    "CardDetails": {
                        "Name": fullName,
                        "Number": cardNumber,
                        "ExpiryMonth": expiryMonth,
                        "ExpiryYear": expiryYear,
                        "CVN": cvn
                    }
                },
                "Payment": {
                    "TotalAmount": amt,
                    "InvoiceReference": invoiceReference,
                    "CurrencyCode": "AUD"
                },
                "TransactionType": "Purchase",
                "Method": "Authorise"
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Basic ${credentials}` // Use the encoded credentials
                }
            }
        );

        console.log("response of eway in sales order payment", ewayResponse.data.Payment);
        const ewayData = ewayResponse.data;

        if (ewayData.ResponseMessage !== "A2000" && ewayData.ResponseCode !== "00" && ewayData.TransactionStatus !== true) {
            return res.json(new ApiResponse(400, null, "Invalid card details"));
        }

        return res.json(new ApiResponse(200, ewayData, "Payment created successfully"));

    } catch (error) {
        throw new ApiError(500, error);
    }
}

const PAGE_WIDTH = 620;
const PAGE_HEIGHT = 842;
const MARGIN = 30;

function renderHeader(doc, order, logoBuffer) {
    const startY = MARGIN;

    // Left Column - Logo and Company Info
    const leftColX = MARGIN;

    // Logo section (POINT australia + badges)
    // doc.fontSize(28).font("Helvetica-Bold").fillColor("#4B5FA8").text("POINT", leftColX, startY);
    // doc.fontSize(16).fillColor("#000000").text("australia", leftColX + 70, startY + 10);

    doc.image(logoBuffer, leftColX, startY, { width: 110, height: 65 });

    // Brand badges
    // const badgeY = startY + 45;
    // const badges = [
    //     { text: "MATADOR", bg: "#1E4D7B", color: "#FFFFFF", x: leftColX },
    //     { text: "AVEDA", bg: "#7FC8E8", color: "#000000", x: leftColX + 55 },
    //     { text: "Balmain", bg: "#E91E8C", color: "#FFFFFF", x: leftColX + 110 },
    // ];

    // badges.forEach((b) => {
    //     doc.rect(b.x, badgeY, 50, 16).fill(b.bg);
    //     doc.font("Helvetica-Bold").fontSize(7).fillColor(b.color);
    //     doc.text(b.text, b.x + 3, badgeY + 5, { width: 44, align: "center" });
    // });

    // Middle Column - Company Details
    const midColX = leftColX + 180;
    doc.font("Helvetica").fontSize(7).fillColor("#000000");

    const companyInfo = [
        "Point Australia Pty Ltd",
        "25 Jade Drive, Molendinar QLD 4214",
        "ABN:   92 108 558 489",
        "Matador:       (07) 5564 9929",
        "                       matador@pointaustralia.com.au",
        "Asra:             (07) 5678 2010",
        "                       asra@pointaustralia.com.au",
        "Point:            (07) 5527 8716",
        "                       point@pointaustralia.com.au",
    ];

    let currentY = startY;
    companyInfo.forEach((line, index) => {
        doc.text(line, midColX, currentY, { width: 150 });
        currentY += 10;
    });

    // Right Column - Sales Order Info
    const rightColX = PAGE_WIDTH - MARGIN - 160;
    doc.font("Helvetica-Bold").fontSize(16).fillColor("#000000");
    doc.text("SALES ORDER", rightColX, startY);

    // Order details
    doc.fontSize(8).font("Helvetica-Bold");
    let detailY = startY + 25;
    const orderDetails = [
        { label: "Order Number :", value: order.documentNumber },
        { label: "Date:", value: new Date(order.date).toLocaleDateString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric" }) },
        { label: "PO #:", value: order.customerPO || "" },
        { label: "Terms:", value: "Upfront Direct Deposit" },
        // { label: "", value: "Credit Card: Rail Base 3:25" },
        // { label: "Ship Date:", value: "27/1/2025" },
        // { label: "Payment Due Date:", value: "" },
        // { label: "Tracking #tbc", value: "" },
    ];

    orderDetails.forEach(({ label, value }) => {
        if (label) {
            doc.font("Helvetica-Bold").text(label, rightColX, detailY, { continued: true, width: 120 });
            doc.font("Helvetica").text(" " + value, { width: 120 });
        } else {
            doc.font("Helvetica").text(value, rightColX, detailY);
        }
        detailY += 11;
    });
}

function renderShipTo(doc, order) {
    const shipToY = MARGIN + 90;

    doc.font("Helvetica-Bold").fontSize(8).fillColor("#000000");
    doc.text("Ship To:", MARGIN, shipToY);

    doc.font("Helvetica").fontSize(7);
    doc.text(order.customerName || "", MARGIN, shipToY + 12);

    // Format address
    const addr = order.shippingAddress;
    const addressText = typeof addr === 'object'
        ? `${addr.street || ''}\n${addr.city || ''} ${addr.state || ''} ${addr.zipCode || ''}\n${addr.country || ''}`
        : (addr || "");

    doc.text(addressText, MARGIN, shipToY + 24, { width: 150 });
}

function renderTableHeader(doc, tableTop) {
    // Light gray background
    doc.rect(MARGIN, tableTop, PAGE_WIDTH - MARGIN * 2, 18).fill("#E8E8E8");

    doc.font("Helvetica-Bold").fontSize(7).fillColor("#000000");

    // Table headers
    doc.text("Item No", MARGIN + 5, tableTop + 5, { width: 35 });
    // doc.text("Barcode", MARGIN + 40, tableTop + 5, { width: 60 });
    doc.text("Description", MARGIN + 60, tableTop + 5, { width: 180 });
    doc.text("Qty", MARGIN + 290, tableTop + 5, { width: 20, align: "center" });
    doc.text("Type Of Pack", MARGIN + 315, tableTop + 5, { width: 45 });
    doc.text("Pack Price", MARGIN + 370, tableTop + 5, { width: 40 });
    doc.text("Disc%", MARGIN + 420, tableTop + 5, { width: 30 });
    doc.text("Net Price", MARGIN + 455, tableTop + 5, { width: 40 });
    doc.text("Total", MARGIN + 500, tableTop + 5, { width: 50, align: "right" });
}

function renderTableRows(doc, items, startY) {
    let y = startY;
    const pageLimit = PAGE_HEIGHT - MARGIN - 20;

    doc.font("Helvetica").fontSize(7).fillColor("#000000");

    // Helper to check for page break
    const checkPageBreak = (neededHeight) => {
        if (y + neededHeight > pageLimit) {
            doc.addPage();
            y = MARGIN;
            renderTableHeader(doc, y);
            y += 25; // Space after header
            doc.font("Helvetica").fontSize(7).fillColor("#000000");
        }
    };

    for (const item of items) {

        // Check if item is a Product Group
        if (item.productGroup && item.productGroup.products && item.productGroup.products.length > 0) {

            // 1. RENDER GROUP ROW (Bold)
            checkPageBreak(20); // Ensure header fits

            doc.font("Helvetica-Bold");

            // Calculate Group Totals/Prices using existing logic if applicable
            let disc = 0;
            let price = item.amount;
            const qty = Number(item.unitsQuantity || 0); // Usually 1 for a group object
            const packQty = Number(item.packQuantity || 1);
            let total = item.amount * (packQty * qty) || 0;

            // Apply discount logic for Group Row (if it has its own price/discount)
            if (item.discountType !== 'Compare Price' && item.discountType === "Pricing Discount") {
                price = Number(item.amount) + (Number(item.totalDiscount) / (qty || 1));
                total = item.amount * packQty * qty || 0;
                disc = Number(item.discount || 0);
            } else if (item.discountType === 'Item Discount') {
                price = Number(item.amount) + (Number(item.totalDiscount) / (qty || 1));
                total = item.amount * packQty * qty || 0;
                disc = Number(item.discount || 0);
            } else if (item.discountType === 'Compare Price') {
                if (item.discount > 0) {
                    total = item.amount * packQty * qty || 0;
                    const totalOriginalPrice = item.discount * packQty * qty || 0;
                    price = totalOriginalPrice;
                    disc = totalOriginalPrice > total
                        ? Number((((totalOriginalPrice - total) / totalOriginalPrice) * 100).toFixed(2))
                        : 0;
                }
            }

            // Render Group Columns
            doc.text(item.itemSku || "", MARGIN + 5, y, { width: 60 });
            doc.text(item.productName || "", MARGIN + 60, y, { width: 220 });
            doc.text(String(qty), MARGIN + 287, y, { width: 20, align: "center" });
            doc.text(item.packType || "", MARGIN + 320, y);
            doc.text(`$${price.toFixed(2)}`, MARGIN + 370, y);
            doc.text(`${disc.toFixed(0)}%`, MARGIN + 420, y);
            doc.text(`$${item.amount.toFixed(2)}`, MARGIN + 455, y);
            doc.text(`$${total.toFixed(2)}`, MARGIN + 500, y, { width: 50, align: "right" });

            y += 20;

            // 2. RENDER CHILDREN (Indented)
            doc.font("Helvetica"); // Reset to normal

            for (const child of item.productGroup.products) {
                checkPageBreak(20);

                // Child Calculation
                const childQty = Number(child.unitsQuantity || 0);
                const childPackQty = Number(child.packQuantity || 1);
                // Child prices - usually base price with no discount unless specified
                const childPrice = child.eachPrice || 0;
                const childTotal = childPrice * childPackQty * childQty;

                // Indention: +10px for Description, maintain column alignment for others
                doc.text(child.sku || "", MARGIN + 15, y, { width: 60 }); // Indented SKU
                doc.text(child.productName || "", MARGIN + 70, y, { width: 210 }); // Indented Name

                doc.text(String(childQty), MARGIN + 287, y, { width: 20, align: "center" });
                doc.text(child.packType || "", MARGIN + 320, y);
                // doc.text(`$${childPrice.toFixed(2)}`, MARGIN + 370, y);
                // doc.text("0%", MARGIN + 420, y); // No discount on children usually
                // doc.text(`$${childPrice.toFixed(2)}`, MARGIN + 455, y);
                // doc.text(`$${childTotal.toFixed(2)}`, MARGIN + 500, y, { width: 50, align: "right" });
                doc.text(``, MARGIN + 370, y);
                doc.text(``, MARGIN + 420, y); // No discount on children usually
                doc.text(``, MARGIN + 455, y);
                doc.text(``, MARGIN + 500, y, { width: 50, align: "right" });

                y += 20;
            }

        } else {
            // STANDARD ITEM RENDER (Existing Logic)
            checkPageBreak(20);

            let disc = 0;
            let price = item.amount;
            const qty = Number(item.unitsQuantity || 0);
            const packQty = Number(item.packQuantity || 12);
            let total = item.amount * (packQty * qty) || 0;

            if (item.discountType !== 'Compare Price' && item.discountType === "Pricing Discount") {
                price = Number(item.amount) + (Number(item.totalDiscount) / (qty || 1));
                total = item.amount * packQty * qty || 0;
                disc = Number(item.discount || 0);
            } else if (item.discountType === 'Item Discount') {
                price = Number(item.amount) + (Number(item.totalDiscount) / (qty || 1));
                total = item.amount * packQty * qty || 0;
                disc = Number(item.discount || 0);
            }
            else if (item.discountType === 'Compare Price') {
                if (item.discount > 0) {
                    total = item.amount * packQty * qty || 0
                    const totalOriginalPrice = item.discount * packQty * qty || 0
                    price = totalOriginalPrice;
                    disc = totalOriginalPrice > total
                        ? Number(
                            (((totalOriginalPrice - total) / totalOriginalPrice) * 100).toFixed(2)
                        )
                        : 0
                }
            }

            doc.text(item.itemSku || "", MARGIN + 5, y, { width: 60 });
            doc.text(item.productName || "", MARGIN + 60, y, { width: 220 });
            doc.text(String(qty), MARGIN + 287, y, { width: 20, align: "center" });
            doc.text(item.packType || "", MARGIN + 320, y);
            doc.text(`$${price.toFixed(2)}`, MARGIN + 370, y);
            doc.text(`${disc.toFixed(0)}%`, MARGIN + 420, y);
            doc.text(`$${item.amount.toFixed(2)}`, MARGIN + 455, y);
            doc.text(`$${total.toFixed(2)}`, MARGIN + 500, y, { width: 50, align: "right" });

            y += 20;
        }
    }

    return y;
}

function renderTotalsAndPayment(doc, order, totalDiscount, y) {
    const startY = y + 20;

    // Payment info section
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#000000");
    doc.text("PAYMENT OPTIONS ", MARGIN, startY);
    doc.font("Helvetica-Oblique").fontSize(7);
    doc.text("Please quote invoice number", MARGIN + 100, startY);

    doc.font("Helvetica").fontSize(7);
    const paymentLines = [
        "- Visa or Mastercard by email or phone",
        "- Direct Deposit: NAB BSB: 082 356 A/C: 848 368 152",
        "- Cheque: Point Australia, PO BOX 8524, GOLD COAST MC, QLD 9726",
        "",
        `No credit claims will be accepted after 7 days. All claims for breakages must be accompanied `,
        "by photographs of the damage.",
        "No credits will be accepted for price labeled items, change of mind or COVID19 products.",
        "Please note there are no further discounts on already reduced items.",
        "In light of the current global shipping situation, prices and discounts subject to change",
        "without notice"
    ];

    let textY = startY + 12;
    paymentLines.forEach(line => {
        doc.text(line, MARGIN, textY, { width: 320 });
        textY += 10;
    });

    // Totals section (right side)
    const totalsX = PAGE_WIDTH - MARGIN - 120;
    let totalsY = startY + 12;

    doc.font("Helvetica").fontSize(8).fillColor("#000000");

    // Subtotal
    // doc.text("Point Accessories - Ex GST", totalsX - 80, totalsY);
    // doc.text(`$${Number(order.subTotal || 0).toFixed(2)}`, totalsX + 20, totalsY, { width: 80, align: "right" });
    // totalsY += 12;

    // Line
    doc.moveTo(totalsX - 80, totalsY).lineTo(PAGE_WIDTH - MARGIN, totalsY).stroke();
    totalsY += 8;

    // Subtotal label
    doc.text("Subtotal", totalsX - 80, totalsY);
    doc.text(`$${Number(order.subTotal || 0).toFixed(2)}`, totalsX + 20, totalsY, { width: 80, align: "right" });
    totalsY += 12;

    // Discount Total
    if (totalDiscount > 0) {
        doc.text("Discount Total", totalsX - 80, totalsY);
        doc.text(`$${Math.abs(totalDiscount).toFixed(2) || 0} `, totalsX + 20, totalsY, { width: 80, align: "right" });
        totalsY += 12;
    }

    // GST
    doc.text("GST", totalsX - 80, totalsY);
    doc.text(`$${Number(order.taxAmount || 0).toFixed(2)} `, totalsX + 20, totalsY, { width: 80, align: "right" });
    totalsY += 12;

    // Freight
    doc.text("Freight", totalsX - 80, totalsY);
    doc.text(`$${Number(order.shippingRate || 0).toFixed(2)} `, totalsX + 20, totalsY, { width: 80, align: "right" });
    totalsY += 12;

    // Line
    doc.moveTo(totalsX - 80, totalsY).lineTo(PAGE_WIDTH - MARGIN, totalsY).stroke();
    totalsY += 8;

    // Total
    doc.font("Helvetica-Bold").fontSize(10);
    doc.text("Total", totalsX - 80, totalsY);
    doc.text(`$${Number(order.totalAmount || 0).toFixed(2)} `, totalsX + 20, totalsY, { width: 80, align: "right" });
}

const downloadSalesOrderPdf = async (req, res) => {
    try {
        const { documentNumber } = req.params;

        const salesOrders = await SalesOrder.aggregate([
            { $match: { documentNumber } },
            {
                $lookup: {
                    from: "products",
                    localField: "itemSku",
                    foreignField: "sku",
                    as: "product"
                }
            },
            {
                // Expanded lookup for Product Groups to fetch children
                $lookup: {
                    from: "productgroups",
                    let: { itemSku: "$itemSku" },
                    pipeline: [
                        { $match: { $expr: { $eq: ["$sku", "$$itemSku"] } } },
                        { $unwind: "$products" },
                        {
                            $lookup: {
                                from: "products",
                                localField: "products.product",
                                foreignField: "_id",
                                as: "productDetails"
                            }
                        },
                        { $unwind: { path: "$productDetails", preserveNullAndEmptyArrays: true } },
                        {
                            $project: {
                                name: 1,
                                sku: 1,
                                child: {
                                    sku: "$productDetails.sku",
                                    productName: "$productDetails.ProductName",
                                    packType: "$products.packType",
                                    packQuantity: "$products.packQuantity",
                                    unitsQuantity: "$products.unitsQuantity",
                                    eachPrice: "$productDetails.eachPrice"
                                }
                            }
                        },
                        {
                            $group: {
                                _id: "$_id",
                                name: { $first: "$name" },
                                sku: { $first: "$sku" },
                                products: { $push: "$child" }
                            }
                        }
                    ],
                    as: "productGroup"
                }
            },
            {
                $addFields: {
                    productName: {
                        $cond: {
                            if: { $gt: [{ $size: "$product" }, 0] },
                            then: { $arrayElemAt: ["$product.ProductName", 0] },
                            else: {
                                $cond: {
                                    if: { $gt: [{ $size: "$productGroup" }, 0] },
                                    then: { $arrayElemAt: ["$productGroup.name", 0] },
                                    else: "N/A"
                                }
                            }
                        }
                    }
                }
            },
            { $project: { product: 0 } } // Keep productGroup
        ]);

        if (!salesOrders.length) {
            return res.status(404).send("Sales order not found");
        }

        const firstOrder = salesOrders[0];

        // let totalOriginalPrice = 0;
        // let totalAfterDiscount = 0;

        // salesOrders.forEach(item => {
        //     const qty = Number(item.unitsQuantity || 0);
        //     const packQty = Number(item.packQuantity || 12);
        //     const amount = Number(item.amount || 0);
        //     const discountPerc = Number(item.discountPercentages || 0);
        //     const discountType = item.discountType;

        //     if (discountType !== 'Compare Price') {
        //         // Regular discount: amount is the price, apply discount percentage
        //         const discountedItemTotal = amount * packQty * qty;
        //         const originalItemTotal = (amount - (amount * discountPerc / 100)) * packQty * qty;

        //         totalOriginalPrice += originalItemTotal;
        //         totalAfterDiscount += discountedItemTotal;
        //     } else {
        //         // Compare Price: amount is discounted price, discountPercentages is original price
        //         if (discountPerc <= 0) {
        //             const itemTotal = amount * packQty * qty;
        //             totalOriginalPrice += itemTotal;
        //             totalAfterDiscount += itemTotal;
        //         } else {
        //             const discountedTotal = amount * packQty * qty;
        //             const originalTotal = discountPerc * packQty * qty;

        //             totalOriginalPrice += originalTotal;
        //             totalAfterDiscount += discountedTotal;
        //         }
        //     }
        // });

        // const totalDiscountAmount = totalOriginalPrice - totalAfterDiscount;

        // console.log("totalOriginalPrice", totalOriginalPrice);
        // console.log("totalAfterDiscount", totalAfterDiscount);
        // console.log("totalDiscountAmount", totalDiscountAmount);

        // console.log("first order", firstOrder)

        const order = {
            documentNumber: firstOrder.documentNumber,
            date: firstOrder.date,
            customerPO: firstOrder.customerPO,
            customerName: firstOrder.customerName,
            shippingAddress: firstOrder.shippingAddress,
            subTotal: Number(firstOrder.subTotal || 0),
            shippingRate: Number(firstOrder.shippingRate || 0),
            taxAmount: Number(firstOrder.taxAmount || 0),
            totalAmount: Number(firstOrder.totalAmount || 0),
            discountAmount: Number(firstOrder.totalDiscount || 0),
            items: salesOrders.map((item, index) => ({
                itemNo: index + 1,
                itemSku: item.itemSku || "",
                productName: item.productName || "N/A",
                unitsQuantity: Number(item.unitsQuantity || 0),
                packQuantity: Number(item.packQuantity || 12),
                packType: item.packType || "N/A",
                amount: Number(item.amount || 0),
                discount: Number(item.discountPercentages || 0),
                discountType: item.discountType || "N/A",
                totalDiscount: Number(item.totalDiscount || 0),
                // Attach Product Group data if available
                productGroup: (item.productGroup && item.productGroup.length > 0) ? item.productGroup[0] : null
            })),
            shippingRate: Number(firstOrder.shippingRate || 0),
        };

        const doc = new PDFDocument({ size: "A4", margin: MARGIN });

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename = "Sales-Order-${order.documentNumber}.pdf"`);

        doc.pipe(res);

        let logoBuffer = null;
        try {
            const logoPath = path.join(__dirname, '../public/point-aus-3-brands-logo.jpeg');
            // Check if file exists
            if (fs.existsSync(logoPath)) {
                logoBuffer = fs.readFileSync(logoPath);
            } else {
                console.warn('Logo file not found:', logoPath);
            }
        } catch (error) {
            console.error('Error reading logo file:', error);
        }

        renderHeader(doc, order, logoBuffer);
        renderShipTo(doc, order);

        const tableTop = MARGIN + 160;
        renderTableHeader(doc, tableTop);

        const endY = renderTableRows(doc, order.items, tableTop + 22);
        const totalDiscount = order.items.reduce((total, item) => total + item.totalDiscount, 0);
        renderTotalsAndPayment(doc, order, totalDiscount, endY);

        doc.end();
    } catch (err) {
        console.error("PDF generation error:", err);
        if (!res.headersSent) {
            res.status(500).send("Failed to generate sales order PDF");
        }
    }
};

const toggleOrderStatus = async (req, res) => {
    try {
        const { documentNumber } = req.params;
        const salesOrder = await SalesOrder.find({ documentNumber });
        if (!salesOrder || salesOrder.length === 0) {
            return res.status(404).json(new ApiResponse(404, null, "Sales order not found"));
        }

        await Promise.all(salesOrder.map(async (order) => {
            order.status = order.status === 'Processed' ? 'Unprocessed' : 'Processed';
            await order.save();
        }));
        return res.status(200).json(new ApiResponse(200, salesOrder, "Sales order status toggled successfully"));
    } catch (err) {
        console.error("Error toggling sales order status:", err);
        return res.status(500).json(new ApiResponse(500, null, "Failed to toggle sales order status"));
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
    AddProductToSalesOrder,
    getProductsBySalesOrderNumberDashboard,
    createPayment,
    importBulkSalesOrders,
    deleteSalesOrderById,
    createBulkSalesOrderAdmin,
    downloadSalesOrderPdf,
    toggleOrderStatus
};