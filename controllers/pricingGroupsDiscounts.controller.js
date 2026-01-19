import PricingGroupsDiscount from "../models/pricingGroupsDiscounts.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import fs from "fs";
import PricingGroup from '../models/pricingGroups.schema.js'
import User from '../models/user.schema.js'
import PricingGroups from "../models/pricingGroups.schema.js";
import mongoose from "mongoose";


// const createPricingGroupsDiscount = async (req, res) => {
//     try {
//         if (!req.body) {
//             return res.json(new ApiResponse(400, null, "Request body is empty"));
//         }

//         const { customers, pricingGroupId, percentage } = req.body;

//         // Validate the structure for new schema
//         if (!Array.isArray(customers) || customers.length === 0) {
//             return res.json(new ApiResponse(400, null, "Customers array is required with user and percentage"));
//         }

//         if (!pricingGroupId) {
//             return res.json(new ApiResponse(400, null, "Pricing group ID is required"));
//         }

//         // Validate percentage format (allow + and - signs)
//         const percentageValue = parseFloat(percentage.toString().replace(/[+-]/g, ''));
//         if (isNaN(percentageValue) || percentageValue <= 0 || percentageValue > 100) {
//             return res.json(new ApiResponse(400, null, "Invalid percentage value. Must be between 0 and 100"));
//         }

//         // Validate that pricing group exists
//         const pricingGroupExists = await PricingGroups.findById(pricingGroupId);
//         if (!pricingGroupExists) {
//             return res.json(new ApiResponse(400, null, "Pricing group not found"));
//         }

//         // Validate that all customers exist
//         const existingUsers = await User.find({ _id: { $in: customers } });
//         if (existingUsers.length !== customers.length) {
//             return res.json(new ApiResponse(400, null, "One or more customers not found"));
//         }

//         // Check if customers already exist in ANY pricing group for this specific pricing group
//         const existingDiscounts = await PricingGroupsDiscount.find({
//             'pricingGroup': pricingGroupId,
//             'customers.user': { $in: customers }
//         });

//         const existingCustomerIds = new Set();
//         existingDiscounts.forEach(discount => {
//             discount.customers.forEach(customer => {
//                 if (customers.includes(customer.user.toString())) {
//                     existingCustomerIds.add(customer.user.toString());
//                 }
//             });
//         });

//         const newCustomers = customers.filter(customerId =>
//             !existingCustomerIds.has(customerId.toString())
//         );

//         console.log('New customers to add:', newCustomers);
//         console.log('Existing customers in this pricing group (will not be added):', Array.from(existingCustomerIds));

//         // Only create/update pricing group discount if there are new customers
//         let createdOrUpdatedDiscount = null;

//         if (newCustomers.length > 0) {
//             const transformedCustomers = newCustomers.map(customerId => ({
//                 user: customerId,
//                 percentage: percentage
//             }));

//             // Check if pricing group discount already exists for this pricing group
//             const existingPricingGroupDiscount = await PricingGroupsDiscount.findOne({
//                 pricingGroup: pricingGroupId
//             });

//             if (existingPricingGroupDiscount) {
//                 // Add new customers to existing pricing group discount
//                 const updatedCustomers = [
//                     ...existingPricingGroupDiscount.customers,
//                     ...transformedCustomers
//                 ];

//                 createdOrUpdatedDiscount = await PricingGroupsDiscount.findByIdAndUpdate(
//                     existingPricingGroupDiscount._id,
//                     {
//                         customers: updatedCustomers
//                     },
//                     { new: true }
//                 ).populate('customers.user', 'customerId customerName contactName');
//             } else {
//                 // Create new pricing group discount
//                 createdOrUpdatedDiscount = await PricingGroupsDiscount.create({
//                     customers: transformedCustomers,
//                     pricingGroup: pricingGroupId
//                 }).then(doc =>
//                     doc.populate('customers.user', 'customerId customerName contactName')
//                 );
//             }

//             if (!createdOrUpdatedDiscount) {
//                 throw new ApiError(500, "Error while creating/updating PricingGroupsDiscount");
//             }
//         }

