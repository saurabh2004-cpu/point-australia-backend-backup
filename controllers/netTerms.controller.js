import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import User from "../models/user.schema.js";
import SalesOrder from "../models/salesOrder.schema.js";
import NetTerms from "../models/netTerms.schema.js";



// const parseNetTerms = (netTermsString) => {
//     if (!netTermsString) return 0;

//     // Convert to string and extract numbers
//     const netTermsStr = netTermsString.toString().toLowerCase();

//     // Handle formats like "30", "net 30", "30 days", etc.
//     const match = netTermsStr.match(/\d+/);
//     return match ? parseInt(match[0], 10) : 0;
// };

// // Helper function to calculate due date
// const calculateDueDate = (orderDate, netTermsDays) => {
//     const dueDate = new Date(orderDate);
//     dueDate.setDate(dueDate.getDate() + netTermsDays);
//     return dueDate;
// };


// export const getNetTermsByMonth = async (req, res) => {
//     const now = new Date();
//     const year = now.getFullYear();
//     const month = now.getMonth() + 1;


//     try {
//         const startOfMonth = new Date(year, month - 1, 1);
//         const endOfMonth = new Date(year, month, 0);

//         console.log(`Checking payments due between ${startOfMonth} and ${endOfMonth}`);

//         // Get all sales orders
//         const salesOrders = await SalesOrder.find({});
//         console.log(`Found ${salesOrders.length} sales orders`);

//         // Get all users with their net terms
//         const users = await User.find({});
//         console.log(`Found ${users.length} users`);

//         // Create a map of customer names to their net terms
//         const userNetTermsMap = {};

//         users.forEach(user => {
//             // Use customerName from the user schema
//             const customerKey = user.customerId;
//             userNetTermsMap[customerKey] = {
//                 netTerms: parseNetTerms(user.netTerms),
//                 customerData: user
//             };
//             console.log(`Mapped customer: ${customerKey} with net terms: ${user.netTerms}`);
//         });


//         const monthlyDuePayments = [];

//         for (const order of salesOrders) {
//             console.log(`Processing order for customer: ${order.documentNumber}`);

//             const userNetTermsData = userNetTermsMap[order.documentNumber];

//             console.log("user net terms dataaaaaaaaaaaaaaaaaaaaaaaaaa", userNetTermsData);

//             if (!userNetTermsData) {
//                 console.log(`No net terms data found for customer: ${order.documentNumber}`);
//                 continue;
//             }

//             const netTermsDays = userNetTermsData.netTerms;
//             console.log(`Net terms for ${order.documentNumber}: ${netTermsDays} days`);

//             // Parse the order date string properly
//             let orderDate;
//             try {
//                 // Handle the date string format you mentioned
//                 if (typeof order.date === 'string') {
//                     orderDate = new Date(order.date);
//                     console.log(`order date for ${order.documentNumber}: is  ${orderDate} `)
//                     console.log(`order date for order ${order.documentNumber}: is  ${order.date} `)
//                 } else {
//                     orderDate = new Date(order.date);
//                 }

//                 // Validate the date
//                 if (isNaN(orderDate.getTime())) {
//                     console.log(`Invalid date for order ${order.documentNumber}: ${order.date}`);
//                     continue;
//                 }
//             } catch (dateError) {
//                 console.log(`Error parsing date for order ${order.documentNumber}: ${order.date}`, dateError);
//                 continue;
//             }

//             console.log(`Order date for ${order.documentNumber}: ${orderDate}`);

//             const dueDate = calculateDueDate(orderDate, netTermsDays);
//             console.log(`Due date for ${order.documentNumber}: ${dueDate}`);

//             // Check if payment is due within the target month
//             if (dueDate >= startOfMonth && dueDate <= endOfMonth) {
//                 console.log(`Payment due this month for order: ${order.documentNumber}`);

//                 monthlyDuePayments.push({
//                     ...order,
//                     dueDate,
//                     customerData: userNetTermsData.customerData,
//                     status: 'due_this_month'
//                 });
//             }
//         }

//         // Sort by due date
//         monthlyDuePayments.sort((a, b) => a.dueDate - b.dueDate);

//         console.log(`Found ${monthlyDuePayments.length} payments due this month`);

