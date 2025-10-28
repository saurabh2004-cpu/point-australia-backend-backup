import CustomersSpecificAmounts from "../models/customersSpecificAmounts.schema.js";
import ApiError from "../utils/apiError.js";
import ApiResponse from "../utils/apiResponse.js";
import Product from "../models/products.schema.js";
import User from "../models/user.schema.js";
import fs from "fs";

// Create a new customer-specific amount
const createCustomerSpecificAmount = async (req, res) => {
    try {
        const { name, customers, basePrice, actualPrice, discountedPrice, product } = req.body;

        console.log("req.body in create amount", req.body);

        // Validation
        if (!name || !customers || basePrice == null || actualPrice == null || discountedPrice == null || product == null) {
            throw new ApiError(400, "All fields are required: name, customers, basePrice, actualPrice, discountedPrice");
        }

        if (!Array.isArray(customers) || customers.length === 0) {
            throw new ApiError(400, "Customers must be a non-empty array");
        }

        if (basePrice < 0 || actualPrice < 0 || discountedPrice < 0) {
            throw new ApiError(400, "Prices cannot be negative");
        }

        if (discountedPrice > actualPrice) {
            throw new ApiError(400, "Discounted price cannot be greater than actual price");
        }

        if (actualPrice < basePrice) {
            throw new ApiError(400, "Actual price cannot be less than base price");
        }

        // Check if name already exists
        const existing = await CustomersSpecificAmounts.findOne({ name });
        if (existing) {
            throw new ApiError(400, "A discount group with this name already exists");
        }

        // Create new record
        const newCustomerSpecificAmount = new CustomersSpecificAmounts({
            name,
            customers,
            basePrice,
            actualPrice,
            discountedPrice,
            product
        });

        await newCustomerSpecificAmount.save();

        return res.status(200).json(
            new ApiResponse(200, newCustomerSpecificAmount, "Customer-specific amount created successfully")
        );
    } catch (error) {
        console.error("Error creating customer-specific amount:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get all customer-specific amounts
const getAllCustomerSpecificAmounts = async (req, res) => {
    try {
        const data = await CustomersSpecificAmounts.find({})
            .populate("customers", "name")
            .populate("product", "ProductName sku")
            .sort({ createdAt: -1 });

        if (!data || data.length === 0) {
            throw new ApiError(404, "No customer-specific amounts found");
        }

        return res.status(200).json(
            new ApiResponse(200, data, "Customer-specific amounts retrieved successfully")
        );
    } catch (error) {
        console.error("Error fetching customer-specific amounts:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

//get all customers of a specific customer-specific amount
const getCustomersOfCustomerSpecificAmount = async (req, res) => {
    try {
        const { id } = req.params;

        if (!id) {
            throw new ApiError(400, "ID is required");
        }

        const record = await CustomersSpecificAmounts.findById(id)
            .populate("customers")
            .sort({ createdAt: -1 });

        if (!record) {
            throw new ApiError(404, "Customer-specific amount not found");
        }

        return res.status(200).json(
            new ApiResponse(200, record, "Customer-specific amount retrieved successfully")
        );
    } catch (error) {
        console.error("Error fetching customer-specific amount:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get a single record by customer ID (from authenticated user)
const getCustomerSpecificAmountCustomerId = async (req, res) => {

    console.log("get-customer-specific-amount", req.user._id)
    try {
        if (!req.user?._id) {
            throw new ApiError(400, "Customer ID is required");
        }

        const record = await CustomersSpecificAmounts.findOne({
            customers: { $in: [req.user._id] }
        });

        if (!record) {
            throw new ApiError(404, "Customer-specific amount not found");
        }

        return res.json(
            new ApiResponse(200, record, "Customer-specific amount retrieved successfully")
        );
    } catch (error) {
        console.error("Error fetching customer-specific amount:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get a single record by ID
const getCustomerSpecificAmountById = async (req, res) => {
    try {
        const { id } = req.params;

        if (!id) {
            throw new ApiError(400, "ID is required");
        }

        const record = await CustomersSpecificAmounts.findById(id);

        if (!record) {
            throw new ApiError(404, "Customer-specific amount not found");
        }

        return res.status(200).json(
            new ApiResponse(200, record, "Customer-specific amount retrieved successfully")
        );
    } catch (error) {
        console.error("Error fetching customer-specific amount:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Update a customer-specific amount
const updateCustomerSpecificAmount = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, customers, basePrice, actualPrice, discountedPrice, product } = req.body;

        if (!id) {
            throw new ApiError(400, "ID is required");
        }

        const record = await CustomersSpecificAmounts.findById(id);
        if (!record) {
            throw new ApiError(404, "Customer-specific amount not found");
        }

        // Check if name is being updated and if it already exists (excluding current record)
        if (name && name !== record.name) {
            const existing = await CustomersSpecificAmounts.findOne({
                name,
                _id: { $ne: id } // Exclude current record
            });
            if (existing) {
                throw new ApiError(400, "A record with this name already exists");
            }
        }

        // Validate customers array
        if (customers !== undefined) {
            if (!Array.isArray(customers) || customers.length === 0) {
                throw new ApiError(400, "Customers must be a non-empty array");
            }
        }

        // Validate prices
        if (basePrice !== undefined && basePrice < 0) {
            throw new ApiError(400, "Base price cannot be negative");
        }

        if (actualPrice !== undefined && actualPrice < 0) {
            throw new ApiError(400, "Actual price cannot be negative");
        }

        if (discountedPrice !== undefined && discountedPrice < 0) {
            throw new ApiError(400, "Discounted price cannot be negative");
        }

        // Get the new values or keep existing ones
        const newBase = basePrice !== undefined ? basePrice : record.basePrice;
        const newActual = actualPrice !== undefined ? actualPrice : record.actualPrice;
        const newDiscounted = discountedPrice !== undefined ? discountedPrice : record.discountedPrice;

        // Validate price relationships
        if (newDiscounted > newActual) {
            throw new ApiError(400, "Discounted price cannot be greater than actual price");
        }

        if (newActual < newBase) {
            throw new ApiError(400, "Actual price cannot be less than base price");
        }

        // Update fields
        if (name) record.name = name;
        if (customers) record.customers = customers;
        if (product) record.product = product;
        record.basePrice = newBase;
        record.actualPrice = newActual;
        record.discountedPrice = newDiscounted;

        await record.save();

        // Populate the record before returning
        const updatedRecord = await CustomersSpecificAmounts.findById(id)
            .populate('product')
            .populate('customers');

        return res.status(200).json(
            new ApiResponse(200, updatedRecord, "Customer-specific amount updated successfully")
        );
    } catch (error) {
        console.error("Error updating customer-specific amount:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Delete one record
const deleteCustomerSpecificAmount = async (req, res) => {
    try {
        const { id } = req.params;

        if (!id) {
            throw new ApiError(400, "ID is required");
        }

        const record = await CustomersSpecificAmounts.findById(id);
        if (!record) {
            throw new ApiError(404, "Customer-specific amount not found");
        }

        await CustomersSpecificAmounts.findByIdAndDelete(id);

        return res.status(200).json(
            new ApiResponse(200, record, "Customer-specific amount deleted successfully")
        );
    } catch (error) {
        console.error("Error deleting customer-specific amount:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Delete multiple records
const deleteMultipleCustomerSpecificAmounts = async (req, res) => {
    try {
        const { ids } = req.body;

        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            throw new ApiError(400, "IDs array is required and must not be empty");
        }

        const result = await CustomersSpecificAmounts.deleteMany({ _id: { $in: ids } });

        return res.status(200).json(
            new ApiResponse(200, { deletedCount: result.deletedCount }, `${result.deletedCount} record(s) deleted successfully`)
        );
    } catch (error) {
        console.error("Error deleting multiple customer-specific amounts:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get discounts by customer ID
const getCustomerSpecificAmountsByCustomerId = async (req, res) => {
    try {
        const { customerId } = req.params;

        if (!customerId) {
            throw new ApiError(400, "Customer ID is required");
        }

        const records = await CustomersSpecificAmounts.find({
            customers: customerId
        });

        if (!records || records.length === 0) {
            throw new ApiError(404, "No customer-specific amounts found for this customer");
        }

        return res.status(200).json(
            new ApiResponse(200, records, "Customer-specific amounts retrieved successfully")
        );
    } catch (error) {
        console.error("Error fetching customer-specific amounts by customer ID:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Add customers to an existing record
const addCustomersToCustomerSpecificAmount = async (req, res) => {
    try {
        const { id } = req.params;
        const { customers } = req.body;

        if (!id) {
            throw new ApiError(400, "ID is required");
        }

        if (!customers || !Array.isArray(customers) || customers.length === 0) {
            throw new ApiError(400, "Customers array is required and must not be empty");
        }

        const record = await CustomersSpecificAmounts.findById(id);
        if (!record) {
            throw new ApiError(404, "Customer-specific amount not found");
        }

        // Filter out duplicates
        const existingSet = new Set(record.customers.map(String));
        const newCustomers = customers.filter((c) => !existingSet.has(c));

        if (newCustomers.length === 0) {
            throw new ApiError(400, "All provided customers are already in this group");
        }

        record.customers.push(...newCustomers);
        await record.save();

        return res.status(200).json(
            new ApiResponse(200, record, `${newCustomers.length} customer(s) added successfully`)
        );
    } catch (error) {
        console.error("Error adding customers:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Remove customers from a record
const removeCustomerFromCustomerSpecificAmount = async (req, res) => {
    try {
        const { groupId, customerId } = req.params;

        if (!groupId || !customerId) {
            throw new ApiError(400, "Group ID and Customer ID are required");
        }

        // First, find the record to check customer count
        const existingRecord = await CustomersSpecificAmounts.findById(groupId);

        if (!existingRecord) {
            throw new ApiError(404, "Customer-specific amount group not found");
        }

        // Check if removing this customer would leave the group empty
        if (existingRecord.customers.length <= 1) {
            throw new ApiError(400, "Cannot remove the last customer. At least one customer must remain in the group.");
        }

        // Remove the customer using $pull
        const record = await CustomersSpecificAmounts.findByIdAndUpdate(
            groupId,
            { $pull: { customers: customerId } },
            { new: true }
        ).populate('customers'); // Populate to return full customer details

        return res.status(200).json(
            new ApiResponse(200, record, "Customer removed successfully")
        );
    } catch (error) {
        console.error("Error removing customer:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


const getCustomerSpecificAmountsById = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await CustomersSpecificAmounts.findById(id)
            .populate('customers')
            .populate('product');

        if (!record) {
            throw new ApiError(404, "Customer-specific amount not found");
        }

        return res.status(200).json(
            new ApiResponse(200, record, "Customer-specific amount retrieved successfully")
        );
    } catch (error) {
        console.error("Error fetching customer-specific amount by ID:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


const importCustomerSpecificAmounts = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const allProcessedGroups = [];
        const importStats = {
            totalRows: 0,
            processedGroups: 0,
            createdGroups: 0,
            updatedGroups: 0,
            skippedGroups: 0,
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

                // Parse line with proper CSV handling
                const columns = parseCSVLine(line);

                // Extract data from columns based on your CSV structure
                const groupName = columns[0]?.trim();
                const productSku = columns[1]?.trim().toUpperCase();
                const actualPercentage = parseFloat(columns[2]);
                const discountPercentage = parseFloat(columns[3]);

                // Extract all customers from remaining columns (from index 4 onwards)
                const customerIds = [];
                for (let i = 4; i < columns.length; i++) {
                    const customerId = columns[i]?.trim();
                    if (customerId && customerId !== '') {
                        customerIds.push(customerId.toUpperCase());
                    }
                }

                // Validate required fields
                if (!groupName || !productSku || isNaN(actualPercentage) || isNaN(discountPercentage)) {
                    importStats.skippedGroups++;
                    importStats.errorDetails.push({
                        rowIndex,
                        error: "Missing required fields or invalid percentages"
                    });
                    continue;
                }

                importStats.totalRows++;
                importStats.processedGroups++;

                // Find product to get base price
                const product = await Product.findOne({ sku: productSku });
                if (!product) {
                    importStats.skippedGroups++;
                    importStats.errorDetails.push({
                        rowIndex,
                        error: `Product with SKU ${productSku} not found`
                    });
                    continue;
                }

                // Find all valid customers
                const validCustomers = [];
                const invalidCustomers = [];

                for (const customerId of customerIds) {
                    const customer = await User.findOne({ customerId: customerId });
                    if (customer) {
                        validCustomers.push(customer._id);
                    } else {
                        invalidCustomers.push(customerId);
                    }
                }

                if (validCustomers.length === 0) {
                    importStats.skippedGroups++;
                    importStats.errorDetails.push({
                        rowIndex,
                        error: `No valid customers found for group ${groupName}`
                    });
                    continue;
                }

                // Calculate prices based on your requirements
                const basePrice = product.eachPrice || 0;

                // Calculate actual price: basePrice + (basePrice * actualPercentage / 100)
                const calculatedActualPrice = basePrice + (basePrice * actualPercentage / 100);

                // Calculate discounted price: actualPrice - (actualPrice * discountPercentage / 100)
                const calculatedDiscountedPrice = calculatedActualPrice - (calculatedActualPrice * discountPercentage / 100);

                // Check if group already exists
                const existingGroup = await CustomersSpecificAmounts.findOne({
                    name: groupName
                });

                let group;
                if (existingGroup) {
                    // Update existing group
                    existingGroup.itemSku = productSku;
                    existingGroup.actualPrice = calculatedActualPrice;
                    existingGroup.discountedPrice = calculatedDiscountedPrice;
                    existingGroup.customers = validCustomers;
                    existingGroup.product = product._id;
                    existingGroup.basePrice = product.eachPrice || 0;

                    group = await existingGroup.save();
                    importStats.updatedGroups++;
                } else {
                    // Create new group
                    group = await CustomersSpecificAmounts.create({
                        name: groupName,
                        itemSku: productSku,
                        actualPrice: calculatedActualPrice,
                        discountedPrice: calculatedDiscountedPrice,
                        customers: validCustomers,
                        basePrice: product.eachPrice || 0,
                        product: product._id
                    });
                    importStats.createdGroups++;
                }

                if (group) {
                    allProcessedGroups.push({
                        name: group.groupName,
                        productSku: group.itemSku,
                        basePrice: basePrice,
                        actualPercentage: actualPercentage,
                        calculatedActualPrice: calculatedActualPrice,
                        discountPercentage: discountPercentage,
                        calculatedDiscountedPrice: calculatedDiscountedPrice,
                        customerCount: validCustomers.length,
                        invalidCustomers: invalidCustomers
                    });
                }

                // Log warnings for invalid customers
                if (invalidCustomers.length > 0) {
                    console.warn(`Group ${groupName}: Invalid customers - ${invalidCustomers.join(', ')}`);
                }

            } catch (err) {
                importStats.errors++;
                importStats.errorDetails.push({
                    rowIndex,
                    error: err.message
                });
                console.error(`Error processing row ${rowIndex}:`, err);
            }
        }

        // Clean up file
        fs.unlinkSync(file.path);

        res.status(200).json(
            new ApiResponse(
                200,
                {
                    importStats,
                    processedGroups: allProcessedGroups
                },
                "Customer specific amount groups imported successfully"
            )
        );
    } catch (error) {
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


const exportCustomerSpecificAmounts = async (req, res) => {
    try {
        // Get all customer specific amount groups with populated data
        const groups = await CustomersSpecificAmounts.find({})
            .populate('product', 'sku eachPrice')
            .populate('customers', 'customerId')
            .sort({ createdAt: -1 });

        if (!groups || groups.length === 0) {
            throw new ApiError(404, "No customer specific amount groups found");
        }

        // CSV header - same as your import format
        let csvContent = 'customer-specific-amount-group-name,item-sku,actual price,discounted price';

        // Add customer columns (customer-1 to customer-6 as per your format)
        for (let i = 1; i <= 6; i++) {
            csvContent += `,customer-${i}`;
        }
        csvContent += '\n';

        // Process each group
        for (const group of groups) {
            const row = [];

            // Group name
            row.push(`"${group.name || ''}"`);

            // Product SKU
            row.push(`"${group.itemSku || ''}"`);

            // Calculate percentages from stored prices for export
            let actualPercentage = 0;
            let discountPercentage = 0;

            if (group.basePrice && group.basePrice > 0) {
                // Calculate actual percentage: (actualPrice - basePrice) / basePrice * 100
                actualPercentage = ((group.actualPrice - group.basePrice) / group.basePrice * 100).toFixed(2);

                // Calculate discount percentage: (actualPrice - discountedPrice) / actualPrice * 100
                discountPercentage = ((group.actualPrice - group.discountedPrice) / group.actualPrice * 100).toFixed(2);
            }

            // Actual price percentage
            row.push(`"${actualPercentage}"`);

            // Discounted price percentage  
            row.push(`"${discountPercentage}"`);

            // Add customer IDs (up to 6 as per your format)
            const customerIds = group.customers.map(customer => customer.customerId);
            for (let i = 0; i < 6; i++) {
                row.push(`"${customerIds[i] || ''}"`);
            }

            csvContent += row.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename="customer-specific-amount-groups-${Date.now()}.csv"`);

        // Send CSV content
        res.status(200).send(csvContent);

    } catch (error) {
        console.error('Export error:', error);
        throw new ApiError(error.statusCode || 500, error.message || "Error exporting customer specific amount groups");
    }
};

// Helper function to parse CSV lines with proper handling of commas within fields
function parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];

        if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += char;
        }
    }

    // Push the last field
    result.push(current.trim());

    return result;
}



export {
    createCustomerSpecificAmount,
    getAllCustomerSpecificAmounts,
    getCustomerSpecificAmountCustomerId,
    getCustomerSpecificAmountById,
    updateCustomerSpecificAmount,
    deleteCustomerSpecificAmount,
    deleteMultipleCustomerSpecificAmounts,
    getCustomerSpecificAmountsByCustomerId,
    addCustomersToCustomerSpecificAmount,
    removeCustomerFromCustomerSpecificAmount,
    getCustomersOfCustomerSpecificAmount,
    getCustomerSpecificAmountsById,
    importCustomerSpecificAmounts,
    exportCustomerSpecificAmounts
};