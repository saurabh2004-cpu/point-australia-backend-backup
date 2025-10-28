// controllers/pricingGroupDiscountController.js
import ItemBasedDiscounts from '../models/itemBasedDiscounts.schema.js';
import PricingGroups from "../models/pricingGroups.schema.js";
import User from "../models/user.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import csv from "csv-parser";
import fs from "fs";

// Create a new pricing group discount
const createItemBasedDiscount = async (req, res) => {

    console.log("create item based discount");
    try {
        const { customerId, percentage, productSku, } = req.body;

        // Validate required fields
        if (!productSku || !customerId || percentage === undefined) {
            throw new ApiError(400, "All fields are required");
        }

        // Check if user exists
        const user = await User.findOne({ customerId });
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        // Validate percentage
        if (percentage < 0 || percentage > 100) {
            throw new ApiError(400, "Percentage must be between 0 and 100");
        }


        // Create new discount
        const discount = await ItemBasedDiscounts.create({
            customerId,
            percentage,
            productSku,
            // pricingGroup: pricingGroupId
        });

        // Populate references
        await discount.populate("pricingGroup");
        await discount.populate("customerId");

        res.json(
            new ApiResponse(200, discount, "Pricing group discount created successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get all pricing group discounts
const getAllItemBasedDiscounts = async (req, res) => {
    console.log("/get-item-based-discounts")
    try {
        const itemBasedDiscounts = await ItemBasedDiscounts.aggregate([
            // Group by customerId
            {
                $group: {
                    _id: "$customerId",
                    // Get the first document for each customerId
                    doc: { $first: "$$ROOT" }
                }
            },
            // Replace the root with the first document
            { $replaceRoot: { newRoot: "$doc" } },
            // Lookup to populate pricingGroup
            {
                $lookup: {
                    from: "pricinggroups",
                    localField: "pricingGroup",
                    foreignField: "_id",
                    as: "pricingGroup"
                }
            },
            // Unwind the pricingGroup array
            {
                $unwind: {
                    path: "$pricingGroup",
                    preserveNullAndEmptyArrays: true
                }
            },
            // Sort by customerId
            { $sort: { createdAt: -1 } }
        ]);

        if (!itemBasedDiscounts || itemBasedDiscounts.length === 0) {
            throw new ApiError(404, "Item based discounts not found");
        }

        res.status(200).json(
            new ApiResponse(200, itemBasedDiscounts, "Unique item based discounts retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

//get by customer id
const getItemBasedDiscountsByCustomerId = async (req, res) => {
    try {
        const { customerId } = req.params;

        const discounts = await ItemBasedDiscounts.find({ customerId })
            .populate("pricingGroup", "name")

        if (!discounts) {
            throw new ApiError(404, "Pricing group discounts not found");
        }

        res.status(200).json(
            new ApiResponse(200, discounts, "Pricing group discounts retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get discount by ID
const geItemBasedDiscountById = async (req, res) => {
    try {
        const { id } = req.params;

        const discount = await ItemBasedDiscounts.findById(id)
            .populate("pricingGroup")
            .populate("customerId");

        if (!discount) {
            throw new ApiError(404, "Pricing group discount not found");
        }

        res.status(200).json(
            new ApiResponse(200, discount, "Pricing group discount retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Update pricing group discount
const updateItemBasedDiscountDiscount = async (req, res) => {
    try {
        const { id } = req.params;
        const { percentage, productSku, customerId } = req.body;

        console.log("update pricing group discount", req.body)

        if (percentage === undefined) {
            throw new ApiError(400, "Percentage is required");
        }

        if (percentage < 0 || percentage > 100) {
            throw new ApiError(400, "Percentage must be between 0 and 100");
        }

        const discount = await ItemBasedDiscounts.findByIdAndUpdate(
            id,
            { customerId, productSku, percentage },
            { new: true, runValidators: true }
        )
            .populate("customerId",);

        if (!discount) {
            throw new ApiError(404, "Pricing group discount not found");
        }

        res.status(200).json(
            new ApiResponse(200, discount, "Pricing group discount updated successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Delete pricing group discount
const deleteItemBasedDiscountDiscount = async (req, res) => {
    try {
        const { id } = req.params;

        const discount = await ItemBasedDiscounts.findByIdAndDelete(id);

        if (!discount) {
            throw new ApiError(404, "Pricing group discount not found");
        }

        res.status(200).json(
            new ApiResponse(200, null, "Pricing group discount deleted successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const deleteItemBasedDiscountDiscountByCustomerId = async (req, res) => {
    try {
        const { id } = req.params;

        const discount = await ItemBasedDiscounts.deleteMany({ customerId: id });

        if (!discount) {
            throw new ApiError(404, "Pricing group discount not found");
        }

        res.status(200).json(
            new ApiResponse(200, null, "Pricing group discount deleted successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Import pricing group discounts from CSV
const importItemBasedDiscountDiscounts = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const allProcessedDiscounts = [];
        const importStats = {
            totalRows: 0,
            processedCustomers: 0,
            createdDiscounts: 0,
            updatedDiscounts: 0,
            skippedDiscounts: 0,
            errors: 0,
            errorDetails: []
        };

        // Read CSV
        const fileContent = fs.readFileSync(file.path, "utf8");
        const lines = fileContent.split("\n").filter(line => line.trim() !== "");

        for (const [rowIndex, line] of lines.entries()) {
            try {
                // Skip header
                if (rowIndex === 0) continue;

                // Parse line with basic CSV splitting
                const columns = line.split(",").map(c => c.replace(/"/g, "").trim());

                const customerId = columns[0];
                if (!customerId || customerId === "Customer Id") continue;

                importStats.totalRows++;
                importStats.processedCustomers++;

                // Process chunks of 4 starting from column 2
                for (let i = 1; i < columns.length; i += 4) {
                    const productSku = columns[i];
                    const percentageStr = columns[i + 1];
                    // currency = columns[i + 2], unitPrice = columns[i + 3] (ignored for schema)

                    if (!productSku || !percentageStr) continue;

                    let percentage = parseFloat(percentageStr.replace("%", ""));
                    if (isNaN(percentage) || percentage < 0 || percentage > 100) {
                        importStats.skippedDiscounts++;
                        continue;
                    }

                    // Check if discount exists
                    const existingDiscount = await ItemBasedDiscounts.findOne({
                        customerId,
                        productSku
                    });

                    let discount;
                    if (existingDiscount) {
                        existingDiscount.percentage = percentage;
                        discount = await existingDiscount.save();
                        importStats.updatedDiscounts++;
                    } else {
                        discount = await ItemBasedDiscounts.create({
                            customerId,
                            productSku,
                            percentage
                        });
                        importStats.createdDiscounts++;
                    }

                    if (discount) {
                        allProcessedDiscounts.push({
                            ...discount.toObject(),
                            customerId,
                            productSku
                        });
                    }
                }
            } catch (err) {
                importStats.errors++;
                importStats.errorDetails.push({
                    rowIndex,
                    error: err.message
                });
            }
        }

        // Clean up file
        fs.unlinkSync(file.path);

        res.status(200).json(
            new ApiResponse(
                200,
                { importStats, processedDiscounts: allProcessedDiscounts },
                "Customer item discounts imported successfully"
            )
        );
    } catch (error) {
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};



// Get discounts for a specific user
const getUserItemBasedDiscountDiscounts = async (req, res) => {
    try {
        const { customer } = req.params;

        const discounts = await ItemBasedDiscounts.find({ customerId: customer })
            .populate("pricingGroup", "name")
            .sort({ createdAt: -1 });

        res.status(200).json(
            new ApiResponse(200, { discounts, total: discounts.length }, "User pricing group discounts retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


// Export pricing group discounts in the same format as import CSV
const exportItemBasedDiscountCSV = async (req, res) => {
    try {
        // Fetch all discounts with pricingGroup populated
        const discounts = await ItemBasedDiscounts.find()
            .populate("pricingGroup", "name")
            .sort({ customerId: 1, productSku: 1 });

        if (!discounts || discounts.length === 0) {
            throw new ApiError(404, "No pricing group discounts found");
        }

        // Group discounts by customerId
        const discountsByCustomer = {};
        discounts.forEach(discount => {
            const customerId = discount.customerId;
            if (!discountsByCustomer[customerId]) {
                discountsByCustomer[customerId] = [];
            }

            discountsByCustomer[customerId].push({
                productSku: discount.productSku,
                percentage: discount.percentage,
                currency: discount.currency || "", // optional
                unitPrice: discount.unitPrice || "" // optional
            });
        });

        // Build CSV header
        let csvData = 'Customer Id,Product SKU,Percentage,Currency,Unit Price';

        // Add repeating headers for additional product slots (up to 18 for example)
        for (let i = 2; i <= 18; i++) {
            csvData += `,Product SKU ${i},Percentage ${i},Currency ${i},Unit Price ${i}`;
        }
        csvData += '\n';

        // Build CSV rows
        for (const [customerId, customerDiscounts] of Object.entries(discountsByCustomer)) {
            let row = `"${customerId}"`;

            // Flatten discounts into row (each product = 4 columns)
            for (let i = 0; i < 18; i++) {
                if (i < customerDiscounts.length) {
                    const discount = customerDiscounts[i];
                    row += `,"${discount.productSku || ""}","${discount.percentage || ""}","${discount.currency || ""}","${discount.unitPrice || ""}"`;
                } else {
                    row += ',,,,'; // Empty cells for unused slots
                }
            }

            csvData += row + '\n';
        }

        // Send CSV file as download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="customer_item_discounts_export.csv"');
        res.setHeader('Content-Length', Buffer.byteLength(csvData, 'utf8'));

        return res.send(csvData);

    } catch (error) {
        console.error("CSV export error:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};







export {
    createItemBasedDiscount,
    getAllItemBasedDiscounts,
    geItemBasedDiscountById,
    getItemBasedDiscountsByCustomerId,
    updateItemBasedDiscountDiscount,
    deleteItemBasedDiscountDiscount,
    importItemBasedDiscountDiscounts,
    getUserItemBasedDiscountDiscounts,
    exportItemBasedDiscountCSV,
    deleteItemBasedDiscountDiscountByCustomerId
};