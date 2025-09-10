import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import User from "../models/user.schema.js";
import SalesOrder from "../models/salesOrder.schema.js";


const parseNetTerms = (netTermsString) => {
    if (!netTermsString) return 0;

    // Convert to string and extract numbers
    const netTermsStr = netTermsString.toString().toLowerCase();

    // Handle formats like "30", "net 30", "30 days", etc.
    const match = netTermsStr.match(/\d+/);
    return match ? parseInt(match[0], 10) : 0;
};

// Helper function to calculate due date
const calculateDueDate = (orderDate, netTermsDays) => {
    const dueDate = new Date(orderDate);
    dueDate.setDate(dueDate.getDate() + netTermsDays);
    return dueDate;
};

export const getNetTermsByDay = async (req, res) => {

    const { targetDate } = req.body;
    try {
        // Get all sales orders
        const salesOrders = await SalesOrder.find({});

        // Get all users with their net terms
        const users = await User.find({});
        const userNetTermsMap = {};

        users.forEach(user => {
            userNetTermsMap[user.customerName] = {
                netTerms: parseNetTerms(user.netTerms),
                customerData: user
            };
        });

        const targetDateStr = targetDate.toDateString();
        const duePayments = [];

        for (const order of salesOrders) {
            const userNetTermsData = userNetTermsMap[order.customerName];

            if (userNetTermsData) {
                const netTermsDays = userNetTermsData.netTerms;
                const orderDate = new Date(order.date);
                const dueDate = calculateDueDate(orderDate, netTermsDays);

                // Check if payment is due on target date
                if (dueDate.toDateString() === targetDateStr) {
                    duePayments.push({
                        salesOrderId: order._id,
                        documentNumber: order.documentNumber,
                        customerName: order.customerName,
                        orderDate: orderDate,
                        dueDate: dueDate,
                        amount: order.finalAmount || order.amount,
                        netTerms: netTermsDays,
                        customerData: userNetTermsData.customerData,
                        status: 'due_today'
                    });
                }
            }
        }

        return {
            date: targetDate,
            totalDueToday: duePayments.reduce((sum, payment) => sum + payment.amount, 0),
            paymentsCount: duePayments.length,
            payments: duePayments
        };

    } catch (error) {
        console.error('Error getting net terms by day:', error);
        throw error;
    }
};


export const getNetTermsByMonth = async (req, res) => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;


    try {
        const startOfMonth = new Date(year, month - 1, 1);
        const endOfMonth = new Date(year, month, 0);

        console.log(`Checking payments due between ${startOfMonth} and ${endOfMonth}`);

        // Get all sales orders
        const salesOrders = await SalesOrder.find({});
        console.log(`Found ${salesOrders.length} sales orders`);

        // Get all users with their net terms
        const users = await User.find({});
        console.log(`Found ${users.length} users`);

        // Create a map of customer names to their net terms
        const userNetTermsMap = {};

        users.forEach(user => {
            // Use customerName from the user schema
            const customerKey = user.customerId;
            userNetTermsMap[customerKey] = {
                netTerms: parseNetTerms(user.netTerms),
                customerData: user
            };
            console.log(`Mapped customer: ${customerKey} with net terms: ${user.netTerms}`);
        });


        const monthlyDuePayments = [];

        for (const order of salesOrders) {
            console.log(`Processing order for customer: ${order.documentNumber}`);

            const userNetTermsData = userNetTermsMap[order.documentNumber];

            console.log("user net terms dataaaaaaaaaaaaaaaaaaaaaaaaaa", userNetTermsData);

            if (!userNetTermsData) {
                console.log(`No net terms data found for customer: ${order.documentNumber}`);
                continue;
            }

            const netTermsDays = userNetTermsData.netTerms;
            console.log(`Net terms for ${order.documentNumber}: ${netTermsDays} days`);

            // Parse the order date string properly
            let orderDate;
            try {
                // Handle the date string format you mentioned
                if (typeof order.date === 'string') {
                    orderDate = new Date(order.date);
                    console.log(`order date for ${order.documentNumber}: is  ${orderDate} `)
                    console.log(`order date for order ${order.documentNumber}: is  ${order.date} `)
                } else {
                    orderDate = new Date(order.date);
                }

                // Validate the date
                if (isNaN(orderDate.getTime())) {
                    console.log(`Invalid date for order ${order.documentNumber}: ${order.date}`);
                    continue;
                }
            } catch (dateError) {
                console.log(`Error parsing date for order ${order.documentNumber}: ${order.date}`, dateError);
                continue;
            }

            console.log(`Order date for ${order.documentNumber}: ${orderDate}`);

            const dueDate = calculateDueDate(orderDate, netTermsDays);
            console.log(`Due date for ${order.documentNumber}: ${dueDate}`);

            // Check if payment is due within the target month
            if (dueDate >= startOfMonth && dueDate <= endOfMonth) {
                console.log(`Payment due this month for order: ${order.documentNumber}`);

                monthlyDuePayments.push({
                    salesOrderId: order._id,
                    documentNumber: order.documentNumber,
                    customerName: order.customerName,
                    orderDate: orderDate,
                    dueDate: dueDate,
                    amount: order.finalAmount || order.amount || 0,
                    netTerms: netTermsDays,
                    customerData: userNetTermsData.customerData,
                    status: 'due_this_month'
                });
            }
        }

        // Sort by due date
        monthlyDuePayments.sort((a, b) => a.dueDate - b.dueDate);

        console.log(`Found ${monthlyDuePayments.length} payments due this month`);

        return res.json(new ApiResponse(200, {
            year,
            month,
            startDate: startOfMonth,
            endDate: endOfMonth,
            totalDueThisMonth: monthlyDuePayments.reduce((sum, payment) => sum + payment.amount, 0),
            paymentsCount: monthlyDuePayments.length,
            payments: monthlyDuePayments
        }, 'Net terms by month'));

    } catch (error) {
        console.error('Error getting net terms by month:', error);
        return res.status(500).json(new ApiResponse(500, null, 'Internal server error'));
    }
};


