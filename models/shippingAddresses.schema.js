import mongoose from "mongoose";


const shippingAddressSchema = new mongoose.Schema({
    customerId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    shippingAddressOne: {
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

const ShippingAddress = mongoose.model("ShippingAddress", shippingAddressSchema);
export default ShippingAddress