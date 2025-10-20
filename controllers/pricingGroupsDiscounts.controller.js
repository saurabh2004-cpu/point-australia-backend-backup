import PricingGroupsDiscount from "../models/pricingGroupsDiscounts.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import fs from "fs";
import PricingGroup from '../models/pricingGroups.schema.js'
import User from '../models/user.schema.js'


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

        // Validate percentage format
        const percentageValue = parseFloat(percentage.toString().replace(/[+-]/g, ''));
        if (isNaN(percentageValue) || percentageValue <= 0 || percentageValue > 100) {
            return res.json(new ApiResponse(400, null, "Invalid percentage value. Must be between 0 and 100"));
        }

        // Transform customers array to match new schema structure
        const transformedCustomers = customers.map(customerId => ({
            user: customerId,
            percentage: percentage
        }));

        const pricingGroupsDiscount = await PricingGroupsDiscount.create({
            customers: transformedCustomers,
            pricingGroup: pricingGroupId
        });

        if (!pricingGroupsDiscount) {
            throw new ApiError(500, "Error while creating PricingGroupsDiscount");
        }

        // Update the markupDiscount field for all selected customers
        const updatedUsers = await User.updateMany(
            {
                _id: { $in: transformedCustomers.map(customer => customer.user) }
            },
            {
                $set: { markupDiscount: percentage },
            }
        );

        console.log(`Updated ${updatedUsers.modifiedCount} customers with markupDiscount: ${percentage}`);

        return res.json(new ApiResponse(200, pricingGroupsDiscount, "Pricing Groups Discount created successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};
const getAllUniquePricingGroupsDiscounts = async (req, res) => {
    try {
        const pricingGroupsDiscounts = await PricingGroupsDiscount.find()
            .populate('pricingGroup')
            .populate('customers.user', 'customerId customerName contactName storeName');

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
        const pricingGroupsDiscounts = await PricingGroupsDiscount.find()
            .populate('pricingGroup')
            .populate('customers.user', 'customerId customerName contactName storeName');

        if (!pricingGroupsDiscounts) {
            return res.json(new ApiResponse(404, null, "Pricing Groups Discounts not found"));
        }
        return res.json(new ApiResponse(200, pricingGroupsDiscounts, "Pricing Groups Discounts retrieved successfully"));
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

const updatePricingGroupsDiscount = async (req, res) => {
    try {
        const { customers, pricingGroupId } = req.body;

        // Validate required fields
        if (!customers || !Array.isArray(customers) || customers.length === 0) {
            return res.json(new ApiResponse(400, null, "At least one customer with percentage is required"));
        }

        if (!pricingGroupId) {
            return res.json(new ApiResponse(400, null, "Pricing group is required"));
        }

        // Validate each customer has required fields
        for (const customer of customers) {
            if (!customer.user || !customer.percentage) {
                return res.json(new ApiResponse(400, null, "Each customer must have user and percentage"));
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

        const updatedDiscount = await PricingGroupsDiscount.findByIdAndUpdate(
            req.params.id,
            {
                customers: customers,
                pricingGroup: pricingGroupId
            },
            { new: true, runValidators: true }
        )
            .populate('pricingGroup')
            .populate('customers.user', 'customerId customerName contactName storeName');

        if (!updatedDiscount) {
            return res.json(new ApiResponse(404, null, "Pricing group discount not found"));
        }

        // Update markupDiscount for all customers in the pricing group
        const customerIds = customers.map(customer => customer.user);

        // First, reset markupDiscount for customers who were removed from this pricing group
        const removedCustomers = currentDiscount.customers.filter(
            oldCustomer => !customerIds.includes(oldCustomer.user.toString())
        );

        if (removedCustomers.length > 0) {
            await User.updateMany(
                { _id: { $in: removedCustomers.map(c => c.user) } },
                { $set: { markupDiscount: null } }
            );
            console.log(`Reset markupDiscount for ${removedCustomers.length} removed customers`);
        }

        // Update markupDiscount for current customers with their individual percentages
        const updatePromises = customers.map(async (customer) => {
            await User.findByIdAndUpdate(
                customer.user,
                { $set: { markupDiscount: customer.percentage } }
            );
        });

        await Promise.all(updatePromises);

        console.log(`Updated markupDiscount for ${customers.length} customers`);

        return res.json(new ApiResponse(200, updatedDiscount, "Pricing group discount updated successfully"));
    } catch (error) {
        console.error('Update error:', error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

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

};