import PricingGroupsDiscount from "../models/pricingGroupsDiscounts.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import fs from "fs";
import PricingGroup from '../models/pricingGroups.schema.js'
import User from '../models/user.schema.js'
import PricingGroups from "../models/pricingGroups.schema.js";
import mongoose from "mongoose";


const createPricingGroupsDiscount = async (req, res) => {
    try {
        if (!req.body) {
            return res.json(new ApiResponse(400, null, "Request body is empty"));
        }

        const { customers, pricingGroupId, percentage } = req.body;

        // Validate the structure for new schema
        if (!Array.isArray(customers) || customers.length === 0) {
            return res.json(new ApiResponse(400, null, "Customers array is required with user and percentage"));
        }

        if (!pricingGroupId) {
            return res.json(new ApiResponse(400, null, "Pricing group ID is required"));
        }

        // Validate percentage format
        const percentageValue = parseFloat(percentage.toString().replace(/[+-]/g, ''));
        if (isNaN(percentageValue) || percentageValue <= 0 || percentageValue > 100) {
            return res.json(new ApiResponse(400, null, "Invalid percentage value. Must be between 0 and 100"));
        }

        // Remove customers that already exist in any pricing group
        const existingCustomers = await PricingGroupsDiscount.find({
            'customers.user': { $in: customers }
        }).distinct('customers.user');

        const newCustomers = customers.filter(customerId =>
            !existingCustomers.includes(customerId)
        );

        console.log('New customers to add:', newCustomers);
        console.log('Existing customers (will not be added):', existingCustomers);

        // Only create new pricing group discount if there are new customers
        let createdDiscount = null;
        if (newCustomers.length > 0) {
            const transformedCustomers = newCustomers.map(customerId => ({
                user: customerId,
                percentage: percentage
            }));

            createdDiscount = await PricingGroupsDiscount.create({
                customers: transformedCustomers,
                pricingGroup: pricingGroupId
            });

            if (!createdDiscount) {
                throw new ApiError(500, "Error while creating PricingGroupsDiscount");
            }
        }

        // Update ALL customers (both new and existing) in User collection
        const updatedUsers = await User.updateMany(
            {
                _id: { $in: customers }
            },
            {
                $set: { markupDiscount: percentage },
            }
        );

        console.log(`Updated ${updatedUsers.modifiedCount} customers with markupDiscount: ${percentage}`);

        const responseData = {
            createdDiscount: createdDiscount,
            summary: {
                totalCustomersRequested: customers.length,
                newCustomersAdded: newCustomers.length,
                existingCustomersSkipped: existingCustomers.length,
                customersUpdatedInUserCollection: updatedUsers.modifiedCount
            }
        };

        let message = "Pricing Groups Discount processed successfully";
        if (existingCustomers.length > 0) {
            message += ` ${existingCustomers.length} customer(s) were already in pricing groups and were not added to the new group.`;
        }

        return res.json(new ApiResponse(200, responseData, message));
    } catch (error) {
        console.error('Create pricing groups discount error:', error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getAllUniquePricingGroupsDiscounts = async (req, res) => {
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.find()
            .populate('pricingGroup')
        // .populate('customers.user', 'customerId customerName contactName storeName');

        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "Pricing Groups Discounts not found"));
        }
        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "Pricing Groups Discounts retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const allPricingGroupsDiscounts = async (req, res) => {
    try {
        // Use aggregation to get unique pricing groups discounts
        const pricingGroupsDiscounts = await PricingGroupsDiscount.aggregate([
            {
                $group: {
                    _id: "$pricingGroup", // Group by pricingGroup
                    // Get the first document in each group
                    id: { $first: "$_id" },
                    customers: { $first: "$customers" },
                    createdAt: { $first: "$createdAt" },
                    updatedAt: { $first: "$updatedAt" }
                }
            },
            {
                $lookup: {
                    from: "pricinggroups", // Collection name for PricingGroups
                    localField: "_id",
                    foreignField: "_id",
                    as: "pricingGroup"
                }
            },
            {
                $unwind: {
                    path: "$pricingGroup",
                    preserveNullAndEmptyArrays: true // Keep documents even if pricingGroup not found
                }
            },
            {
                $lookup: {
                    from: "users", // Collection name for User
                    localField: "customers.user",
                    foreignField: "_id",
                    as: "populatedCustomers"
                }
            },
            {
                $addFields: {
                    customers: {
                        $map: {
                            input: "$customers",
                            as: "customer",
                            in: {
                                user: {
                                    $arrayElemAt: [
                                        {
                                            $filter: {
                                                input: "$populatedCustomers",
                                                as: "populatedUser",
                                                cond: { $eq: ["$$populatedUser._id", "$$customer.user"] }
                                            }
                                        },
                                        0
                                    ]
                                },
                                percentage: "$$customer.percentage"
                            }
                        }
                    }
                }
            },
            {
                $project: {
                    _id: "$id",
                    pricingGroup: 1,
                    createdAt: 1,
                    updatedAt: 1,
                }
            },
            {
                $sort: {
                    "pricingGroup.name": 1 // Sort by pricing group name
                }
            }
        ]);

        if (!pricingGroupsDiscounts || pricingGroupsDiscounts.length === 0) {
            return res.json(new ApiResponse(404, null, "Pricing Groups Discounts not found"));
        }

        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "Unique Pricing Groups Discounts retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getPricingGroupsDiscopuntsBYCustomerId = async (req, res) => {
    console.log("customerId", req.params.customerId)
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.find({
            'customers.user': req.params.customerId
        })
            .populate('pricingGroup')
            .populate('customers.user', 'customerId customerName contactName storeName');

        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "Pricing Groups Discounts not found"));
        }

        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "Pricing Groups Discounts retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const getPricingGroupsDiscountById = async (req, res) => {
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.findById(req.params.id)
            .populate('pricingGroup')
            .populate('customers.user', 'customerId customerName contactName storeName');

        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "PricingGroupsDiscount not found"));
        }
        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "Pricing Groups Discount retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getPricingGroupDiscountByCustomerIdAndDiscountId = async (req, res) => {
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.findOne({
            'customers.user': req.params.customerId,
            _id: req.params.pricingGroupDiscountId
        })
            .populate('pricingGroup')
            .populate('customers.user', 'customerId customerName contactName storeName');

        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "PricingGroupsDiscount not found"));
        }
        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "Pricing Groups Discount retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const updatePricingGroupsDiscount = async (req, res) => {
    try {
        const { customers, pricingGroupId } = req.body;

        console.log("Received update data:", { customers, pricingGroupId });

        // Validate required fields
        if (!customers || !Array.isArray(customers) || customers.length === 0) {
            return res.json(new ApiResponse(400, null, "At least one customer with percentage is required"));
        }

        if (!pricingGroupId) {
            return res.json(new ApiResponse(400, null, "Pricing group is required"));
        }

        // Validate each customer object has the correct structure
        for (const customer of customers) {
            if (!customer.user || !customer.percentage) {
                return res.json(new ApiResponse(400, null, "Each customer must have user ID and percentage"));
            }

            // Validate percentage format
            const percentageValue = parseFloat(customer.percentage.toString().replace(/[+-]/g, ''));
            if (isNaN(percentageValue) || percentageValue <= 0 || percentageValue > 100) {
                return res.json(new ApiResponse(400, null, `Invalid percentage for customer: ${customer.percentage}`));
            }
        }

        // Get the current discount to compare customer changes
        const currentDiscount = await PricingGroupsDiscount.findById(req.params.id);
        if (!currentDiscount) {
            return res.json(new ApiResponse(404, null, "Pricing group discount not found"));
        }

        // Transform customers array to ensure proper structure
        const transformedCustomers = customers.map(customer => ({
            user: customer.user, // This should be the customer user ID string
            percentage: customer.percentage
        }));

        console.log("Transformed customers for update:", transformedCustomers);

        // Update the pricing group discount
        const updatedDiscount = await PricingGroupsDiscount.findByIdAndUpdate(
            req.params.id,
            {
                customers: transformedCustomers,
                pricingGroup: pricingGroupId
            },
            { new: true, runValidators: true }
        ).populate('customers.user', 'customerId customerName customerEmail')
            .populate('pricingGroup', 'name');

        if (!updatedDiscount) {
            return res.json(new ApiResponse(404, null, "Pricing group discount not found"));
        }

        // Update markupDiscount for each user in the User collection
        const updateUserPromises = transformedCustomers.map(async (customer) => {
            try {
                const updatedUser = await User.findByIdAndUpdate(
                    customer.user,
                    {
                        $set: { markupDiscount: customer.percentage }
                    },
                    { new: true }
                );
                console.log(`Updated user ${customer.user} with markupDiscount: ${customer.percentage}`);
                return updatedUser;
            } catch (error) {
                console.error(`Error updating user ${customer.user}:`, error);
                throw error;
            }
        });

        // Wait for all user updates to complete
        await Promise.all(updateUserPromises);

        console.log("Successfully updated pricing group discount and user markupDiscount fields");
        return res.json(new ApiResponse(200, updatedDiscount, "Pricing group discount updated successfully"));
    } catch (error) {
        console.error('Update error:', error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const updateCustomersPercentage = async (req, res) => {
    const { customerId, pricingGroupDiscountId } = req.params;

    const { percentage } = req.body;

    // Validate percentage format
    const percentageValue = parseFloat(percentage.toString().replace(/[+-]/g, ''));
    if (isNaN(percentageValue) || percentageValue <= 0 || percentageValue > 100) {
        return res.json(new ApiResponse(400, null, "Invalid percentage value. Must be between 0 and 100"));
    }

    try {
        const updatedDiscount = await PricingGroupsDiscount.findOneAndUpdate(
            {
                _id: pricingGroupDiscountId,
                "customers.user": customerId
            },
            {
                $set: { "customers.$.percentage": percentage }
            },
            {
                new: true
            }
        )

        const user = await User.findById(customerId)
        if (!user) {
            return res.json(new ApiResponse(404, null, "User not found"));
        }

        await User.findOneAndUpdate(
            { _id: customerId },
            { $set: { markupDiscount: percentage } },
            { new: true }
        );

        if (!updatedDiscount) {
            return res.json(new ApiResponse(404, null, "Pricing group discount not found"));
        }

        return res.json(new ApiResponse(200, updatedDiscount, "Pricing group discount updated successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const deletePricingGroupsDiscount = async (req, res) => {

    console.log("delete pricing groups discount", req.params.id);
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.findByIdAndDelete(req.params.id);
        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "PricingGroupsDiscount not found"));
        }
        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "PricingGroupsDiscount deleted successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const deleteCustomersAllPricingGroupsDiscount = async (req, res) => {
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.deleteMany({
            'customers.user': req.params.id
        });
        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "PricingGroupsDiscount not found"));
        }
        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "PricingGroupsDiscount deleted successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getCustomersOfPricingGroupDiscount = async (req, res) => {
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.findById(req.params.id).populate('customers')

        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "PricingGroupsDiscount not found"));
        }
        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "PricingGroupsDiscount retrieved successfully"));

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}

