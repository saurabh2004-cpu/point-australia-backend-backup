import mongoose from "mongoose";


const billingAddressSchema = new mongoose.Schema({
    customerId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    billingAddressOne: {
        type: String,
        required: true
    },
    shippingCity: {
        type: String,
        required: true
    },
    shippingState: {
        type: String,
        required: true
    },
    shippingZip: {
        type: String,
        required: true
    },
})

const billingAddress = mongoose.model("billingAddress", billingAddressSchema);
export default billingAddress