//         // Update ALL customers in User collection with the new markupDiscount
//         const updateUserPromises = customers.map(async (customerId) => {
//             try {
//                 const user = await User.findById(customerId);
//                 if (!user) return null;

//                 // Check if this pricing group already exists in user's markupDiscount
//                 const existingMarkupIndex = user?.markupDiscount?.findIndex(
//                     item => item.pricingGroup && item.pricingGroup.toString() === pricingGroupId
//                 );

//                 let updatedMarkupDiscount;

//                 if (existingMarkupIndex > -1) {
//                     // Update existing entry
//                     updatedMarkupDiscount = [...user.markupDiscount];
//                     updatedMarkupDiscount[existingMarkupIndex] = {
//                         pricingGroup: pricingGroupId,
//                         percentage: percentage
//                     };
//                 } else {
//                     // Add new entry
//                     updatedMarkupDiscount = [
//                         ...user.markupDiscount,
//                         {
//                             pricingGroup: pricingGroupId,
//                             percentage: percentage
//                         }
//                     ];
//                 }

//                 // Update the user
//                 const updatedUser = await User.findByIdAndUpdate(
//                     customerId,
//                     {
//                         $set: { markupDiscount: updatedMarkupDiscount }
//                     },
//                     { new: true }
//                 );

//                 return updatedUser ? 1 : 0;
//             } catch (error) {
//                 console.error(`Error updating user ${customerId}:`, error);
//                 return 0;
//             }
//         });

//         const updateResults = await Promise.all(updateUserPromises);
//         const customersUpdatedInUserCollection = updateResults.filter(result => result === 1).length;

//         console.log(`Updated ${customersUpdatedInUserCollection} customers with markupDiscount for pricing group ${pricingGroupId}`);

//         const responseData = {
//             createdOrUpdatedDiscount: createdOrUpdatedDiscount,
//             summary: {
//                 totalCustomersRequested: customers.length,
//                 newCustomersAdded: newCustomers.length,
//                 existingCustomersSkipped: existingCustomerIds.size,
//                 customersUpdatedInUserCollection: customersUpdatedInUserCollection
//             }
//         };

//         let message = "Pricing Groups Discount processed successfully";
//         if (existingCustomerIds.size > 0) {
//             message += ` ${existingCustomerIds.size} customer(s) were already in this pricing group and were not added again.`;
//         }

//         return res.json(new ApiResponse(200, responseData, message));
//     } catch (error) {
//         console.error('Create pricing groups discount error:', error);
//         throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
//     }
// };