//         return res.json(new ApiResponse(200, {
//             year,
//             month,
//             startDate: startOfMonth,
//             endDate: endOfMonth,
//             totalDueThisMonth: monthlyDuePayments.reduce((sum, payment) => sum + payment.amount, 0),
//             paymentsCount: monthlyDuePayments.length,
//             payments: monthlyDuePayments
//         }, 'Net terms by month'));

//     } catch (error) {
//         console.error('Error getting net terms by month:', error);
//         return res.status(500).json(new ApiResponse(500, null, 'Internal server error'));
//     }
// };

export const getNetTermsByMonth = async (req, res) => {
    // await NetTerms.deleteMany({});

    try {
        const { month, year } = req.params;

        console.log("hwbdwbd", year, month)

        if (!month || !year) {
            return res.status(400).json(
                new ApiResponse(400, null, "Month and year are required")
            );
        }

        // Create date range for the specified month
        const startDate = new Date(year, month - 1, 1);
        const endDate = new Date(year, month, 0);

        const netTerms = await NetTerms.aggregate([
            {
                $match: {
                    dueDate: {
                        $gte: startDate,
                        $lte: endDate
                    }
                }
            },
            // Lookup full sales order details
            {
                $lookup: {
                    from: "salesorders",
                    localField: "salesOrderId",
                    foreignField: "_id",
                    as: "salesOrder"
                }
            },
            { $unwind: "$salesOrder" },
            // Lookup full customer details
            {
                $lookup: {
                    from: "users",
                    localField: "customerId",
                    foreignField: "_id",
                    as: "customer"
                }
            },
            { $unwind: "$customer" },
            // Group by document number to avoid duplicates
            {
                $group: {
                    _id: "$salesOrder.documentNumber",
                    dueDate: { $first: "$dueDate" },
                    netTerms: { $first: "$netTerms" },
                    // Full customer details
                    customer: {
                        $first: {
                            _id: "$customer._id",
                            customerName: "$customer.customerName",
                            customerId: "$customer.customerId",
                            contactName: "$customer.contactName",
                            customerEmail: "$customer.customerEmail",
                            CustomerPhoneNo: "$customer.CustomerPhoneNo",
                            category: "$customer.category",
                            shippingAddresses: "$customer.shippingAddresses",
                            billingAddresses: "$customer.billingAddresses"
                        }
                    },
                    // Full sales order details
                    salesOrder: {
                        $first: {
                            _id: "$salesOrder._id",
                            documentNumber: "$salesOrder.documentNumber",
                            date: "$salesOrder.date",
                            customerName: "$salesOrder.customerName",
                            salesChannel: "$salesOrder.salesChannel",
                            trackingNumber: "$salesOrder.trackingNumber",
                            shippingAddress: "$salesOrder.shippingAddress",
                            billingAddress: "$salesOrder.billingAddress",
                            customerPO: "$salesOrder.customerPO",
                            itemSku: "$salesOrder.itemSku",
                            packQuantity: "$salesOrder.packQuantity",
                            unitsQuantity: "$salesOrder.unitsQuantity",
                            amount: "$salesOrder.amount",
                            finalAmount: "$salesOrder.finalAmount"
                        }
                    }
                }
            },
            // Sort by due date
            { $sort: { dueDate: 1 } }
        ]);

        const response = {
            year: parseInt(year),
            month: parseInt(month),
            startDate,
            endDate,
            totalDueThisMonth: netTerms.reduce((sum, item) =>
                sum + (item.salesOrder.finalAmount || item.salesOrder.amount), 0),
            paymentsCount: netTerms.length,
            payments: netTerms.map(item => ({
                documentNumber: item._id,
                dueDate: item.dueDate,
                netTerms: item.netTerms,
                status: new Date() > item.dueDate ? 'overdue' : 'due',
                customer: item.customer,
                salesOrder: item.salesOrder
            }))
        };

        console.log("response", response)

        return res.json(
            new ApiResponse(200, response, `Net terms for ${month}/${year} retrieved successfully`)
        );

    } catch (error) {
        console.error('Error getting net terms by month:', error);
        return res.status(500).json(
            new ApiResponse(500, null, error.message || 'Internal server error')
        );
    }
};