export const getPendingNetTerms = async (req, res) => {
    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0); // Reset time to start of day

        // Get all sales orders
        const salesOrders = await SalesOrder.find({});

        // Get all users with their net terms
        const users = await User.find({});
        const userNetTermsMap = {};

        users.forEach(user => {
            userNetTermsMap[user.customerName] = {
                netTerms: parseNetTerms(user.netTerms),
                customerData: user
            };
        });

        const overduePayments = [];
        const dueTodayPayments = [];
        const upcomingPayments = [];

        for (const order of salesOrders) {
            const userNetTermsData = userNetTermsMap[order.customerName];

            if (userNetTermsData) {
                const netTermsDays = userNetTermsData.netTerms;
                const orderDate = new Date(order.date);
                const dueDate = calculateDueDate(orderDate, netTermsDays);

                // Calculate days overdue/remaining
                const daysDifference = Math.ceil((today - dueDate) / (1000 * 60 * 60 * 24));

                const paymentRecord = {
                    salesOrderId: order._id,
                    documentNumber: order.documentNumber,
                    customerName: order.customerName,
                    orderDate: orderDate,
                    dueDate: dueDate,
                    amount: order.finalAmount || order.amount,
                    netTerms: netTermsDays,
                    customerData: userNetTermsData.customerData,
                    daysDifference: daysDifference
                };

                if (daysDifference > 0) {
                    // Overdue
                    overduePayments.push({
                        ...paymentRecord,
                        status: 'overdue',
                        daysOverdue: daysDifference
                    });
                } else if (daysDifference === 0) {
                    // Due today
                    dueTodayPayments.push({
                        ...paymentRecord,
                        status: 'due_today'
                    });
                } else if (daysDifference >= -7) {
                    // Due within next 7 days
                    upcomingPayments.push({
                        ...paymentRecord,
                        status: 'due_soon',
                        daysUntilDue: Math.abs(daysDifference)
                    });
                }
            }
        }

        // Sort overdue by most overdue first
        overduePayments.sort((a, b) => b.daysOverdue - a.daysOverdue);

        // Sort upcoming by soonest due first
        upcomingPayments.sort((a, b) => a.daysUntilDue - b.daysUntilDue);

        return {
            summary: {
                totalOverdue: overduePayments.reduce((sum, payment) => sum + payment.amount, 0),
                totalDueToday: dueTodayPayments.reduce((sum, payment) => sum + payment.amount, 0),
                totalUpcoming: upcomingPayments.reduce((sum, payment) => sum + payment.amount, 0),
                overdueCount: overduePayments.length,
                dueTodayCount: dueTodayPayments.length,
                upcomingCount: upcomingPayments.length
            },
            overdue: overduePayments,
            dueToday: dueTodayPayments,
            upcoming: upcomingPayments
        };

    } catch (error) {
        console.error('Error getting pending net terms:', error);
        throw error;
    }
};


export const getCustomerNetTermsSummary = async (req, res) => {

    const { customerName } = req.body;
    try {
        // Get customer data
        const customer = await User.findOne({ customerName: customerName });
        if (!customer) {
            throw new Error('Customer not found');
        }

        const netTermsDays = parseNetTerms(customer.netTerms);
        const today = new Date();

        // Get all sales orders for this customer
        const customerOrders = await SalesOrder.find({ customerName: customerName });

        const paymentRecords = [];
        let totalOutstanding = 0;
        let totalOverdue = 0;
        let overdueCount = 0;

        for (const order of customerOrders) {
            const orderDate = new Date(order.date);
            const dueDate = calculateDueDate(orderDate, netTermsDays);
            const daysDifference = Math.ceil((today - dueDate) / (1000 * 60 * 60 * 24));
            const amount = order.finalAmount || order.amount;

            let status = 'upcoming';
            if (daysDifference > 0) {
                status = 'overdue';
                totalOverdue += amount;
                overdueCount++;
            } else if (daysDifference === 0) {
                status = 'due_today';
            }

            totalOutstanding += amount;

            paymentRecords.push({
                salesOrderId: order._id,
                documentNumber: order.documentNumber,
                orderDate: orderDate,
                dueDate: dueDate,
                amount: amount,
                status: status,
                daysDifference: daysDifference
            });
        }

        return {
            customer: {
                name: customerName,
                netTerms: netTermsDays,
                email: customer.customerEmail,
                phone: customer.CustomerPhoneNo
            },
            summary: {
                totalOrders: customerOrders.length,
                totalOutstanding: totalOutstanding,
                totalOverdue: totalOverdue,
                overdueCount: overdueCount,
                averageOrderValue: totalOutstanding / customerOrders.length || 0
            },
            payments: paymentRecords.sort((a, b) => b.dueDate - a.dueDate)
        };

    } catch (error) {
        console.error('Error getting customer net terms summary:', error);
        throw error;
    }
};
