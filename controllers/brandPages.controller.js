import BrandPages from "../models/brandPages.schema.js";
import { getExtensionFromMime } from "../utils/helper.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { s3 } from '../app.js';
import { th } from "date-fns/locale"
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import Brand from "../models/brand.schema.js";

const createBrandPage = async (req, res) => {
    try {
        const { brand, Question, answers, } = req.body;

        if ([brand, Question].some((field) => field?.trim() === "") || answers.length === 0) {
            return res.json(new ApiResponse(400, null, "All fields are required"));
        }

        const existing = await BrandPages.findOne({ brand });
        if (existing) {
            return res.json(new ApiResponse(400, null, "BrandPage already exists"));
        }

        const heroImage = req.files.heroimage[0];

        let heroImagS3Url = '';

        if (heroImage) {
            const ext = getExtensionFromMime(heroImage.mimetype);
            const key = `brand-images/${brand}.${ext}`;

            const BrandImgCommand = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: key,
                Body: heroImage.buffer,
                ContentType: heroImage.mimetype,
                // ACL: 'public-read',
            });

            await s3.send(BrandImgCommand);

            heroImage.buffer = null;

            console.log("uploaded heroImage")

            heroImagS3Url = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`
        }


        const carouselImages = req.files.carouselImages;
        let carouselImagS3Urls = [];

        if (carouselImages && carouselImages.length > 0) {
            carouselImagS3Urls = await Promise.all(carouselImages.map(async (image, index) => {
                const ext = getExtensionFromMime(image.mimetype);
                const key = `brand-images/${brand}_${index}.${ext}`;

                const BrandImgCommand = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: image.buffer,
                    ContentType: image.mimetype,
                    // ACL: 'public-read',
                });

                await s3.send(BrandImgCommand);

                image.buffer = null;
                console.log("uploaded carousel img :", brand, index)

                return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`
            }));
        }

        const brandPage = await BrandPages.create(
            {
                brand,
                Question,
                answers,
                heroImage: heroImagS3Url,
                carouselImages: carouselImagS3Urls
            }
        );

        if (!brandPage) {
            return res.json(new ApiResponse(400, null, "BrandPage not created"));
        }

        return res.json(new ApiResponse(200, brandPage, "BrandPage created successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const getBrandPageByBrandId = async (req, res) => {
    try {
        const brandId = req.params.brand;
        const brandPage = await BrandPages.findOne({ brand: brandId });

        if (!brandPage) {
            return res.json(new ApiResponse(404, null, "BrandPage not found"));
        }

        return res.json(new ApiResponse(200, brandPage, "BrandPage retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};


const getAllBrandPages = async (req, res) => {
    try {
        const brandPages = await BrandPages.find()
            .populate('brand', 'name')
            .sort({ createdAt: -1 });

        if (!brandPages || brandPages.length === 0) {
            return res.json(new ApiResponse(404, null, "BrandPages not found"));
        }

        return res.json(new ApiResponse(200, brandPages, "BrandPages retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const updateBrandPage = async (req, res) => {
    try {
        const { id } = req.params;
        const { brand, Question, answers } = req.body;

        // Validate required fields
        if ([brand, Question].some((field) => !field || field?.trim() === "")) {
            return res.json(new ApiResponse(400, null, "Brand and Question are required"));
        }

        // Parse answers if it's a string (from form data)
        let parsedAnswers = answers;
        if (typeof answers === 'string') {
            try {
                parsedAnswers = JSON.parse(answers);
            } catch (e) {
                return res.json(new ApiResponse(400, null, "Invalid answers format"));
            }
        }

        if (!Array.isArray(parsedAnswers) || parsedAnswers.length === 0) {
            return res.json(new ApiResponse(400, null, "At least one answer is required"));
        }

        // Find the existing brand page
        const existingBrandPage = await BrandPages.findById(id);
        if (!existingBrandPage) {
            return res.json(new ApiResponse(404, null, "BrandPage not found"));
        }

        // Check if brand name is being changed and if new name already exists
        if (existingBrandPage.brand.toString() !== brand) {
            const brandExists = await BrandPages.findOne({ brand, _id: { $ne: id } });
            if (brandExists) {
                return res.json(new ApiResponse(400, null, "Another BrandPage with this brand already exists"));
            }
        }

        // Prepare update object with existing values as defaults
        const updateData = {
            brand,
            Question,
            answers: parsedAnswers,
            heroImage: existingBrandPage.heroImage, // Keep existing by default
            carouselImages: existingBrandPage.carouselImages // Keep existing by default
        };

        // Handle hero image upload if provided
        if (req.files && req.files.heroimage && req.files.heroimage.length > 0) {
            const heroImage = req.files.heroimage[0];
            const ext = getExtensionFromMime(heroImage.mimetype);
            const key = `brand-images/${brand}.${ext}`;

            const HeroImgCommand = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: key,
                Body: heroImage.buffer,
                ContentType: heroImage.mimetype,
            });

            await s3.send(HeroImgCommand);
            heroImage.buffer = null;

            console.log("uploaded heroImage");
            updateData.heroImage = `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
        }

        // Handle carousel images upload if provided
        if (req.files && req.files.carouselImages && req.files.carouselImages.length > 0) {
            const carouselImages = req.files.carouselImages;

            const carouselImagS3Urls = await Promise.all(
                carouselImages.map(async (image, index) => {
                    const ext = getExtensionFromMime(image.mimetype);
                    const key = `brand-images/${brand}_${index}.${ext}`;

                    const BrandImgCommand = new PutObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: key,
                        Body: image.buffer,
                        ContentType: image.mimetype,
                    });

                    await s3.send(BrandImgCommand);
                    image.buffer = null;

                    console.log("uploaded carousel img:", brand, index);

                    return `https://${process.env.S3_BUCKET_NAME}.s3.${process.env.AWS_REGION}.amazonaws.com/${key}`;
                })
            );

            updateData.carouselImages = carouselImagS3Urls;
        }

        // Update the brand page
        const brandPage = await BrandPages.findByIdAndUpdate(
            id,
            updateData,
            { new: true, runValidators: true }
        ).populate('brand');

        if (!brandPage) {
            return res.json(new ApiResponse(400, null, "BrandPage not updated"));
        }

        return res.json(new ApiResponse(200, brandPage, "BrandPage updated successfully"));
    } catch (error) {
        console.error("Error updating brand page:", error);
        throw new ApiError(500, error.message);
    }
};

const getBrandPageById = async (req, res) => {
    try {
        const { id } = req.params;
        const brandPage = await BrandPages.findById(id);

        if (!brandPage) {
            return res.json(new ApiResponse(404, null, "BrandPage not found"));
        }

        return res.json(new ApiResponse(200, brandPage, "BrandPage retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const deleteBrandPage = async (req, res) => {
    try {
        const { id } = req.params;
        const brandPage = await BrandPages.findByIdAndDelete(id);

        if (!brandPage) {
            return res.json(new ApiResponse(404, null, "BrandPage not found"));
        }

        return res.json(new ApiResponse(200, null, "BrandPage deleted successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};


const getBrandPageByBrandSlug = async (req, res) => {
    try {
        const { slug } = req.params;

        // First, find the brand by slug to get its ObjectId
        const brand = await Brand.findOne({ slug });

        if (!brand) {
            return res.json(new ApiResponse(404, null, "Brand not found"));
        }

        // Now find the BrandPage using the brand's ObjectId
        const brandPage = await BrandPages.findOne({ brand: brand._id }).populate("brand");

        if (!brandPage) {
            return res.json(new ApiResponse(404, null, "BrandPage not found"));
        }

        return res.json(new ApiResponse(200, brandPage, "BrandPage retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

export {
    createBrandPage,
    getAllBrandPages,
    getBrandPageById,
    updateBrandPage,
    getBrandPageByBrandId,
    deleteBrandPage,
    getBrandPageByBrandSlug
}