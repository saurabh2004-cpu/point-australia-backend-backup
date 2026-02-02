import mongoose from "mongoose";

const SalesOrderSchema = new mongoose.Schema({
    date: {
        type: String,
        required: true
    },

    documentNumber: {
        type: String,
        required: true,
        // index: true,
        // unique: true
    },
    customerName: {
        type: String,
        required: true,
        trim: true
    },
    customerNumber: {
        type: String,
        required: true
    },
    salesChannel: {
        type: String,
        required: true
    },
    creditCard: {
        firstName: {
            type: String,
        },
        lastName: {
            type: String,
        },
        fullName: {
            type: String,
        },
        cardNumber: {
            type: String,
        },
        expiryMonth: {
            type: String,
        },
        expiryYear: {
            type: String,
        },

        transactionId: {
            type: String
        },
        authorisationCode: {
            type: String
        },
        transactionStatus: {
            type: String
        }

    },
    trackingNumber: {
        type: String,
        default: null
    },
    deliveryVendor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DeliveryVendor',
        default: null
    },
    shippingAddress: {
        type: Object,
        required: true
    },
    billingAddress: {
        type: Object,
        required: true
    },
    customerPO: {
        type: String,
        default: null
    },
    itemSku: {
        type: String,
        required: true
    },
    packQuantity: {
        type: String,
        required: true,
        min: 0
    },
    packType: {
        type: String,
        required: true
    },
    unitsQuantity: {
        type: String,
        required: true,
        min: 0
    },
    amount: {
        type: Number,
        default: 0
    },
    totalDiscount: {
        type: Number,
        default: 0
    },
    subTotal: {
        type: Number,
        default: 0
    },
    shippingRate: {
        type: Number,
        default: 0
    },
    totalAmount: {
        type: Number,
        default: 0
    },
    taxAmount: {
        type: Number,
        default: 0
    },
    finalAmount: {
        type: Number,
        default: 0
    },
    comments: {
        type: String,
    },
    discountType: {
        type: String,
        default: null
    },
    discountPercentages: {
        type: String,
        default: '0'
    },
    salesRep: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SalesRep',
        default: null
    },
    status: {
        type: String,
        default: 'Unprocessed',
        enum: ['Processed', 'Unprocessed']
    }
}, { timestamps: true });


// Index for better query performance
SalesOrderSchema.index({ documentNumber: 1 });
SalesOrderSchema.index({ date: 1 });
SalesOrderSchema.index({ customerName: 1 });
SalesOrderSchema.index({ itemSku: 1 });

const SalesOrder = mongoose.model('SalesOrder', SalesOrderSchema);

export default SalesOrder;