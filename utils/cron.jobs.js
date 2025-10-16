import NetTerms from "../models/netTerms.schema.js";
import cron from "node-cron";
import { sendMail } from "./helper.js";

cron.schedule('0 7 * * *', async () => {
    const now = new Date();

    try {
        // Find overdue net terms (due date has passed)
        const overdueNetTerms = await NetTerms.aggregate([
            {
                $match: {
                    dueDate: {
                        $lt: now // Due date is less than current time (overdue)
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

        console.log(`Found ${overdueNetTerms.length} overdue net terms`);

        if (overdueNetTerms.length > 0) {
            for (const netTerm of overdueNetTerms) {
                try {
                    console.log(`Processing overdue payment for: ${netTerm.customer.customerEmail}`);

                    // Check if customer has email
                    if (netTerm.customer.customerEmail) {
                        await sendMail(
                            `Payment Overdue - Invoice ${netTerm.salesOrder.documentNumber}`,
                            netTerm.customer.customerEmail
                        );

                        console.log(`Email sent successfully to ${netTerm.customer.customerEmail}`);
                    } else {
                        console.log(`No email found for customer: ${netTerm.customer.customerName}`);
                    }
                } catch (emailError) {
                    console.error(`Failed to send email to ${netTerm.customer.customerEmail}:`, emailError);
                }
            }
        } else {
            console.log('No overdue net terms found');
        }

    } catch (error) {
        console.error("Failed to run cron job:", error.message);
        throw error;
    }
});