export const getAllNetTerms = async (req, res) => {
    try {
        const netTerms = await NetTerms.aggregate([
            // Lookup full sales order details
            {
                $lookup: {
                    from: "salesorders",
                    localField: "salesOrderId",
                    foreignField: "_id",
                    as: "salesOrder"
                }
            },
            { $unwind: "$salesOrder" },
            // Lookup full customer details
            {
                $lookup: {
                    from: "users",
                    localField: "customerId",
                    foreignField: "_id",
                    as: "customer"
                }
            },
            { $unwind: "$customer" },
            // Group by document number to avoid duplicates
            {
                $group: {
                    _id: "$salesOrder.documentNumber",
                    dueDate: { $first: "$dueDate" },
                    netTerms: { $first: "$netTerms" },
                    // Full customer details
                    customer: {
                        $first: {
                            _id: "$customer._id",
                            customerName: "$customer.customerName",
                            customerId: "$customer.customerId",
                            contactName: "$customer.contactName",
                            customerEmail: "$customer.customerEmail",
                            CustomerPhoneNo: "$customer.CustomerPhoneNo",
                            category: "$customer.category",
                            shippingAddresses: "$customer.shippingAddresses",
                            billingAddresses: "$customer.billingAddresses"
                        }
                    },
                    // Full sales order details
                    salesOrder: {
                        $first: {
                            _id: "$salesOrder._id",
                            documentNumber: "$salesOrder.documentNumber",
                            date: "$salesOrder.date",
                            customerName: "$salesOrder.customerName",
                            salesChannel: "$salesOrder.salesChannel",
                            trackingNumber: "$salesOrder.trackingNumber",
                            shippingAddress: "$salesOrder.shippingAddress",
                            billingAddress: "$salesOrder.billingAddress",
                            customerPO: "$salesOrder.customerPO",
                            itemSku: "$salesOrder.itemSku",
                            packQuantity: "$salesOrder.packQuantity",
                            unitsQuantity: "$salesOrder.unitsQuantity",
                            amount: "$salesOrder.amount",
                            finalAmount: "$salesOrder.finalAmount"
                        }
                    }
                }
            },
            // Sort by due date
            { $sort: { createdAt: -1 } }
        ]);

        const totalAmount = netTerms.reduce((sum, item) =>
            sum + (item.salesOrder.finalAmount || item.salesOrder.amount), 0
        );

        const response = {
            totalAmount,
            paymentsCount: netTerms.length,
            payments: netTerms.map(item => ({
                documentNumber: item._id,
                dueDate: item.dueDate,
                netTerms: item.netTerms,
                status: new Date() > item.dueDate ? 'overdue' : 'due',
                customer: item.customer,
                salesOrder: item.salesOrder
            }))
        };

        return res.json(new ApiResponse(200, response, 'All net terms retrieved successfully'));
    } catch (error) {
        console.error('Error getting all net terms:', error);
        return res.status(500).json(new ApiResponse(500, null, 'Internal server error'));
    }
};

