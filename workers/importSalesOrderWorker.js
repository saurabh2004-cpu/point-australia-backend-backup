import { parentPort, workerData } from 'worker_threads';
import mongoose from 'mongoose';
import SalesOrder from '../models/salesOrder.schema.js';
import NetTerms from '../models/netTerms.schema.js';
import User from '../models/user.schema.js';
import Product from '../models/products.schema.js';

console.log("Worker started successfully");

// Connect to MongoDB
const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_DB_URI);
        console.log('Worker connected to MongoDB');
    } catch (error) {
        console.error('Worker MongoDB connection error:', error);
        process.exit(1);
    }
};

const processSalesOrders = async () => {
    await connectDB();

    const { chunk } = workerData;
    const results = {
        success: 0,
        errors: 0,
        errorMessages: []
    };

    // Track orders we've already created NetTerms for
    const ordersWithNetTerms = new Set();

    try {
        for (const row of chunk) {

            console.log("row of chunk", row)

            try {
                // Extract numbers from pack description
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

                // Addresses
                const shippingAddress = {
                    shippingAddressLineOne: (row["Shipping Address"] || "").replace(/\n/g, ", ")
                };

                const billingAddress = {
                    billingAddressLineOne: (row["Billing Address"] || "").replace(/\n/g, ", ")
                };

                // Sales order data for THIS LINE ITEM
                const salesOrderData = {
                    date: new Date(row.Date).toISOString().split('T')[0],
                    documentNumber: row["Document Number"],
                    customerName: row.Name,
                    customerNumber: row["Customer Id"],
                    salesChannel: row["Sales Channel"],
                    trackingNumber: row["Tracking #1"] || null,
                    shippingAddress: shippingAddress,
                    billingAddress: billingAddress,
                    customerPO: row["Customer PO#"] || null,
                    itemSku: row.Item,
                    packQuantity: packQty.toString(),
                    unitsQuantity: qty.toString(),
                    amount: amount,
                    finalAmount: amount,
                    totalAmount: amount,
                    packType: row.Units || "Pack of " + packQty,
                };

                console.log(`Processing line item: ${row["Document Number"]} - ${row.Item}`);

                // Check if this specific line item already exists
                const existingLineItem = await SalesOrder.findOne({
                    documentNumber: row["Document Number"],
                    itemSku: row.Item,
                    customerNumber: row["Customer Id"]
                });

                if (existingLineItem) {
                    console.log(`Skipping existing line item: ${row["Document Number"]} - ${row.Item}`);
                    continue;
                }

                // Create sales order for this line item
                const savedOrder = await SalesOrder.create(salesOrderData);

                if (!savedOrder) {
                    throw new Error(`Error creating sales order line item ${row["Document Number"]} - ${row.Item}`);
                }

                // Update product stock
                const updatedProduct = await Product.findOne({ sku: row.Item });
                if (updatedProduct) {
                    updatedProduct.stockLevel -= Number(qty);
                    await updatedProduct.save();
                    console.log(`Updated stock for ${row.Item}: -${qty}`);
                } else {
                    console.warn(`Product not found for SKU: ${row.Item}`);
                }

                // Create NetTerms - ONLY ONCE per document number
                if (!ordersWithNetTerms.has(row["Document Number"])) {
                    const customer = await User.findOne({ customerName: row.Name });
                    if (customer) {
                        const addDays = (date, days) => {
                            const result = new Date(date);
                            result.setDate(result.getDate() + parseInt(days));
                            return result;
                        };

                        const netTermDate = new Date(savedOrder.date);
                        const netTermsDays = customer.netTerms ? parseInt(customer.netTerms.replace(/\D/g, '')) : 0;
                        const dueDate = addDays(netTermDate, netTermsDays);

                        await NetTerms.create({
                            salesOrderId: savedOrder._id,
                            customerId: customer._id,
                            netTerms: customer.netTerms,
                            dueDate: dueDate
                        });

                        ordersWithNetTerms.add(row["Document Number"]);
                        console.log(`Created net terms for order ${row["Document Number"]}`);
                    } else {
                        console.warn(`Customer not found: ${row.Name}`);
                    }
                }

                results.success++;
                console.log(`Successfully processed line item: ${row["Document Number"]} - ${row.Item}`);

            } catch (error) {
                results.errors++;
                const errorMsg = `Error processing ${row["Document Number"] || 'unknown'} - ${row.Item || 'unknown'}: ${error.message}`;
                results.errorMessages.push(errorMsg);
                console.error(errorMsg);
            }
        }

        console.log(`Worker completed: ${results.success} success, ${results.errors} errors`);
        parentPort.postMessage({
            type: 'success',
            data: results
        });

    } catch (error) {
        console.error('Worker fatal error:', error);
        parentPort.postMessage({
            type: 'error',
            error: error.message
        });
    } finally {
        await mongoose.connection.close();
        console.log('Worker MongoDB connection closed');
    }
};

// Start processing
processSalesOrders().catch(error => {
    console.error('Unhandled worker error:', error);
    parentPort.postMessage({
        type: 'error',
        error: error.message
    });
});