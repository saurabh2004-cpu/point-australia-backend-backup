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
    salesChannel: {
        type: String,
        required: true
    },
    creditCard: {
        firstName: {
            type: String,
            required: true
        },
        lastName: {
            type: String,
            required: true
        },
        fullName: {
            type: String,
            required: true
        },
        cardNumber: {
            type: String,
            required: true
        },
        expiryMonth: {
            type: String,
            required: true
        },
        expiryYear: {
            type: String,
            required: true
        },
        cvv: {
            type: String,
            required: true
        }
    },
    trackingNumber: {
        type: String,
        default: null
    },
    deliveryVendor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'DeliveryVendor'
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
}, { timestamps: true });


// Index for better query performance
SalesOrderSchema.index({ documentNumber: 1 });
SalesOrderSchema.index({ date: 1 });
SalesOrderSchema.index({ customerName: 1 });
SalesOrderSchema.index({ itemSku: 1 });

const SalesOrder = mongoose.model('SalesOrder', SalesOrderSchema);

export default SalesOrder;