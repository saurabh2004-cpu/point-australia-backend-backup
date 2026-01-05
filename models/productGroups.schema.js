import mongoose from "mongoose";
import mongooseAggregatePaginate from "mongoose-aggregate-paginate-v2";

const productGroupSchema = new mongoose.Schema({
    sku: {
        type: String,
        required: true,
        trim: true,
        unique: true,
    },
    name: {
        type: String,
        required: true,
        trim: true,
        unique: true,
    },
    slug: {
        type: String,
        required: true,
        trim: true,
        unique: true,
        lowercase: true,
    },
    products: [
        {
            product: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Product",
                required: true
            },
            packType: {
                type: String,
                required: true
            },
            packQuantity: {
                type: Number,
                required: true
            },
            unitsQuantity: {
                type: Number,
                required: true
            }
        }
    ],
    price: {
        type: Number,
        required: true,
        min: 0
    },
    eachPrice: {
        type: Number,
        required: true,
        min: 0
    },
    comparePrice: {
        type: Number,
        default: null,
        min: 0
    },
    thumbnail: {
        type: String,
        required: true,
        trim: true
    },
    images: [{
        type: String,
        trim: true
    }],
    pricingGroup: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "PricingGroups",
    },
    commerceCategoriesOne: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Brand',
        }
    ],
    commerceCategoriesTwo: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Category',
        }
    ],
    commerceCategoriesThree: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'SubCategory',
        }
    ],
    commerceCategoriesFour: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'SubCategoryTwo',
        }
    ],
    storeDescription: {
        type: String,
        trim: true,
        default: ''
    },
    pageTitle: {
        type: String,
        trim: true,
        default: ''
    },
    eachBarcodes: {
        type: String,
        trim: true,
        default: ''
    },
    packBarcodes: {
        type: String,
        trim: true,
        default: ''
    },
    taxable: {
        type: Boolean,
        default: true
    },
    taxPercentages: {
        type: Number,
        default: 0,
        min: 0
    },
    displayInWebsite: {
        type: Boolean,
        default: true
    },
    inactive: {
        type: Boolean,
        default: false
    },
    sequence: {
        type: Number,
        default: null
    }
}, {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
});

// Index for better query performance
productGroupSchema.index({ slug: 1 });
productGroupSchema.index({ name: 1 });
productGroupSchema.index({ commerceCategoriesOne: 1 });
productGroupSchema.index({ commerceCategoriesTwo: 1 });
productGroupSchema.index({ commerceCategoriesThree: 1 });
productGroupSchema.index({ commerceCategoriesFour: 1 });
productGroupSchema.index({ displayInWebsite: 1 });
productGroupSchema.index({ inactive: 1 });

// Plugin for pagination
productGroupSchema.plugin(mongooseAggregatePaginate);

const ProductGroup = mongoose.model("ProductGroup", productGroupSchema);

export default ProductGroup;