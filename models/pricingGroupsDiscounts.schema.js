import mongoose from "mongoose";

const PricingGroupsDiscopuntsSchema = new mongoose.Schema(
    {
       
        customerId: {
            type: String,
            ref: "User",
            required: true
        },
        pricingGroup: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PricingGroups",
            // required: true
        },
        percentage: {
            type: Number,
            required: true,
            min: 0,
            max: 100
        }
    },
    { timestamps: true }
);


const PricingGroupsDiscount = mongoose.model("PricingGroupsDiscount", PricingGroupsDiscopuntsSchema);

export default PricingGroupsDiscount;