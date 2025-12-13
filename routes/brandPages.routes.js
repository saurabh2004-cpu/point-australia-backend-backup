import { Router } from "express";
import {
    createBrandPage,
    getAllBrandPages,
    getBrandPageById,
    updateBrandPage,
    getBrandPageByBrandId,
    deleteBrandPage,
    getBrandPageByBrandSlug,
} from "../controllers/brandPages.controller.js";
import verifyAdmin from "../middlewares/adminMiddleware.js";
import { Imageupload } from "../middlewares/multer.middleware.js";

const router = Router();

router.route('/create-brand-page').post(
    verifyAdmin,
    Imageupload.fields([
        { name: "brandImages", maxCount: 1 },
        { name: "desktopHeroCarouselImages" },
        { name: "mobileHeroCarouselImages" },
        { name: "categoryImages" },
        { name: "brandLogos" },
        { name: "carouselImages" }
    ]),
    createBrandPage
);

router.route('/get-all-brand-pages').get(getAllBrandPages);

router.route('/get-brand-page/:id').get(getBrandPageById);

router.route('/update-brand-page/:id').put(
    Imageupload.fields([
        { name: "brandImages", maxCount: 1 },
        { name: "desktopHeroCarouselImages" },
        { name: "mobileHeroCarouselImages" },
        { name: "categoryImages" },
        { name: "brandLogos" },
        { name: "carouselImages" }
    ]),
    updateBrandPage
);

router.route('/get-brand-page-by-brand-id/:brandId').get(getBrandPageByBrandId)

router.route('/delete-brand-page/:id').delete(verifyAdmin, deleteBrandPage);

router.route('/get-brand-page-by-brand-slug/:slug').get(getBrandPageByBrandSlug)


export default router
