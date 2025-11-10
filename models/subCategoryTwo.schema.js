import mongoose from "mongoose";

const SubCategoryTwpSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },

    description: {
      type: String,
      trim: true,
    },

    descriptionColour: {
      type: String,
      trim: true,
    },

    subCategory: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SubCategory",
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

const SubCategoryTwo = mongoose.model("SubCategoryTwo", SubCategoryTwpSchema);

export default SubCategoryTwo;
