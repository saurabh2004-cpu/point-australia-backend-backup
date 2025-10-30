import mongoose from "mongoose";
import jwt from "jsonwebtoken";

const salesrepSchema = new mongoose.Schema({
    email: {
        type: String,
        required: true,
        unique: true
    },
    name: {
        type: String,
        required: true
    },
    password: {
        type: String,
        required: true
    },
    role: {
        type: String,
        required: true,
        default: "Sales-Rep",
        enum: ["Sales-Rep", "Master-Sales-Rep"]
    },
    customers: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    }],
}, { timestamps: true });


salesrepSchema.methods.generateSalesRepAccessToken = function () {
    return jwt.sign(
        {
            _id: this._id,
        },
        process.env.ACCESS_TOKEN_SECRET,
        {
            expiresIn: process.env.ACCESS_TOKEN_EXPIRY
        }
    )
}

const SalesRep = mongoose.model("SalesRep", salesrepSchema);
export default SalesRep