import mongoose from "mongoose";

const CategorySchema = new mongoose.Schema(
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
    brand: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    sequence: {
      type: Number,
      default: 0
    }
  },
  { timestamps: true }
);

// Auto sort by sequence when fetching
// CategorySchema.pre('find', function (next) {
//   this.sort({ sequence: -1 });
//   next();
// });


export default mongoose.model("Category", CategorySchema);
