import mongoose from "mongoose";


const brandPagesSchema = new mongoose.Schema({
    brand: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Brand",
        required: true,
        trim: true,
        unique: true,
    },
    heroImage: {
        type: String,
        required: true,
        trim: true,
    },
    Question: {
        type: String,
        required: true,
        trim: true,
    },
    answers: [
        {
            type: String,
            required: true,
            trim: true,
        }
    ],
    carouselImages: [
        {
            type: String,
            required: true,
            trim: true,
        }
    ],

}, { timestamps: true });

const BrandPages = mongoose.model("BrandPages", brandPagesSchema);

export default BrandPages;