import mongoose from "mongoose";

const BrandSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    brandImg: {
      type: String,
      // required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    }

  },
  { timestamps: true }
);

const Brand = mongoose.model("Brand", BrandSchema);

export default Brand;
