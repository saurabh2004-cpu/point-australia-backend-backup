import mongoose from "mongoose";

const cartSchema = new mongoose.Schema({
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    cartItems: [
        {
            product: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Product",
                default: null
            },
            productGroup: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "ProductGroup",
                default: null
            },
            packQuentity: {
                type: Number,
                required: true,
                min: 1,
            },
            packType: {
                type: String,
                required: true,
            },
            unitsQuantity: {
                type: Number,
                required: true,
                min: 1,
            },
            totalQuantity: {
                type: Number,
                required: true,
                min: 1,
            },
            amount: {
                type: Number,
                required: true,
            },
            discountType: {
                type: String,
                // required: true,
            },
            discountPercentages: {
                type: String,
                // required: true,
            },
            addedAt: {
                type: Date,
                default: Date.now
            }
        },
    ],
}, { timestamps: true });

const Cart = mongoose.model("Cart", cartSchema);
export default Cart