export const getNetTermsByYear = async (req, res) => {
    try {
        const { year } = req.params;

        if (!year) {
            return res.status(400).json(
                new ApiResponse(400, null, "Year is required")
            );
        }

        // Create date range for the specified year
        const startDate = new Date(year, 0, 1); // January 1st
        const endDate = new Date(year, 11, 31); // December 31st

        const netTerms = await NetTerms.aggregate([
            {
                $match: {
                    dueDate: {
                        $gte: startDate,
                        $lte: endDate
                    }
                }
            },
            {
                $lookup: {
                    from: "salesorders",
                    localField: "salesOrderId",
                    foreignField: "_id",
                    as: "salesOrder"
                }
            },
            { $unwind: "$salesOrder" },
            {
                $lookup: {
                    from: "users",
                    localField: "customerId",
                    foreignField: "_id",
                    as: "customer"
                }
            },
            { $unwind: "$customer" },
            {
                $group: {
                    _id: "$salesOrder.documentNumber",
                    dueDate: { $first: "$dueDate" },
                    netTerms: { $first: "$netTerms" },
                    customer: {
                        $first: {
                            _id: "$customer._id",
                            customerName: "$customer.customerName",
                            customerId: "$customer.customerId",
                            contactName: "$customer.contactName",
                            customerEmail: "$customer.customerEmail",
                            CustomerPhoneNo: "$customer.CustomerPhoneNo",
                            category: "$customer.category",
                            shippingAddresses: "$customer.shippingAddresses",
                            billingAddresses: "$customer.billingAddresses"
                        }
                    },
                    salesOrder: {
                        $first: {
                            _id: "$salesOrder._id",
                            documentNumber: "$salesOrder.documentNumber",
                            date: "$salesOrder.date",
                            customerName: "$salesOrder.customerName",
                            salesChannel: "$salesOrder.salesChannel",
                            trackingNumber: "$salesOrder.trackingNumber",
                            shippingAddress: "$salesOrder.shippingAddress",
                            billingAddress: "$salesOrder.billingAddress",
                            customerPO: "$salesOrder.customerPO",
                            itemSku: "$salesOrder.itemSku",
                            packQuantity: "$salesOrder.packQuantity",
                            unitsQuantity: "$salesOrder.unitsQuantity",
                            amount: "$salesOrder.amount",
                            finalAmount: "$salesOrder.finalAmount"
                        }
                    }
                }
            },
            { $sort: { dueDate: 1 } }
        ]);

        const response = {
            year: parseInt(year),
            startDate,
            endDate,
            totalAmount: netTerms.reduce((sum, item) =>
                sum + (item.salesOrder.finalAmount || item.salesOrder.amount), 0
            ),
            paymentsCount: netTerms.length,
            payments: netTerms.map(item => ({
                documentNumber: item._id,
                dueDate: item.dueDate,
                netTerms: item.netTerms,
                status: new Date() > item.dueDate ? 'overdue' : 'due',
                customer: item.customer,
                salesOrder: item.salesOrder
            }))
        };

        return res.json(
            new ApiResponse(200, response, `Net terms for year ${year} retrieved successfully`)
        );

    } catch (error) {
        console.error('Error getting net terms by year:', error);
        return res.status(500).json(
            new ApiResponse(500, null, error.message || 'Internal server error')
        );
    }
};

export const getNetTermsByWeek = async (req, res) => {
    try {
        const today = new Date();
        const startOfWeek = new Date(today);
        startOfWeek.setDate(today.getDate() - today.getDay()); // Sunday
        startOfWeek.setHours(0, 0, 0, 0);

        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6); // Saturday
        endOfWeek.setHours(23, 59, 59, 999);

        const netTerms = await NetTerms.aggregate([
            {
                $match: {
                    dueDate: {
                        $gte: startOfWeek,
                        $lte: endOfWeek
                    }
                }
            },
            {
                $lookup: {
                    from: "salesorders",
                    localField: "salesOrderId",
                    foreignField: "_id",
                    as: "salesOrder"
                }
            },
            { $unwind: "$salesOrder" },
            {
                $lookup: {
                    from: "users",
                    localField: "customerId",
                    foreignField: "_id",
                    as: "customer"
                }
            },
            { $unwind: "$customer" },
            {
                $group: {
                    _id: "$salesOrder.documentNumber",
                    dueDate: { $first: "$dueDate" },
                    netTerms: { $first: "$netTerms" },
                    customer: {
                        $first: {
                            _id: "$customer._id",
                            customerName: "$customer.customerName",
                            customerId: "$customer.customerId",
                            contactName: "$customer.contactName",
                            customerEmail: "$customer.customerEmail",
                            CustomerPhoneNo: "$customer.CustomerPhoneNo",
                            category: "$customer.category",
                            shippingAddresses: "$customer.shippingAddresses",
                            billingAddresses: "$customer.billingAddresses"
                        }
                    },
                    salesOrder: {
                        $first: {
                            _id: "$salesOrder._id",
                            documentNumber: "$salesOrder.documentNumber",
                            date: "$salesOrder.date",
                            customerName: "$salesOrder.customerName",
                            salesChannel: "$salesOrder.salesChannel",
                            trackingNumber: "$salesOrder.trackingNumber",
                            shippingAddress: "$salesOrder.shippingAddress",
                            billingAddress: "$salesOrder.billingAddress",
                            customerPO: "$salesOrder.customerPO",
                            itemSku: "$salesOrder.itemSku",
                            packQuantity: "$salesOrder.packQuantity",
                            unitsQuantity: "$salesOrder.unitsQuantity",
                            amount: "$salesOrder.amount",
                            finalAmount: "$salesOrder.finalAmount"
                        }
                    }
                }
            },
            { $sort: { dueDate: 1 } }
        ]);

        const response = {
            weekStart: startOfWeek,
            weekEnd: endOfWeek,
            totalAmount: netTerms.reduce((sum, item) =>
                sum + (item.salesOrder.finalAmount || item.salesOrder.amount), 0
            ),
            paymentsCount: netTerms.length,
            payments: netTerms.map(item => ({
                documentNumber: item._id,
                dueDate: item.dueDate,
                netTerms: item.netTerms,
                status: new Date() > item.dueDate ? 'overdue' : 'due',
                customer: item.customer,
                salesOrder: item.salesOrder
            }))
        };

        return res.json(
            new ApiResponse(200, response, 'Net terms for current week retrieved successfully')
        );

    } catch (error) {
        console.error('Error getting net terms by week:', error);
        return res.status(500).json(
            new ApiResponse(500, null, error.message || 'Internal server error')
        );
    }
};

