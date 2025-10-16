import mongoose from "mongoose";

const bulkDiscountSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
    },
    product: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: "Product",
    },
    customers: [{
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: "User",
    }],
    discount: {
        type: Number,
        required: true,
    },

}, { timestamps: true });

const BulkDiscount = mongoose.model("BulkDiscount", bulkDiscountSchema);

export default BulkDiscount;