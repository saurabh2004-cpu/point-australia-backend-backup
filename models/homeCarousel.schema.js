import mongoose from "mongoose";

const homeCarouselSchema = new mongoose.Schema({
    desktopImages: [
        {
            type: String,
            required: true
        }
    ],
    mobileImages: [
        {
            type: String,
            required: true
        }
    ]
}, { timestamps: true });

const HomeCarousel = mongoose.model("HomeCarousel", homeCarouselSchema);
export default HomeCarousel