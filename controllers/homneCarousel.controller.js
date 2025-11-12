import HomeCarousel from "../models/homeCarousel.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { s3 } from '../app.js';

const getCloudFrontUrl = (key) => {
    return `https://${process.env.CLAUDE_FRONT_URL}/${key}`;
};

const getCarouselWithCloudFrontUrls = (carousel) => {
    const desktopImagesWithUrls = carousel.desktopImages.map(imageName =>
        getCloudFrontUrl(`home-carousel-images/${imageName}`)
    );

    const mobileImagesWithUrls = carousel.mobileImages.map(imageName =>
        getCloudFrontUrl(`home-carousel-images/${imageName}`)
    );

    return {
        _id: carousel._id,
        desktopImages: desktopImagesWithUrls,
        mobileImages: mobileImagesWithUrls,
        createdAt: carousel.createdAt,
        updatedAt: carousel.updatedAt
    };
};

const getExtensionFromMime = (mimeType) => {
    const extensions = {
        'image/jpeg': 'jpg',
        'image/jpg': 'jpg',
        'image/png': 'png',
        'image/webp': 'webp',
        'image/gif': 'gif'
    };
    return extensions[mimeType] || 'jpg';
};

// Helper function to delete images from S3
const deleteImagesFromS3 = async (imageNames) => {
    try {
        if (!Array.isArray(imageNames)) {
            imageNames = [imageNames];
        }

        for (const imageName of imageNames) {
            const key = `home-carousel-images/${imageName}`;
            const deleteCommand = new DeleteObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: key,
            });

            await s3.send(deleteCommand);
            console.log("Image deleted from S3:", imageName);
        }
    } catch (error) {
        console.error("Error deleting images from S3:", error);
        // Don't throw error here as it might be trying to delete already deleted images
    }
};

// Get carousel
const getCarousel = async (req, res) => {
    try {
        const carousel = await HomeCarousel.findOne();

        if (!carousel) {
            return res.status(200).json(
                new ApiResponse(200, {
                    _id: null,
                    desktopImages: [],
                    mobileImages: [],
                    createdAt: null,
                    updatedAt: null
                }, "Carousel retrieved successfully")
            );
        }

        const populatedCarousel = getCarouselWithCloudFrontUrls(carousel);

        res.status(200).json(
            new ApiResponse(200, populatedCarousel, "Carousel retrieved successfully")
        );
    } catch (error) {
        console.error("Error getting carousel:", error);
        throw new ApiError(500, error.message || "Internal server error");
    }
};

// Upload/replace all carousel images
const uploadCarouselImages = async (req, res) => {
    try {
        const { desktopImages, mobileImages } = req.files;

        if (!desktopImages || !mobileImages) {
            throw new ApiError(400, "Both desktop and mobile images are required");
        }

        const uploadedDesktopImages = [];
        const uploadedMobileImages = [];

        // Upload desktop images
        const desktopFiles = Array.isArray(desktopImages) ? desktopImages : [desktopImages];
        for (let i = 0; i < desktopFiles.length; i++) {
            const file = desktopFiles[i];
            const ext = getExtensionFromMime(file.mimetype);
            const fileName = `desktop_${Date.now()}_${i}.${ext}`;
            const key = `home-carousel-images/${fileName}`;

            const command = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: key,
                Body: file.buffer,
                ContentType: file.mimetype,
            });

            await s3.send(command);
            uploadedDesktopImages.push(fileName);
            console.log("Desktop image uploaded to S3:", fileName);
        }

        // Upload mobile images
        const mobileFiles = Array.isArray(mobileImages) ? mobileImages : [mobileImages];
        for (let i = 0; i < mobileFiles.length; i++) {
            const file = mobileFiles[i];
            const ext = getExtensionFromMime(file.mimetype);
            const fileName = `mobile_${Date.now()}_${i}.${ext}`;
            const key = `home-carousel-images/${fileName}`;

            const command = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: key,
                Body: file.buffer,
                ContentType: file.mimetype,
            });

            await s3.send(command);
            uploadedMobileImages.push(fileName);
            console.log("Mobile image uploaded to S3:", fileName);
        }

        // Find existing carousel or create new one
        let carousel = await HomeCarousel.findOne();

        if (carousel) {
            // Delete old images from S3
            await deleteImagesFromS3(carousel.desktopImages);
            await deleteImagesFromS3(carousel.mobileImages);

            // Update with new images
            carousel.desktopImages = uploadedDesktopImages;
            carousel.mobileImages = uploadedMobileImages;
            await carousel.save();
        } else {
            // Create new carousel
            carousel = await HomeCarousel.create({
                desktopImages: uploadedDesktopImages,
                mobileImages: uploadedMobileImages
            });
        }

        const populatedCarousel = getCarouselWithCloudFrontUrls(carousel);

        res.status(201).json(
            new ApiResponse(201, populatedCarousel, "Carousel images uploaded successfully")
        );

    } catch (error) {
        console.error("Error uploading carousel images:", error);
        throw new ApiError(500, error.message || "Internal server error");
    }
};

