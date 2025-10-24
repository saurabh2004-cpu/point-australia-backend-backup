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

        console.log("saved order", savedOrder)


        // In your createSalesOrder function, modify the NetTerms creation:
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
        items
    } = req.body;

    console.log("Bulk sales order creation started");
    console.log("Number of items:", items?.length);

    try {
        // Validate required fields
        if (!date || !documentNumber || !customerName || !salesChannel || !shippingAddress || !billingAddress || !items || !Array.isArray(items) || items.length === 0) {
            return res.json(new ApiResponse(400, null, "All required fields are missing or items array is empty"));
        }

        // Validate each item
        for (const item of items) {
            if (!item.itemSku || !item.unitsQuantity || !item.packQuantity || !item.amount) {
                return res.json(new ApiResponse(400, null, `Invalid item data: ${JSON.stringify(item)}`));
            }
        }

        // Find customer once
        const customer = await User.findOne({ customerName: customerName });
        if (!customer) {
            return res.json(new ApiResponse(400, null, "Customer not found"));
        }

        // Get all product SKUs in one query
        const skus = items.map(item => item.itemSku);
        const products = await Product.find({ sku: { $in: skus } });
        const productMap = new Map();
        products.forEach(product => {
            productMap.set(product.sku, product);
        });

        // Validate all products exist
        for (const item of items) {
            if (!productMap.has(item.itemSku)) {
                return res.json(new ApiResponse(400, null, `Product with SKU ${item.itemSku} not found`));
            }
        }

        // Calculate net terms once
        const netTermDate = date;
        const netTermsDays = parseInt(customer.netTerms?.replace(/\D/g, '')) || 0;
        const dueDate = AddDays(netTermDate, netTermsDays);

        // Create all sales orders in bulk
        const salesOrders = items.map(item => ({
            date: date,
            documentNumber: documentNumber,
            customerName: customerName,
            salesChannel: salesChannel,
            trackingNumber: trackingNumber || '',
            shippingAddress: shippingAddress,
            billingAddress: billingAddress,
            customerPO: customerPO || '',
            itemSku: item.itemSku,
            packQuantity: item.packQuantity,
            packType: item.packType || 'Each',
            unitsQuantity: item.unitsQuantity,
            amount: item.amount,
            comments: comments || '',
            discountType: item.discountType,
            discountPercentages: item.discountPercentages
        }));

        const savedOrders = await SalesOrder.insertMany(salesOrders);
        console.log(`Created ${savedOrders.length} sales orders`);

        // Create net terms in bulk
        const netTermsData = savedOrders.map(order => ({
            salesOrderId: order._id,
            customerId: customer._id,
            netTerms: customer.netTerms,
            dueDate: dueDate
        }));

        const createdNetTerms = await NetTerms.insertMany(netTermsData);
        console.log(`Created ${createdNetTerms.length} net terms entries`);

        // Update product stock levels in bulk
        const productUpdates = [];
        const bulkProductOperations = [];

        for (const item of items) {
            const product = productMap.get(item.itemSku);
            const quantityToDeduct = item.unitsQuantity * item.packQuantity;

            product.stockLevel -= quantityToDeduct;

            // Track updates for logging
            productUpdates.push({
                sku: item.itemSku,
                oldStock: product.stockLevel + quantityToDeduct,
                newStock: product.stockLevel,
                deducted: quantityToDeduct
            });

            // Add to bulk operations
            bulkProductOperations.push({
                updateOne: {
                    filter: { sku: item.itemSku },
                    update: { $inc: { stockLevel: -quantityToDeduct } }
                }
            });
        }

        // Execute bulk product update
        if (bulkProductOperations.length > 0) {
            await Product.bulkWrite(bulkProductOperations);
            console.log(`Updated stock levels for ${bulkProductOperations.length} products`);
        }

        // Log stock updates for debugging
        console.log("Stock level updates:", productUpdates);

        // Clear customer cart
        try {
            await Cart.deleteMany({ customerId: customer._id });
            console.log("Cleared customer cart");
        } catch (cartError) {
            console.warn("Could not clear cart, but order was created:", cartError.message);
            // Don't fail the entire request if cart clearing fails
        }

        const responseData = {
            orders: savedOrders,
            netTerms: createdNetTerms,
            documentNumber: documentNumber,
            totalOrders: savedOrders.length,
            stockUpdates: productUpdates
        };

        console.log("Bulk sales order creation completed successfully");
        res.json(new ApiResponse(200, responseData, `Successfully created ${savedOrders.length} sales orders`));

    } catch (error) {
        console.error("Error in bulk sales order creation:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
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
                    from: "products", // collection name in MongoDB (always lowercase plural!)
                    localField: "itemSku",
                    foreignField: "sku",
                    as: "product",
                },
            },
            { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
            {
                $addFields: {
                    taxApplied: "$product.taxable",
                    taxPercentages: {
                        $cond: {
                            if: "$product.taxable",
                            then: "$product.taxPercentages",
                            else: 0,
                        },
                    },
                },
            },
            {
                $project: {
                    product: 0, // hide full product object, keep only tax info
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
            sortStage = { amount: sortOrder === "asc" ? 1 : -1 };
        } else if (sortBy === "date") {
            sortStage = { date: sortOrder === "asc" ? 1 : -1 };
        }

        // 🔹 Aggregate pipeline for unique purchases
        const pipeline = [
            { $match: matchStage },
            {
                $group: {
                    _id: "$documentNumber",
                    doc: { $first: "$$ROOT" }, // pick one entry per documentNumber
                },
            },
            { $replaceRoot: { newRoot: "$doc" } },
            { $sort: sortStage },
            { $skip: skip },
            { $limit: limit },
            {
                $project: {
                    documentNumber: 1,
                    date: 1,
                    itemSku: 1,
                    packQuantity: 1,
                    unitsQuantity: 1,
                    amount: 1,
                    finalAmount: 1,
                    createdAt: 1,
                    customerName: 1,
                    salesChannel: 1,
                    trackingNumber: 1,
                    shippingAddress: 1,
                    billingAddress: 1,
                    customerPO: 1,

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

        // 🔹 Attach product info
        const purchasesWithProducts = await Promise.all(
            recentPurchases.map(async (purchase) => {
                const product = await Product.findOne({ sku: purchase.itemSku }).lean();

                if (product) {
                    purchase.product = product;
                    const sku1Images = (product.images || []).filter((img) => img.includes("_1"));

                    if (sku1Images.length > 0) {
                        purchase.product.imageUrl = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/product-images/${sku1Images[0]}`;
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
    createBulkSalesOrder
};