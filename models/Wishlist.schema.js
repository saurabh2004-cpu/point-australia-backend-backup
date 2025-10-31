import mongoose from "mongoose";

const wishlistSchema = new mongoose.Schema({
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    wishlistItems: [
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
                // required: true,
                min: 1,
            },
            unitsQuantity: {
                type: Number,
                // required: true,
                min: 1,
            },
            totalQuantity: {
                type: Number,
                // required: true,
                min: 1,
            },
        },
    ],
});

const Wishlist = mongoose.model("Wishlist", wishlistSchema);
export default Wishlist