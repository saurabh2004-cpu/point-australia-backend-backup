import { de } from "date-fns/locale";
import mongoose from "mongoose";


const bestSellerSchema = new mongoose.Schema({
    product: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Product",
        default: null
    },
    productGroup: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ProductGroup",
        default: null
    },
    sellingQuantity: {
        type: Number,
        required: true,
    },
    commerceCategoriesOne: [{
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: "CommerceCategoriesOne"
    }],
    commerceCategoriesTwo: [{
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: "CommerceCategoriesTwo",
    }],
    commerceCategoriesThree: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "CommerceCategoriesThree",
    }],
    commerceCategoriesFour: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "CommerceCategoriesFour",
    }],

}, { timestamps: true });

const BestSeller = mongoose.model("BestSeller", bestSellerSchema);

export default BestSeller;