const createPricingGroupsDiscount = async (req, res) => {
    try {
        const { customers, pricingGroupIds, percentage } = req.body;

        // Validation
        if (!customers || !Array.isArray(customers) || customers.length === 0) {
            return res.status(400).json({
                statusCode: 400,
                message: "Please provide at least one customer",
                success: false
            });
        }

        if (!pricingGroupIds || !Array.isArray(pricingGroupIds) || pricingGroupIds.length === 0) {
            return res.status(400).json({
                statusCode: 400,
                message: "Please provide at least one pricing group",
                success: false
            });
        }

        if (!percentage) {
            return res.status(400).json({
                statusCode: 400,
                message: "Please provide a discount percentage",
                success: false
            });
        }

        // Validate percentage value
        const percentageValue = parseFloat(percentage.toString().replace(/[+-]/g, ''));
        if (isNaN(percentageValue) || percentageValue <= 0 || percentageValue > 100) {
            return res.status(400).json({
                statusCode: 400,
                message: "Please enter a valid percentage between 0 and 100",
                success: false
            });
        }

        // Verify all pricing groups exist
        const pricingGroupsExist = await PricingGroups.find({
            _id: { $in: pricingGroupIds }
        });

        if (pricingGroupsExist.length !== pricingGroupIds.length) {
            return res.status(404).json({
                statusCode: 404,
                message: "One or more pricing groups not found",
                success: false
            });
        }

        // Verify all customers exist
        const customersExist = await User.find({
            _id: { $in: customers }
        });

        if (customersExist.length !== customers.length) {
            return res.status(404).json({
                statusCode: 404,
                message: "One or more customers not found",
                success: false
            });
        }

        // Create multiple pricing group discount documents
        const discountsToCreate = [];

        for (const pricingGroupId of pricingGroupIds) {
            // Check if document already exists for this pricing group
            const existingDiscount = await PricingGroupsDiscount.findOne({
                pricingGroup: pricingGroupId
            });

            if (existingDiscount) {
                // Update existing document by adding new customers
                const existingCustomerIds = existingDiscount.customers.map(c => c.user.toString());

                const newCustomers = customers
                    .filter(customerId => !existingCustomerIds.includes(customerId))
                    .map(customerId => ({
                        user: customerId,
                        percentage: percentage
                    }));

                if (newCustomers.length > 0) {
                    existingDiscount.customers.push(...newCustomers);
                    await existingDiscount.save();
                    discountsToCreate.push(existingDiscount);
                }
            } else {
                // Create new document
                const customerArray = customers.map(customerId => ({
                    user: customerId,
                    percentage: percentage
                }));

                const newDiscount = new PricingGroupsDiscount({
                    pricingGroup: pricingGroupId,
                    customers: customerArray
                });

                await newDiscount.save();
                discountsToCreate.push(newDiscount);
            }
        }

        return res.status(200).json({
            statusCode: 200,
            message: `Successfully created/updated ${discountsToCreate.length} pricing group discount(s)`,
            success: true,
            data: {
                created: discountsToCreate.length,
                discounts: discountsToCreate
            }
        });

    } catch (error) {
        console.error("Error creating multiple pricing group discounts:", error);
        return res.status(500).json({
            statusCode: 500,
            message: error.message || "Internal server error",
            success: false
        });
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
    // await PricingGroupsDiscount.deleteMany({});
    // return res.json(new ApiResponse(200, null, "Pricing Groups Discounts deleted successfully"));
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
                    createdAt: -1 // Sort by pricing group name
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

            // Validate percentage format (allow + and - signs)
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
            user: customer.user,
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
                const user = await User.findById(customer.user);
                if (!user) {
                    console.log(`User ${customer.user} not found`);
                    return null;
                }

                // Check if this pricing group already exists in user's markupDiscount
                const existingMarkupIndex = user.markupDiscount.findIndex(
                    item => item.pricingGroup && item.pricingGroup.toString() === pricingGroupId
                );

                let updatedMarkupDiscount;

                if (existingMarkupIndex > -1) {
                    // Update existing entry
                    updatedMarkupDiscount = [...user.markupDiscount];
                    updatedMarkupDiscount[existingMarkupIndex] = {
                        pricingGroup: pricingGroupId,
                        percentage: customer.percentage
                    };
                } else {
                    // Add new entry
                    updatedMarkupDiscount = [
                        ...user.markupDiscount,
                        {
                            pricingGroup: pricingGroupId,
                            percentage: customer.percentage
                        }
                    ];
                }

                // Update the user
                const updatedUser = await User.findByIdAndUpdate(
                    customer.user,
                    {
                        $set: { markupDiscount: updatedMarkupDiscount }
                    },
                    { new: true }
                );

                console.log(`Updated user ${customer.user} with markupDiscount for pricing group ${pricingGroupId}: ${customer.percentage}`);
                return updatedUser;
            } catch (error) {
                console.error(`Error updating user ${customer.user}:`, error);
                throw error;
            }
        });

        // Wait for all user updates to complete
        await Promise.all(updateUserPromises);

        // Also handle customers that were removed from the pricing group
        const previousCustomerIds = currentDiscount.customers.map(c => c.user.toString());
        const currentCustomerIds = transformedCustomers.map(c => c.user.toString());
        const removedCustomerIds = previousCustomerIds.filter(id => !currentCustomerIds.includes(id));

        if (removedCustomerIds.length > 0) {
            console.log("Removing pricing group from users:", removedCustomerIds);

            const removeUserPromises = removedCustomerIds.map(async (customerId) => {
                try {
                    const user = await User.findById(customerId);
                    if (!user) return null;

                    // Remove this pricing group from user's markupDiscount
                    const updatedMarkupDiscount = user.markupDiscount.filter(
                        item => !item.pricingGroup || item.pricingGroup.toString() !== pricingGroupId
                    );

                    const updatedUser = await User.findByIdAndUpdate(
                        customerId,
                        {
                            $set: { markupDiscount: updatedMarkupDiscount }
                        },
                        { new: true }
                    );

                    console.log(`Removed pricing group ${pricingGroupId} from user ${customerId}`);
                    return updatedUser;
                } catch (error) {
                    console.error(`Error removing pricing group from user ${customerId}:`, error);
                    throw error;
                }
            });

            await Promise.all(removeUserPromises);
        }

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

    // Validate percentage format - allow both positive and negative percentages
    const percentageStr = percentage.toString().trim();

    // Check if it matches format like +10, -10, 10, +5.5, -5.5
    const percentageRegex = /^[+-]?\d+(\.\d+)?$/;
    if (!percentageRegex.test(percentageStr.replace(/[+-]/, ''))) {
        return res.json(new ApiResponse(400, null, "Invalid percentage format. Must be a number with optional + or - sign"));
    }

    // Extract the numeric value for validation
    const numericValue = parseFloat(percentageStr.replace(/[+-]/, ''));
    if (isNaN(numericValue) || numericValue < 0 || numericValue > 100) {
        return res.json(new ApiResponse(400, null, "Invalid percentage value. Must be between 0 and 100"));
    }

    try {
        // First, get the pricing group discount to know which pricing group we're updating
        const pricingGroupDiscount = await PricingGroupsDiscount.findById(pricingGroupDiscountId);
        if (!pricingGroupDiscount) {
            return res.json(new ApiResponse(404, null, "Pricing group discount not found"));
        }

        const pricingGroupId = pricingGroupDiscount.pricingGroup;

        // Update the pricing group discount
        const updatedDiscount = await PricingGroupsDiscount.findOneAndUpdate(
            {
                _id: pricingGroupDiscountId,
                "customers.user": customerId
            },
            {
                $set: { "customers.$.percentage": percentageStr }
            },
            {
                new: true
            }
        ).populate('customers.user', 'customerId customerName customerEmail')
            .populate('pricingGroup', 'name');

        if (!updatedDiscount) {
            return res.json(new ApiResponse(404, null, "Pricing group discount not found or customer not in discount"));
        }

        // Update the user's markupDiscount
        const user = await User.findById(customerId);
        if (!user) {
            return res.json(new ApiResponse(404, null, "User not found"));
        }

        // FIX: Ensure markupDiscount is an array (handle null case)
        const currentMarkupDiscount = Array.isArray(user.markupDiscount) ? user.markupDiscount : [];

        // Check if this pricing group already exists in user's markupDiscount
        const existingMarkupIndex = currentMarkupDiscount.findIndex(
            item => item && item.pricingGroup && item.pricingGroup.toString() === pricingGroupId.toString()
        );

        let updatedMarkupDiscount;

        if (existingMarkupIndex > -1) {
            // Update existing entry
            updatedMarkupDiscount = [...currentMarkupDiscount];
            updatedMarkupDiscount[existingMarkupIndex] = {
                pricingGroup: pricingGroupId,
                percentage: percentageStr
            };
        } else {
            // Add new entry
            updatedMarkupDiscount = [
                ...currentMarkupDiscount,
                {
                    pricingGroup: pricingGroupId,
                    percentage: percentageStr
                }
            ];
        }

        // Update the user
        const updatedUser = await User.findByIdAndUpdate(
            customerId,
            {
                $set: { markupDiscount: updatedMarkupDiscount }
            },
            { new: true }
        );

        console.log(`Updated user ${customerId} with markupDiscount for pricing group ${pricingGroupId}: ${percentageStr}`);

        return res.json(new ApiResponse(200, {
            pricingGroupDiscount: updatedDiscount,
            user: {
                _id: updatedUser._id,
                markupDiscount: updatedUser.markupDiscount
            }
        }, "Pricing group discount updated successfully"));
    } catch (error) {
        console.error('Update customer percentage error:', error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
}


const deletePricingGroupsDiscount = async (req, res) => {
    console.log("delete pricing groups discount", req.params.id);
    try {
        // First, get the pricing group discount to know which customers to update
        const pricingGroupsDiscount = await PricingGroupsDiscount.findById(req.params.id);

        if (!pricingGroupsDiscount) {
            return res.json(new ApiResponse(404, null, "PricingGroupsDiscount not found"));
        }

        // Get all customer IDs from this pricing group discount
        const customerIds = pricingGroupsDiscount.customers.map(customer => customer.user.toString());
        const pricingGroupId = pricingGroupsDiscount.pricingGroup.toString();

        console.log(`Removing pricing group ${pricingGroupId} from ${customerIds.length} customers`);

        // Remove this pricing group from all customers' markupDiscount arrays
        if (customerIds.length > 0) {
            const updateResult = await User.updateMany(
                { _id: { $in: customerIds } },
                {
                    $pull: {
                        markupDiscount: {
                            pricingGroup: pricingGroupId
                        }
                    }
                }
            );

            console.log(`Updated ${updateResult.modifiedCount} users by removing pricing group ${pricingGroupId}`);
        }

        // Now delete the pricing group discount document
        await PricingGroupsDiscount.findByIdAndDelete(req.params.id);

        return res.json(new ApiResponse(200, {
            deletedDiscount: pricingGroupsDiscount,
            usersUpdated: customerIds.length
        }, "PricingGroupsDiscount deleted successfully and removed from all users"));

    } catch (error) {
        console.error('Delete pricing groups discount error:', error);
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
                console.log(`\n=== Processing customer: ${customerId} ===`);

                // Find the customer by customerId
                const customerDoc = await User.findOne({ customerId: customerId });
                if (!customerDoc) {
                    console.log(`❌ Customer not found: ${customerId}`);
                    importStats.skippedDiscounts++;
                    importStats.errorDetails.push({
                        rowIndex: index,
                        customerId: customerId,
                        error: "Customer not found"
                    });
                    continue;
                }

                importStats.processedCustomers++;

                // Process each pricing group column (pairs of Pricing Group and Price Level)
                for (let i = 1; i < columns.length; i += 2) {
                    const pricingGroupName = columns[i];
                    const priceLevelStr = columns[i + 1];

                    // Skip if no data for this pricing group
                    if (!pricingGroupName || !priceLevelStr || priceLevelStr.trim() === '') {
                        continue;
                    }

                    console.log(`Processing Pricing Group: ${pricingGroupName} - ${priceLevelStr}`);

                    // CORRECTED: Parse percentage value directly from string like "5%", "10%", "20%"
                    let percentageValue;

                    // Remove any percentage signs and trim whitespace
                    const cleanPriceLevel = priceLevelStr.replace('%', '').trim();

                    // Parse as float
                    percentageValue = parseFloat(cleanPriceLevel);

                    if (isNaN(percentageValue)) {
                        console.log(`❌ Invalid price level for ${pricingGroupName}: ${priceLevelStr}`);
                        importStats.skippedDiscounts++;
                        importStats.errorDetails.push({
                            rowIndex: index,
                            customerId: customerId,
                            pricingGroup: pricingGroupName,
                            error: `Invalid price level: ${priceLevelStr}`
                        });
                        continue;
                    }

                    // CORRECTED: Format percentage with + or - sign
                    let percentage;
                    if (percentageValue > 0) {
                        percentage = `+${percentageValue}`;
                    } else if (percentageValue < 0) {
                        percentage = `${percentageValue}`; // This will include the - sign
                    } else {
                        percentage = `+0`; // Zero case
                    }

                    console.log(`Converted "${priceLevelStr}" to percentage: ${percentage}`);

                    // Find or create the pricing group
                    let pricingGroupDoc = await PricingGroups.findOne({
                        name: { $regex: new RegExp(`^${pricingGroupName.trim()}$`, "i") }
                    });

                    if (!pricingGroupDoc) {
                        // Create new pricing group if it doesn't exist
                        const slug = pricingGroupName
                            .toLowerCase()
                            .replace(/[^a-z0-9]+/g, '-')
                            .replace(/(^-|-$)/g, '');

                        pricingGroupDoc = await PricingGroups.create({
                            name: pricingGroupName.trim(),
                            slug: slug
                        });
                        console.log(`✓ Created new pricing group: ${pricingGroupName}`);
                    }

                    // Check if discount already exists for this customer and pricing group
                    const existingDiscount = await PricingGroupsDiscount.findOne({
                        pricingGroup: pricingGroupDoc._id,
                        'customers.user': customerDoc._id
                    });

                    let discount;
                    let isNewDiscount = false;

                    if (existingDiscount) {
                        // Update existing customer percentage within the discount
                        existingDiscount.customers = existingDiscount.customers.map(customer =>
                            customer.user.toString() === customerDoc._id.toString()
                                ? { ...customer.toObject(), percentage: percentage }
                                : customer
                        );
                        discount = await existingDiscount.save();
                        importStats.updatedDiscounts++;
                        console.log(`✓ Updated discount for customer ${customerId}, pricing group ${pricingGroupName}`);
                    } else {
                        // Check if pricing group discount document exists (for other customers)
                        let pricingGroupDiscount = await PricingGroupsDiscount.findOne({
                            pricingGroup: pricingGroupDoc._id
                        });

                        if (pricingGroupDiscount) {
                            // Add customer to existing pricing group discount
                            pricingGroupDiscount.customers.push({
                                user: customerDoc._id,
                                percentage: percentage
                            });
                            discount = await pricingGroupDiscount.save();
                        } else {
                            // Create new pricing group discount document
                            discount = await PricingGroupsDiscount.create({
                                pricingGroup: pricingGroupDoc._id,
                                customers: [{
                                    user: customerDoc._id,
                                    percentage: percentage
                                }]
                            });
                        }
                        importStats.createdDiscounts++;
                        isNewDiscount = true;
                        console.log(`✓ Created discount for customer ${customerId}, pricing group ${pricingGroupName}`);
                    }

                    // Update User collection markupDiscount array
                    try {
                        const user = await User.findById(customerDoc._id);
                        if (user) {
                            const existingMarkupIndex = user.markupDiscount.findIndex(
                                item => item.pricingGroup && item.pricingGroup.toString() === pricingGroupDoc._id.toString()
                            );

                            let updatedMarkupDiscount;

                            if (existingMarkupIndex > -1) {
                                // Update existing entry
                                updatedMarkupDiscount = [...user.markupDiscount];
                                updatedMarkupDiscount[existingMarkupIndex] = {
                                    pricingGroup: pricingGroupDoc._id,
                                    percentage: percentage
                                };
                            } else {
                                // Add new entry
                                updatedMarkupDiscount = [
                                    ...user.markupDiscount,
                                    {
                                        pricingGroup: pricingGroupDoc._id,
                                        percentage: percentage
                                    }
                                ];
                            }

                            await User.findByIdAndUpdate(
                                customerDoc._id,
                                {
                                    $set: { markupDiscount: updatedMarkupDiscount }
                                }
                            );
                            console.log(`✓ Updated user markupDiscount for ${customerId}`);
                        }
                    } catch (userError) {
                        console.error(`❌ Error updating user ${customerId}:`, userError.message);
                    }

                    // Add processed discount to the array
                    if (discount) {
                        const discountWithDetails = {
                            _id: discount._id,
                            pricingGroup: pricingGroupDoc._id,
                            pricingGroupName: pricingGroupName,
                            customerId: customerId,
                            userId: customerDoc._id,
                            percentage: percentage,
                            originalPriceLevel: priceLevelStr,
                            action: isNewDiscount ? 'created' : 'updated',
                            timestamp: new Date()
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
        // Get all pricing group discounts with populated data
        const pricingGroupDiscounts = await PricingGroupsDiscount.find()
            .populate('pricingGroup')
            .populate('customers.user', 'customerId name email');

        // Get all unique customers who have discounts
        const allCustomers = new Map();

        // Find the maximum number of pricing groups any customer has
        let maxPricingGroups = 0;

        // Collect all customers and their discounts
        for (const pgDiscount of pricingGroupDiscounts) {
            for (const customerData of pgDiscount.customers) {
                if (customerData.user && customerData.user.customerId) {
                    const customerId = customerData.user.customerId;

                    if (!allCustomers.has(customerId)) {
                        allCustomers.set(customerId, {
                            customerId: customerId,
                            user: customerData.user,
                            discounts: []
                        });
                    }

                    // Store the percentage with pricing group name
                    const percentage = customerData.percentage || '+0';
                    allCustomers.get(customerId).discounts.push({
                        pricingGroupName: pgDiscount.pricingGroup.name,
                        percentage: percentage
                    });

                    // Update maxPricingGroups if this customer has more
                    if (allCustomers.get(customerId).discounts.length > maxPricingGroups) {
                        maxPricingGroups = allCustomers.get(customerId).discounts.length;
                    }
                }
            }
        }

        // Prepare CSV data
        const csvData = [];

        // Create header row with dynamic number of columns
        const headers = ['Customer Id'];
        for (let i = 1; i <= maxPricingGroups; i++) {
            headers.push(`Customer - Group Pricing ${i} : Pricing Group`);
            headers.push(`Customer - Group Pricing ${i} : Price Level`);
        }
        csvData.push(headers);

        // Create data rows for each customer
        for (const customer of allCustomers.values()) {
            const row = [customer.customerId];

            // Add all pricing groups and their percentages sequentially
            const discounts = customer.discounts;
            for (let i = 0; i < maxPricingGroups; i++) {
                if (i < discounts.length) {
                    // Convert percentage to whole number with percentage sign
                    let percentageDisplay;
                    const percentage = discounts[i].percentage;

                    if (percentage.startsWith('+') || percentage.startsWith('-')) {
                        const percentageValue = parseFloat(percentage);
                        percentageDisplay = `${percentageValue}%`;
                    } else {
                        const percentageValue = parseFloat(percentage);
                        percentageDisplay = `${percentageValue}%`;
                    }

                    row.push(discounts[i].pricingGroupName);
                    row.push(percentageDisplay);
                } else {
                    // Empty values for remaining columns
                    row.push('');
                    row.push('');
                }
            }

            csvData.push(row);
        }

        // Convert to CSV string
        let csvContent = '';

        for (const row of csvData) {
            // Escape fields that contain commas, quotes, or newlines
            const escapedRow = row.map(field => {
                if (field === null || field === undefined || field === '') return '';

                const stringField = String(field);
                if (stringField.includes(',') || stringField.includes('"') || stringField.includes('\n')) {
                    return `"${stringField.replace(/"/g, '""')}"`;
                }
                return stringField;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=customer_pricing_discounts_${Date.now()}.csv`);
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Pragma', 'no-cache');

        // Send CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting pricing group discounts:', error);
        throw new ApiError(500, `Failed to export pricing group discounts: ${error.message}`);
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

        const pricingGroupId = pricingGroupDiscount.pricingGroup.toString();

        // Remove the customer from User collection markupDiscount array first
        const userUpdateResult = await User.findByIdAndUpdate(
            customerId,
            {
                $pull: {
                    markupDiscount: {
                        pricingGroup: pricingGroupId
                    }
                }
            },
            { new: true }
        );

        if (!userUpdateResult) {
            return res.status(404).json({
                statusCode: 404,
                message: "Customer user not found"
            });
        }

        console.log(`Removed pricing group ${pricingGroupId} from user ${customerId}`);

        // Remove the customer from the pricing group discount
        const updatedPricingGroupDiscount = await PricingGroupsDiscount.findByIdAndUpdate(
            pricingGroupDiscountId,
            {
                $pull: {
                    customers: { user: new mongoose.Types.ObjectId(customerId) }
                }
            },
            { new: true }
        ).populate('customers.user', 'customerId customerName customerEmail');

        // If no customers left, delete the entire document
        let deletedDocument = null;
        if (updatedPricingGroupDiscount.customers.length === 0) {
            deletedDocument = await PricingGroupsDiscount.findByIdAndDelete(pricingGroupDiscountId);
        }

        const responseData = {
            removedCustomerId: customerId,
            pricingGroupId: pricingGroupId,
            userUpdated: true,
            pricingGroupDiscount: deletedDocument ? null : updatedPricingGroupDiscount
        };

        if (deletedDocument) {
            return res.status(200).json({
                statusCode: 200,
                message: "Customer removed successfully and pricing group discount deleted as it has no more customers",
                data: responseData
            });
        }

        return res.status(200).json({
            statusCode: 200,
            message: "Customer removed successfully from pricing group discount",
            data: responseData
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