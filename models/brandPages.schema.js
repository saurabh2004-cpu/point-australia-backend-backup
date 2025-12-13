import mongoose from "mongoose";


const brandPagesSchema = new mongoose.Schema({
    brand: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Brand",
        required: true,
        trim: true,
        unique: true,
    },
    brandImages: {
        type: String,
        required: true,
        trim: true,
    },
    brandTitle: {
        type: String,
        required: true,
        trim: true,
    },
    brandTitleColor: {
        type: String,
        trim: true,
    },
    brandDescription: {
        type: String,
        trim: true,
    },
    brandDescriptionColor: {
        type: String,
        trim: true,
    },
    heroCarouselImages:
    {
        desktopImages: [{
            type: String,
            required: true,
            trim: true,
        }],
        mobileImages: [{
            type: String,
            required: true,
            trim: true,
        }]
    },
    categoryHeadingText: {
        type: String,
        required: true,
        trim: true,
    },
    categoryHeadingTextColor: {
        type: String,
        trim: true,
    },
    categoryDescription: {
        type: String,
        trim: true,
    },
    categoryDescriptionColor: {
        type: String,
        trim: true,
    },
    categories: [
        {
            categoryImage: {
                type: String,
                required: true,
                trim: true,
            },
            categoryTitle: {
                type: String,
                required: true,
                trim: true,
            },
            categoryUrl: {
                type: String,
                trim: true,
            },
        }
    ],
    categoryTitleBgColor: {
        type: String,
        trim: true,
        default: '#004b97ff',
    },
    categoryTitleColor: {
        type: String,
        trim: true,
        default: '#000000ff',
    },
    brandHeadingText: {
        type: String,
        required: true,
        trim: true,
    },

    brandHeadingTextColor: {
        type: String,
        trim: true,
    },
    brandHeadingDescription: {
        type: String,
        trim: true,
    },
    brandHeadingDescriptionColor: {
        type: String,
        trim: true,
    },

    brands: [
        {
            brandImage: {
                type: String,
                required: true,
                trim: true,
            },
            brandUrl: {
                type: String,
                trim: true,
            },
        }
    ],
    QnaSectionBgColor: {
        type: String,
        trim: true,
    },
    QnaHeadingText: {
        type: String,
        required: true,
        trim: true,
    },
    QnaHeadingTextColor: {
        type: String,
        trim: true,
    },
    questions: [
        {
            type: String,
            required: true,
            trim: true,
        }
    ],
    answers: [
        {
            type: String,
            required: true,
            trim: true,
        }
    ],

    trustedByHeadingText: {
        type: String,
        required: true,
        trim: true,
    },

    trustedByHeadingTextColor: {
        type: String,
        trim: true,
    },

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