const importPricingGroupDiscounts = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const results = [];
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

        // Read the CSV file manually
        const fileContent = fs.readFileSync(file.path, 'utf8');
        const lines = fileContent.split('\n').filter(line => line.trim() !== '');

        // Parse CSV rows
        for (const [index, line] of lines.entries()) {
            try {
                // Skip header row
                if (index === 0) continue;

                // Parse CSV line (handle quoted values)
                const columns = [];
                let currentColumn = '';
                let inQuotes = false;

                for (let i = 0; i < line.length; i++) {
                    const char = line[i];

                    if (char === '"') {
                        inQuotes = !inQuotes;
                    } else if (char === ',' && !inQuotes) {
                        columns.push(currentColumn.trim());
                        currentColumn = '';
                    } else {
                        currentColumn += char;
                    }
                }
                columns.push(currentColumn.trim());

                const customerId = columns[0];

                // Skip empty rows
                if (!customerId || customerId === 'Customer Id') {
                    continue;
                }

                importStats.totalRows++;
                importStats.processedCustomers++;
                console.log(`\n=== Processing customer: ${customerId} ===`);

                // Process each pricing group column (pairs of Pricing Group and Price Level)
                for (let i = 1; i < columns.length; i += 2) {
                    const pricingGroupName = columns[i];
                    const percentageStr = columns[i + 1];

                    // Skip if no data for this pricing group
                    if (!pricingGroupName || !percentageStr) {
                        continue;
                    }

                    console.log(`Processing Pricing Group: ${pricingGroupName} - ${percentageStr}`);

                    // Clean up percentage value (remove % sign if present)
                    let percentage;
                    if (percentageStr.includes('%')) {
                        percentage = parseFloat(percentageStr.replace('%', ''));
                    } else {
                        percentage = parseFloat(percentageStr);
                    }

                    // Validate percentage
                    if (isNaN(percentage) || percentage < 0 || percentage > 100) {
                        console.log(`Invalid percentage for ${pricingGroupName}: ${percentageStr}`);
                        importStats.skippedDiscounts++;
                        continue;
                    }

                    // Find or create the pricing group using the CORRECT model (PricingGroups)
                    let pricingGroupDoc = await PricingGroup.findOne({
                        name: { $regex: new RegExp(`^${pricingGroupName.trim()}$`, "i") }
                    });

                    if (!pricingGroupDoc) {
                        // Create new pricing group if it doesn't exist
                        const slug = pricingGroupName
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, '-')
                            .replace(/(^-|-$)/g, '');

                        pricingGroupDoc = await PricingGroup.create({
                            name: pricingGroupName.trim(),
                            slug: slug
                        });
                        console.log(`✓ Created new pricing group: ${pricingGroupName}`);
                    }

                    // Find the customer by customerId (assuming customerId is stored in User model)
                    // let customerDoc = await User.findOne({
                    //     $or: [
                    //         { customerId: customerId },
                    //         // { _id: customerId } // Also check if customerId is actually the _id
                    //     ]
                    // });

                    // if (!customerDoc) {
                    //     console.log(`Customer not found: ${customerId}, skipping pricing group ${pricingGroupName}`);
                    //     importStats.skippedDiscounts++;
                    //     // continue;
                    // }

                    // Check if discount already exists for this customer and pricing group
                    const existingDiscount = await PricingGroupsDiscount.findOne({
                        pricingGroup: pricingGroupDoc._id,
                        customerId: customerId
                    });

                    let discount;

                    if (existingDiscount) {
                        // Update existing discount
                        existingDiscount.percentage = percentage;
                        discount = await existingDiscount.save();
                        importStats.updatedDiscounts++;
                        console.log(`✓ Updated discount for customer ${customerId}, pricing group ${pricingGroupName}`);
                    } else {
                        // Create new discount - make sure all required fields are provided
                        discount = await PricingGroupsDiscount.create({
                            pricingGroup: pricingGroupDoc._id,
                            customerId: customerId,
                            percentage: percentage
                        });
                        importStats.createdDiscounts++;
                        console.log(`✓ Created discount for customer ${customerId}, pricing group ${pricingGroupName}`);
                    }

                    // Add processed discount to the array
                    if (discount) {
                        const discountWithDetails = {
                            ...discount.toObject(),
                            pricingGroupName: pricingGroupName,
                            customerId: customerId
                        };
                        allProcessedDiscounts.push(discountWithDetails);
                    }
                }

            } catch (error) {
                console.error(`❌ Error processing row ${index}:`, error.message);
                importStats.errors++;
                importStats.errorDetails.push({
                    rowIndex: index,
                    error: error.message
                });
            }
        }

        // Clean up uploaded file
        fs.unlinkSync(file.path);

        console.log('\n=== IMPORT COMPLETED ===');
        console.log('Final stats:', importStats);
        console.log('Total processed discounts:', allProcessedDiscounts.length);

        res.status(200).json(
            new ApiResponse(200, {
                importStats,
                processedDiscounts: allProcessedDiscounts
            }, "Customer pricing group discounts imported successfully")
        );

    } catch (error) {
        // Clean up uploaded file in case of error
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const exportPricingGroupDiscounts = async (req, res) => {
    try {
        // Get all pricing group discounts with populated pricing groups
        const discounts = await PricingGroupsDiscount.find()
            .populate('pricingGroup')
            .sort({ customerId: 1 });

        // Group discounts by customerId
        const discountsByCustomer = {};
        discounts.forEach(discount => {
            if (!discountsByCustomer[discount.customerId]) {
                discountsByCustomer[discount.customerId] = [];
            }
            discountsByCustomer[discount.customerId].push({
                pricingGroupName: discount.pricingGroup?.name || 'Unknown',
                percentage: discount.percentage
            });
        });

        // Get all unique customer IDs
        const customerIds = Object.keys(discountsByCustomer).sort();

        // Create CSV header
        const header = [
            'Customer Id',
            'Customer - Group Pricing 1 : Pricing Group',
            'Customer - Group Pricing 1 : Price Level',
            'Customer - Group Pricing 2 : Pricing Group',
            'Customer - Group Pricing 2 : Price Level',
            'Customer - Group Pricing 3 : Pricing Group',
            'Customer - Group Pricing 3 : Price Level',
            'Customer - Group Pricing 4 : Pricing Group',
            'Customer - Group Pricing 4 : Price Level',
            'Customer - Group Pricing 5 : Pricing Group',
            'Customer - Group Pricing 5 : Price Level',
            'Customer - Group Pricing 6 : Pricing Group',
            'Customer - Group Pricing 6 : Price Level',
            'Customer - Group Pricing 7 : Pricing Group',
            'Customer - Group Pricing 7 : Price Level',
            'Customer - Group Pricing 8 : Pricing Group',
            'Customer - Group Pricing 8 : Price Level',
            'Customer - Group Pricing 9 : Pricing Group',
            'Customer - Group Pricing 9 : Price Level',
            'Customer - Group Pricing 10 : Pricing Group',
            'Customer - Group Pricing 10 : Price Level',
            'Customer - Group Pricing 11 : Pricing Group',
            'Customer - Group Pricing 11 : Price Level',
            'Customer - Group Pricing 12 : Pricing Group',
            'Customer - Group Pricing 12 : Price Level',
            'Customer - Group Pricing 13 : Pricing Group',
            'Customer - Group Pricing 13 : Price Level',
            'Customer - Group Pricing 14 : Pricing Group',
            'Customer - Group Pricing 14 : Price Level',
            'Customer - Group Pricing 15 : Pricing Group',
            'Customer - Group Pricing 15 : Price Level',
            'Customer - Group Pricing 16 : Pricing Group',
            'Customer - Group Pricing 16 : Price Level',
            'Customer - Group Pricing 17 : Pricing Group',
            'Customer - Group Pricing 17 : Price Level',
            'Customer - Group Pricing 18 : Pricing Group',
            'Customer - Group Pricing 18 : Price Level'
        ];

        // Create CSV rows
        const rows = [header.join(',')];

        customerIds.forEach(customerId => {
            const customerDiscounts = discountsByCustomer[customerId];
            const row = [customerId];

            // Add up to 18 pricing group pairs
            for (let i = 0; i < 18; i++) {
                if (i < customerDiscounts.length) {
                    const discount = customerDiscounts[i];
                    row.push(`"${discount.pricingGroupName}"`);
                    row.push(`"${discount.percentage}%"`);
                } else {
                    // Add empty cells for missing pricing groups
                    row.push('', '');
                }
            }

            rows.push(row.join(','));
        });

        // Create CSV content
        const csvContent = rows.join('\n');

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=pricing_group_discounts_export.csv');
        res.setHeader('Content-Length', csvContent.length);

        // Send CSV content
        res.status(200).send(csvContent);

    } catch (error) {
        console.error('Error exporting pricing group discounts:', error);
        throw new ApiError(500, error.message || "Error exporting pricing group discounts");
    }
};

const getCustomersByPricingGroup = async (req, res) => {
    try {
        const pricingGroupDiscount = await PricingGroupsDiscount.find({ pricingGroup: req.params.id })
            .populate('customers.user', 'customerId customerName customerEmail CustomerPhone');

        if (!pricingGroupDiscount) {
            throw new ApiError(404, 'Pricing group discount not found')
        }

        res.json(new ApiResponse(200, pricingGroupDiscount, "Customers by pricing group retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, "Internal Server Error")
    }
};

const removeCustomerFromPricingGroupDiscount = async (req, res) => {
    try {
        const { customerId, pricingGroupDiscountId } = req.params;

        // Validate inputs
        if (!customerId || !mongoose.Types.ObjectId.isValid(customerId)) {
            return res.status(400).json({
                statusCode: 400,
                message: "Valid customer ID is required"
            });
        }

        if (!pricingGroupDiscountId || !mongoose.Types.ObjectId.isValid(pricingGroupDiscountId)) {
            return res.status(400).json({
                statusCode: 400,
                message: "Valid pricing group discount ID is required"
            });
        }

        // Find the pricing group discount document
        const pricingGroupDiscount = await PricingGroupsDiscount.findById(pricingGroupDiscountId);

        if (!pricingGroupDiscount) {
            return res.status(404).json({
                statusCode: 404,
                message: "Pricing group discount not found"
            });
        }

        // Check if customer exists in the customers array
        const customerExists = pricingGroupDiscount.customers.some(
            customer => customer.user.toString() === customerId
        );

        if (!customerExists) {
            return res.status(404).json({
                statusCode: 404,
                message: "Customer not found in this pricing group discount"
            });
        }

        // Remove the customer from the customers array
        const updatedPricingGroupDiscount = await PricingGroupsDiscount.findByIdAndUpdate(
            pricingGroupDiscountId,
            {
                $pull: {
                    customers: { user: new mongoose.Types.ObjectId(customerId) }
                }
            },
            { new: true }
        ).populate('customers.user', 'customerId customerName customerEmail');

        // If no customers left,  delete the entire document
        if (updatedPricingGroupDiscount.customers.length === 0) {
            await PricingGroupsDiscount.findByIdAndDelete(pricingGroupDiscountId);
            return res.status(200).json({
                statusCode: 200,
                message: "Customer removed successfully and pricing group discount deleted as it has no more customers",
                data: null
            });
        }

        return res.status(200).json({
            statusCode: 200,
            message: "Customer removed successfully from pricing group discount",
            data: {
                pricingGroupDiscount: updatedPricingGroupDiscount,
                removedCustomerId: customerId,
                remainingCustomersCount: updatedPricingGroupDiscount.customers.length
            }
        });

    } catch (error) {
        console.error("Error removing customer from pricing group discount:", error);
        return res.status(500).json({
            statusCode: 500,
            message: "Internal server error while removing customer",
            error: error.message
        });
    }
};




export {
    createPricingGroupsDiscount,
    getAllUniquePricingGroupsDiscounts,
    allPricingGroupsDiscounts,
    getPricingGroupsDiscopuntsBYCustomerId,
    getPricingGroupsDiscountById,
    updatePricingGroupsDiscount,
    deletePricingGroupsDiscount,
    importPricingGroupDiscounts,
    exportPricingGroupDiscounts,
    deleteCustomersAllPricingGroupsDiscount,
    getCustomersByPricingGroup,
    removeCustomerFromPricingGroupDiscount,
    updateCustomersPercentage,
    getPricingGroupDiscountByCustomerIdAndDiscountId

};