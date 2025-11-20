import {
    uploadCarouselImages,
    updateCarouselImages,
    getCarousel,
    deleteSingleCarouselImage,
    deleteEntireCarousel,
    updateCarouselMetadata
} from "../controllers/homneCarousel.controller.js";
import { Imageupload } from "../middlewares/multer.middleware.js";
import { Router } from "express";

const router = Router();

router.route("/upload-carousel-images").post(
    Imageupload.fields([
        { name: "desktopImages", maxCount: 10 },
        { name: "mobileImages", maxCount: 10 }
    ]),
    uploadCarouselImages
);

router.route("/update-carousel-images").put(
    Imageupload.fields([
        { name: "desktopImages", maxCount: 10 },
        { name: "mobileImages", maxCount: 10 }
    ]),
    updateCarouselImages
);

router.route("/get-carousel").get(getCarousel);

router.route("/delete-single-image/:imageType/:imageName").delete(deleteSingleCarouselImage);

router.route("/delete-entire-carousel").delete(deleteEntireCarousel);

router.route("/update-carousel-metadata").put(updateCarouselMetadata);

export default router;