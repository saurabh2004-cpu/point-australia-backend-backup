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
                required: true,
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
                min: 1,
            },
            discountType: {
                type: String,
                // required: true,
            },
            discountPercentages: {
                type: Number,
                // required: true,
            },
        },
    ],
});

const Cart = mongoose.model("Cart", cartSchema);
export default Cart