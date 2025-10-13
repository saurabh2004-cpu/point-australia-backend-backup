// models/CardToken.js
import mongoose from "mongoose";

const CardTokenSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    tokenCustomerId: {
        type: String,
        required: true
    },
    cardBrand: {
        type: String
    },
    lastFourDigits: {
        type: String
    },
    expiryMonth: {
        type: String
    },
    expiryYear: {
        type: String
    },
    cardHolderName: {
        type: String
    },
    verified: {
        type: Boolean,
        default: false
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

export default mongoose.models.CardToken || mongoose.model("CardToken", CardTokenSchema);
