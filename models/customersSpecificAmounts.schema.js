import mongoose from "mongoose";


const customersSpecificAmounts = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        required: true
    },
    customers: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true
        }
    ],
    basePrice: {
        type: Number,
        required: true
    },
    actualPrice: {
        type: Number,
        required: true
    },
    discountedPrice: {
        type: Number,
        required: true
    }
},{timestamps: true});

const CustomersSpecificAmounts = mongoose.model("customersSpecificAmounts", customersSpecificAmounts);

export default CustomersSpecificAmounts