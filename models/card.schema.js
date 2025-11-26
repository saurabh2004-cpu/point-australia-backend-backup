// models/CardToken.js
import mongoose from "mongoose";

const CreditCardsSchema = new mongoose.Schema({
    customer: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    cards: [
        {
            firstName: {
                type: String,
                required: true
            },
            lastName: {
                type: String,
            },
            fullName: {
                type: String,
                required: true
            },
            cardNumber: {
                type: String,
                required: true
            },
            expiryMonth: {
                type: String,
                required: true
            },
            expiryYear: {
                type: String,
                required: true
            },

            cardType: {
                type: String,
                required: true
            },
            defaultCard: {
                type: Boolean,
                default: false
            }
        }
    ]

}, { timestamps: true });

const CreditCards = mongoose.model("CreditCards", CreditCardsSchema);
export default CreditCards
