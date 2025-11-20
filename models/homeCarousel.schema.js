import mongoose from "mongoose";

const homeCarouselSchema = new mongoose.Schema({
    desktopImages: [
        {
            image: {
                type: String,
                required: true
            },
            sequence: {
                type: Number,
                required: true
            },
            url: {
                type: String,
            }
        }
    ],
    mobileImages: [
        {
            image: {
                type: String,
                required: true
            },
            sequence: {
                type: Number,
                required: true
            },
            url: {
                type: String,
            }
        }
    ],

}, { timestamps: true });


homeCarouselSchema.pre("find", function (next) {
    this.sort({ "desktopImages.sequence": 1, "mobileImages.sequence": 1 });
    next();
});

const HomeCarousel = mongoose.model("HomeCarousel", homeCarouselSchema);
export default HomeCarousel