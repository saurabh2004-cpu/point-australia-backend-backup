import mongoose from "mongoose";

const wishlistSchema = new mongoose.Schema({
    usecustomer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
    },
    wishlistItems: [
        {
            product: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Product",
                required: true,
            },
        },
    ],
});

const Wishlist =  mongoose.model("Wishlist", wishlistSchema);
export default Wishlist