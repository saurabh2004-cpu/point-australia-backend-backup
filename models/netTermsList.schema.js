import mongoose from 'mongoose';

const netTermsListSchema = new mongoose.Schema(
    {
        netTermName: {
            type: String,
            required: true,
            unique: true,
            trim: true,

        },
        daysCount: {
            type: Number,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

const NetTermsList = mongoose.model("NetTermsList", netTermsListSchema);

export default NetTermsList;