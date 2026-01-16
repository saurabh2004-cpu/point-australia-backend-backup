import mongoose from "mongoose";

const minimunOrderValueSchema = new mongoose.Schema({
    minimumOrderValue: {
        type: Number,
        required: true,
        min: 0,
    },
    freeShippingAmount: {
        type: Number,
        required: true,
        min: 0
    }
}, {
    timestamps: true
})

const MinimumOrderValue = mongoose.model('MinimumOrderValue', minimunOrderValueSchema)
export default MinimumOrderValue