// Update carousel - add new images to existing ones
const updateCarouselImages = async (req, res) => {
    try {
        const { desktopImages, mobileImages } = req.files;

        if (!desktopImages && !mobileImages) {
            throw new ApiError(400, "At least one desktop or mobile image is required");
        }

        // Find the existing carousel
        let carousel = await HomeCarousel.findOne();
        if (!carousel) {
            throw new ApiError(404, "Carousel not found. Please upload images first.");
        }

        const newDesktopImages = [];
        const newMobileImages = [];

        // Upload new desktop images
        if (desktopImages) {
            const desktopFiles = Array.isArray(desktopImages) ? desktopImages : [desktopImages];
            for (let i = 0; i < desktopFiles.length; i++) {
                const file = desktopFiles[i];
                const ext = getExtensionFromMime(file.mimetype);
                const fileName = `desktop_${Date.now()}_${i}.${ext}`;
                const key = `home-carousel-images/${fileName}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                newDesktopImages.push(fileName);
                console.log("New desktop image uploaded to S3:", fileName);
            }

            // Add new images to existing array
            carousel.desktopImages = [...carousel.desktopImages, ...newDesktopImages];
        }

        // Upload new mobile images
        if (mobileImages) {
            const mobileFiles = Array.isArray(mobileImages) ? mobileImages : [mobileImages];
            for (let i = 0; i < mobileFiles.length; i++) {
                const file = mobileFiles[i];
                const ext = getExtensionFromMime(file.mimetype);
                const fileName = `mobile_${Date.now()}_${i}.${ext}`;
                const key = `home-carousel-images/${fileName}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                newMobileImages.push(fileName);
                console.log("New mobile image uploaded to S3:", fileName);
            }

            // Add new images to existing array
            carousel.mobileImages = [...carousel.mobileImages, ...newMobileImages];
        }

        // Save the updated carousel
        await carousel.save();

        const populatedCarousel = getCarouselWithCloudFrontUrls(carousel);

        res.status(200).json(
            new ApiResponse(200, populatedCarousel, "Carousel images updated successfully")
        );

    } catch (error) {
        console.error("Error updating carousel images:", error);
        throw new ApiError(500, error.message || "Internal server error");
    }
};

// Delete single image
const deleteSingleCarouselImage = async (req, res) => {
    try {
        const { imageType, imageName } = req.params;

        if (!imageType || !imageName) {
            throw new ApiError(400, "Image type and image name are required");
        }

        if (imageType !== 'desktop' && imageType !== 'mobile') {
            throw new ApiError(400, "Image type must be either 'desktop' or 'mobile'");
        }

        // Find the existing carousel
        let carousel = await HomeCarousel.findOne();
        if (!carousel) {
            throw new ApiError(404, "Carousel not found");
        }

        // Check if the image exists in the respective array
        const imageArray = imageType === 'desktop' ? carousel.desktopImages : carousel.mobileImages;
        const imageExists = imageArray.includes(imageName);

        if (!imageExists) {
            throw new ApiError(404, "Image not found in carousel");
        }

        // Delete image from S3
        const key = `home-carousel-images/${imageName}`;
        const deleteCommand = new DeleteObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: key,
        });

        await s3.send(deleteCommand);
        console.log("Image deleted from S3:", imageName);

        // Remove image from MongoDB array
        if (imageType === 'desktop') {
            carousel.desktopImages = carousel.desktopImages.filter(img => img !== imageName);
        } else {
            carousel.mobileImages = carousel.mobileImages.filter(img => img !== imageName);
        }

        await carousel.save();

        // Get updated carousel with CloudFront URLs
        const updatedCarousel = getCarouselWithCloudFrontUrls(carousel);

        res.status(200).json(
            new ApiResponse(200, updatedCarousel, "Image deleted successfully")
        );

    } catch (error) {
        console.error("Error deleting single image:", error);
        throw new ApiError(500, error.message || "Internal server error");
    }
};

// Delete entire carousel
const deleteEntireCarousel = async (req, res) => {
    try {
        const carousel = await HomeCarousel.findOne();
        if (!carousel) {
            throw new ApiError(404, "Carousel not found");
        }

        // Delete all images from S3
        await deleteImagesFromS3(carousel.desktopImages);
        await deleteImagesFromS3(carousel.mobileImages);

        // Delete the carousel document
        await HomeCarousel.findByIdAndDelete(carousel._id);

        res.status(200).json(
            new ApiResponse(200, null, "Entire carousel deleted successfully")
        );

    } catch (error) {
        console.error("Error deleting entire carousel:", error);
        throw new ApiError(500, error.message || "Internal server error");
    }
};

export {
    uploadCarouselImages,
    updateCarouselImages,
    getCarousel,
    deleteSingleCarouselImage,
    deleteEntireCarousel
};