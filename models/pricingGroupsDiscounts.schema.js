import mongoose from "mongoose";

const PricingGroupsDiscountSchema = new mongoose.Schema(
    {
        customers: [
            {
                user: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "User",
                    required: true,
                },
                percentage: {
                    type: String,
                    required: true,
                },
            },
        ],
        pricingGroup: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "PricingGroups",
        },
    },
    { timestamps: true }
);

const PricingGroupsDiscount = mongoose.model(
    "PricingGroupsDiscount",
    PricingGroupsDiscountSchema
);

export default PricingGroupsDiscount;
