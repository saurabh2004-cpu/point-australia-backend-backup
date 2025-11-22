import HomeCarousel from "../models/homeCarousel.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { s3 } from '../app.js';

const getCloudFrontUrl = (key) => {
    return `https://${process.env.CLAUDE_FRONT_URL}/${key}`;
};

const getCarouselWithCloudFrontUrls = (carousel) => {
    const desktopImagesWithUrls = carousel.desktopImages.map(imageData => ({
        image: getCloudFrontUrl(`home-carousel-images/${imageData.image}`),
        sequence: imageData.sequence,
        url: imageData.url
    }));

    const mobileImagesWithUrls = carousel.mobileImages.map(imageData => ({
        image: getCloudFrontUrl(`home-carousel-images/${imageData.image}`),
        sequence: imageData.sequence,
        url: imageData.url
    }));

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

// ✅ UPDATED: Get carousel with proper sequence field handling
const getCarousel = async (req, res) => {
    try {
        const carousel = await HomeCarousel.findOne();

        console.log("get carousel", carousel)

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

        // ✅ UPDATED: Use the helper function that now handles sequence field
        const populatedCarousel = getCarouselWithCloudFrontUrls(carousel);

        res.status(200).json(
            new ApiResponse(200, populatedCarousel, "Carousel retrieved successfully")
        );
    } catch (error) {
        console.error("Error getting carousel:", error);
        throw new ApiError(500, error.message || "Internal server error");
    }
};

const uploadCarouselImages = async (req, res) => {
    try {
        const { desktopImages, mobileImages } = req.files;
        const body = req.body;

        console.log("Request body:", body);
        console.log("Desktop files:", desktopImages);
        console.log("Mobile files:", mobileImages);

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

            // ✅ FIXED: Get sequence and URL from request body
            const sequence = parseInt(body[`desktopSequence_${i}`]) || (i + 1);
            const url = body[`desktopUrl_${i}`] || '';

            uploadedDesktopImages.push({
                image: fileName,
                sequence: sequence,
                url: url
            });
            console.log(`Desktop image ${i}:`, { fileName, sequence, url });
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

            // ✅ FIXED: Get sequence and URL from request body
            const sequence = parseInt(body[`mobileSequence_${i}`]) || (i + 1);
            const url = body[`mobileUrl_${i}`] || '';

            uploadedMobileImages.push({
                image: fileName,
                sequence: sequence,
                url: url
            });
            console.log(`Mobile image ${i}:`, { fileName, sequence, url });
        }

        // Find existing carousel or create new one
        let carousel = await HomeCarousel.findOne();

        if (carousel) {
            // Delete old images from S3
            await deleteImagesFromS3(carousel.desktopImages.map(img => img.image));
            await deleteImagesFromS3(carousel.mobileImages.map(img => img.image));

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
            // ✅ UPDATED: Calculate starting sequence based on existing desktop images
            const nextDesktopSequence = carousel.desktopImages.length + 1;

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
                // ✅ UPDATED: Store as object with image and sequence
                newDesktopImages.push({
                    image: fileName,
                    sequence: nextDesktopSequence + i  // Continue sequence from existing images
                });
                console.log("New desktop image uploaded to S3:", fileName);
            }

            // Add new images to existing array
            carousel.desktopImages = [...carousel.desktopImages, ...newDesktopImages];
        }

        // Upload new mobile images
        if (mobileImages) {
            const mobileFiles = Array.isArray(mobileImages) ? mobileImages : [mobileImages];
            // ✅ UPDATED: Calculate starting sequence based on existing mobile images
            const nextMobileSequence = carousel.mobileImages.length + 1;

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
                // ✅ UPDATED: Store as object with image and sequence
                newMobileImages.push({
                    image: fileName,
                    sequence: nextMobileSequence + i  // Continue sequence from existing images
                });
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
}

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

        // Helper function to extract filename from URL or return as-is
        const extractFilename = (imageStr) => {
            if (!imageStr) return '';
            return imageStr.includes('/') ? imageStr.split('/').pop() : imageStr;
        };

        // Check if the image exists in the respective array
        const imageArray = imageType === 'desktop' ? carousel.desktopImages : carousel.mobileImages;

        // Find the image object that matches the filename
        const imageToDelete = imageArray.find(img => {
            const imgFilename = extractFilename(img.image);
            return imgFilename === imageName;
        });

        if (!imageToDelete) {
            throw new ApiError(404, `Image not found in carousel: ${imageName}`);
        }

        console.log("Deleting image from S3:", imageName);

        // Delete image from S3
        const key = `home-carousel-images/${imageName}`;
        const deleteCommand = new DeleteObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: key,
        });

        await s3.send(deleteCommand);
        console.log("Image deleted from S3:", imageName);

        // Remove image from MongoDB array - CORRECTED
        if (imageType === 'desktop') {
            carousel.desktopImages = carousel.desktopImages.filter(img => {
                const imgFilename = extractFilename(img.image);
                return imgFilename !== imageName;
            });
        } else {
            carousel.mobileImages = carousel.mobileImages.filter(img => {
                const imgFilename = extractFilename(img.image);
                return imgFilename !== imageName;
            });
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

const updateCarouselMetadata = async (req, res) => {
    try {
        console.log("Request body:", req.body); // Debug log

        const { desktopImages, mobileImages } = req.body;

        // Validate request body
        if (!desktopImages || !mobileImages) {
            return res.status(400).json({
                statusCode: 400,
                success: false,
                message: 'Desktop and mobile images data are required',
                received: { desktopImages: !!desktopImages, mobileImages: !!mobileImages }
            });
        }

        if (!Array.isArray(desktopImages) || !Array.isArray(mobileImages)) {
            return res.status(400).json({
                statusCode: 400,
                success: false,
                message: 'Desktop and mobile images must be arrays'
            });
        }

        // Find existing carousel
        const existingCarousel = await HomeCarousel.findOne();

        if (!existingCarousel) {
            return res.status(404).json({
                statusCode: 404,
                success: false,
                message: 'Carousel not found. Please create a carousel first.'
            });
        }

        // Helper function to extract filename from URL or return as-is
        const extractFilename = (imageStr) => {
            if (!imageStr) return '';
            // If it's a URL, extract the filename part
            if (imageStr.includes('/')) {
                return imageStr.split('/').pop();
            }
            // If it's already a filename, return as-is
            return imageStr;
        };

        // Extract just filenames from existing images for comparison
        const existingDesktopFilenames = existingCarousel.desktopImages.map(img => {
            const image = img.image || img;
            return extractFilename(image);
        });

        const existingMobileFilenames = existingCarousel.mobileImages.map(img => {
            const image = img.image || img;
            return extractFilename(image);
        });

        console.log("Existing desktop filenames:", existingDesktopFilenames);
        console.log("Received desktop images:", desktopImages);

        // Check if all provided desktop images exist
        for (const img of desktopImages) {
            if (!img.image) {
                return res.status(400).json({
                    statusCode: 400,
                    success: false,
                    message: 'Desktop image data is missing image field'
                });
            }

            const receivedFilename = extractFilename(img.image);
            if (!existingDesktopFilenames.includes(receivedFilename)) {
                return res.status(400).json({
                    statusCode: 400,
                    success: false,
                    message: `Desktop image not found: ${receivedFilename}. Available images: ${existingDesktopFilenames.join(', ')}`
                });
            }
        }

        // Check if all provided mobile images exist
        for (const img of mobileImages) {
            if (!img.image) {
                return res.status(400).json({
                    statusCode: 400,
                    success: false,
                    message: 'Mobile image data is missing image field'
                });
            }

            const receivedFilename = extractFilename(img.image);
            if (!existingMobileFilenames.includes(receivedFilename)) {
                return res.status(400).json({
                    statusCode: 400,
                    success: false,
                    message: `Mobile image not found: ${receivedFilename}. Available images: ${existingMobileFilenames.join(', ')}`
                });
            }
        }

        // Validate sequence numbers (must be unique and positive)
        const desktopSequences = desktopImages.map(img => img.sequence);
        const mobileSequences = mobileImages.map(img => img.sequence);

        // Check for duplicate sequences in desktop
        if (new Set(desktopSequences).size !== desktopSequences.length) {
            return res.status(400).json({
                statusCode: 400,
                success: false,
                message: 'Desktop images have duplicate sequence numbers'
            });
        }

        // Check for duplicate sequences in mobile
        if (new Set(mobileSequences).size !== mobileSequences.length) {
            return res.status(400).json({
                statusCode: 400,
                success: false,
                message: 'Mobile images have duplicate sequence numbers'
            });
        }

        // Check for invalid sequences (must be > 0)
        if (desktopSequences.some(seq => seq <= 0) || mobileSequences.some(seq => seq <= 0)) {
            return res.status(400).json({
                statusCode: 400,
                success: false,
                message: 'All sequence numbers must be greater than 0'
            });
        }

        // Validate URLs (optional - can be empty strings)
        for (const img of desktopImages) {
            if (img.url === undefined || img.url === null) {
                img.url = ''; // Set empty string if not provided
            }
        }

        for (const img of mobileImages) {
            if (img.url === undefined || img.url === null) {
                img.url = ''; // Set empty string if not provided
            }
        }

        // Update the metadata for each image - FIXED VERSION
        const updatedDesktopImages = existingCarousel.desktopImages.map(existingImg => {
            const existingImage = existingImg.image || existingImg;
            const existingFilename = extractFilename(existingImage);

            const updateData = desktopImages.find(img => {
                const receivedFilename = extractFilename(img.image);
                return receivedFilename === existingFilename;
            });

            if (updateData) {
                // Create a new object with all existing properties plus updated ones
                const updatedImage = {
                    image: existingImage, // Keep the original image data
                    sequence: updateData.sequence,
                    url: updateData.url || ''
                };

                // Preserve any other existing properties
                Object.keys(existingImg).forEach(key => {
                    if (!updatedImage.hasOwnProperty(key)) {
                        updatedImage[key] = existingImg[key];
                    }
                });

                return updatedImage;
            }
            return existingImg;
        });

        const updatedMobileImages = existingCarousel.mobileImages.map(existingImg => {
            const existingImage = existingImg.image || existingImg;
            const existingFilename = extractFilename(existingImage);

            const updateData = mobileImages.find(img => {
                const receivedFilename = extractFilename(img.image);
                return receivedFilename === existingFilename;
            });

            if (updateData) {
                // Create a new object with all existing properties plus updated ones
                const updatedImage = {
                    image: existingImage, // Keep the original image data
                    sequence: updateData.sequence,
                    url: updateData.url || ''
                };

                // Preserve any other existing properties
                Object.keys(existingImg).forEach(key => {
                    if (!updatedImage.hasOwnProperty(key)) {
                        updatedImage[key] = existingImg[key];
                    }
                });

                return updatedImage;
            }
            return existingImg;
        });

        // Sort by sequence
        updatedDesktopImages.sort((a, b) => a.sequence - b.sequence);
        updatedMobileImages.sort((a, b) => a.sequence - b.sequence);

        console.log("Updated desktop images:", updatedDesktopImages);
        console.log("Updated mobile images:", updatedMobileImages);

        // Update the carousel
        existingCarousel.desktopImages = updatedDesktopImages;
        existingCarousel.mobileImages = updatedMobileImages;

        await existingCarousel.save();

        // Get updated carousel with CloudFront URLs for response
        const populatedCarousel = getCarouselWithCloudFrontUrls(existingCarousel);

        return res.status(200).json({
            statusCode: 200,
            success: true,
            message: 'Carousel metadata updated successfully',
            data: populatedCarousel
        });

    } catch (error) {
        console.error('Update carousel metadata error:', error);
        return res.status(500).json({
            statusCode: 500,
            success: false,
            message: 'Internal server error while updating carousel metadata',
            error: error.message
        });
    }
};


export {
    uploadCarouselImages,
    updateCarouselImages,
    getCarousel,
    deleteSingleCarouselImage,
    deleteEntireCarousel,
    updateCarouselMetadata
};