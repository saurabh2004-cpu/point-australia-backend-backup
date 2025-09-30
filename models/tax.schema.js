// models/Tax.js
import mongoose from "mongoose";
import mongooseAggregatePaginate from "mongoose-aggregate-paginate-v2";

const taxSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
            unique: true,
            maxLength: 100
        },
        percentage: {
            type: Number,
            required: true,
            min: 0,
            max: 100,
        },

    },
    {
        timestamps: true,
    }
);


const Tax = mongoose.model("Tax", taxSchema);

export default Tax;