export const getOverdueNetTerms = async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const netTerms = await NetTerms.aggregate([
            {
                $match: {
                    dueDate: {
                        $lt: today
                    }
                }
            },
            {
                $lookup: {
                    from: "salesorders",
                    localField: "salesOrderId",
                    foreignField: "_id",
                    as: "salesOrder"
                }
            },
            { $unwind: "$salesOrder" },
            {
                $lookup: {
                    from: "users",
                    localField: "customerId",
                    foreignField: "_id",
                    as: "customer"
                }
            },
            { $unwind: "$customer" },
            {
                $group: {
                    _id: "$salesOrder.documentNumber",
                    dueDate: { $first: "$dueDate" },
                    netTerms: { $first: "$netTerms" },
                    customer: {
                        $first: {
                            _id: "$customer._id",
                            customerName: "$customer.customerName",
                            customerId: "$customer.customerId",
                            contactName: "$customer.contactName",
                            customerEmail: "$customer.customerEmail",
                            CustomerPhoneNo: "$customer.CustomerPhoneNo",
                            category: "$customer.category",
                            shippingAddresses: "$customer.shippingAddresses",
                            billingAddresses: "$customer.billingAddresses"
                        }
                    },
                    salesOrder: {
                        $first: {
                            _id: "$salesOrder._id",
                            documentNumber: "$salesOrder.documentNumber",
                            date: "$salesOrder.date",
                            customerName: "$salesOrder.customerName",
                            salesChannel: "$salesOrder.salesChannel",
                            trackingNumber: "$salesOrder.trackingNumber",
                            shippingAddress: "$salesOrder.shippingAddress",
                            billingAddress: "$salesOrder.billingAddress",
                            customerPO: "$salesOrder.customerPO",
                            itemSku: "$salesOrder.itemSku",
                            packQuantity: "$salesOrder.packQuantity",
                            unitsQuantity: "$salesOrder.unitsQuantity",
                            amount: "$salesOrder.amount",
                            finalAmount: "$salesOrder.finalAmount"
                        }
                    }
                }
            },
            { $sort: { dueDate: 1 } }
        ]);

        const response = {
            totalAmount: netTerms.reduce((sum, item) =>
                sum + (item.salesOrder.finalAmount || item.salesOrder.amount), 0
            ),
            paymentsCount: netTerms.length,
            payments: netTerms.map(item => ({
                documentNumber: item._id,
                dueDate: item.dueDate,
                netTerms: item.netTerms,
                status: 'overdue',
                daysOverdue: Math.floor((today - item.dueDate) / (1000 * 60 * 60 * 24)),
                customer: item.customer,
                salesOrder: item.salesOrder
            }))
        };

        return res.json(
            new ApiResponse(200, response, 'Overdue net terms retrieved successfully')
        );

    } catch (error) {
        console.error('Error getting overdue net terms:', error);
        return res.status(500).json(
            new ApiResponse(500, null, error.message || 'Internal server error')
        );
    }
};



