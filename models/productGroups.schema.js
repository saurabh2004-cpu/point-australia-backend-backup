import mongoose from "mongoose";

const productGroupSchema = new mongoose.Schema({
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
    },
    products: [
        {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Product",
        }
    ],
    price: {
        type: Number,
        required: true
    },
    thumbnail: {
        type: String,
        required: true
    },
    commerceCategoriesOne: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Brand',
    },
    commerceCategoriesTwo: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Category',
    },
    commerceCategoriesThree: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SubCategory',
    },
    commerceCategoriesFour: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'SubCategoryTwo',
    }

}, { timestamps: true });

const ProductGroup = mongoose.model("ProductGroup", productGroupSchema);

export default ProductGroup;