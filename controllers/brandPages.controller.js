import BrandPages from "../models/brandPages.schema.js";
import { getExtensionFromMime } from "../utils/helper.js";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { s3 } from '../app.js';
import { th } from "date-fns/locale"
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import Brand from "../models/brand.schema.js";



const createBrandPage = async (req, res, next) => {
    try {
        const {
            brand,
            brandTitle,
            brandTitleColor,
            brandDescription,
            brandDescriptionColor,
            categoryHeadingText,
            categoryHeadingTextColor,
            categoryDescription,
            categoryDescriptionColor,
            categories,
            brandHeadingText,
            brandHeadingTextColor,
            brandHeadingDescription,
            brandHeadingDescriptionColor,
            brands,
            QnaSectionBgColor,
            QnaHeadingText,
            QnaHeadingTextColor,
            questions,
            answers,
            trustedByHeadingText,
            trustedByHeadingTextColor
        } = req.body;



        // Validate required fields
        if (!brand || brand.trim() === "") {
            throw new ApiError(400, "Brand is required");
        }

        if (!brandTitle || brandTitle.trim() === "") {
            throw new ApiError(400, "Brand title is required");
        }

        if (!categoryHeadingText || categoryHeadingText.trim() === "") {
            throw new ApiError(400, "Category heading text is required");
        }

        if (!brandHeadingText || brandHeadingText.trim() === "") {
            throw new ApiError(400, "Brand heading text is required");
        }

        if (!QnaHeadingText || QnaHeadingText.trim() === "") {
            throw new ApiError(400, "Q&A heading text is required");
        }

        if (!trustedByHeadingText || trustedByHeadingText.trim() === "") {
            throw new ApiError(400, "Trusted by heading text is required");
        }

        // Check if required files exist
        if (!req.files || !req.files.brandImages || !req.files.brandImages[0]) {
            throw new ApiError(400, "Brand image is required");
        }

        if (!req.files.heroCarouselImages || req.files.heroCarouselImages.length === 0) {
            throw new ApiError(400, "Hero carousel images are required");
        }

        if (!req.files.carouselImages || req.files.carouselImages.length === 0) {
            throw new ApiError(400, "Carousel images are required");
        }

        // Validate brand exists and get slug
        const brandExists = await Brand.findById(brand);
        if (!brandExists) {
            throw new ApiError(400, "Brand not found");
        }

        // Check if brand page already exists
        const existing = await BrandPages.findOne({ brand });
        if (existing) {
            throw new ApiError(400, "Brand page already exists for this brand");
        }

        // Validate and parse arrays
        const questionsArray = Array.isArray(questions) ? questions : JSON.parse(questions || '[]');
        const answersArray = Array.isArray(answers) ? answers : JSON.parse(answers || '[]');
        const categoriesArray = Array.isArray(categories) ? categories : JSON.parse(categories || '[]');
        const brandsArray = Array.isArray(brands) ? brands : JSON.parse(brands || '[]');

        if (questionsArray.length === 0 || answersArray.length === 0) {
            throw new ApiError(400, "At least one question and answer is required");
        }

        if (questionsArray.length !== answersArray.length) {
            throw new ApiError(400, "Number of questions and answers must match");
        }

        // Use brand slug for AWS keys
        const brandSlug = brandExists.slug;

        // Upload brand image
        const brandImageFile = req.files.brandImages[0];
        const brandImageExt = getExtensionFromMime(brandImageFile.mimetype);
        const brandImageKey = `brand-page-images/${brandSlug}_brand.${brandImageExt}`;

        const brandImageCommand = new PutObjectCommand({
            Bucket: process.env.S3_BUCKET_NAME,
            Key: brandImageKey,
            Body: brandImageFile.buffer,
            ContentType: brandImageFile.mimetype,
        });

        await s3.send(brandImageCommand);
        brandImageFile.buffer = null;
        console.log("Uploaded brand image");

        const brandImageUrl = `${brandSlug}_brand.${brandImageExt}`;

        // Upload hero carousel images
        const heroCarouselFiles = req.files.heroCarouselImages || [];
        const heroCarouselUrls = [];

        for (let i = 0; i < heroCarouselFiles.length; i++) {
            const file = heroCarouselFiles[i];
            const ext = getExtensionFromMime(file.mimetype);
            const key = `brand-page-images/${brandSlug}_hero_${i + 1}.${ext}`;

            const command = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: key,
                Body: file.buffer,
                ContentType: file.mimetype,
            });

            await s3.send(command);
            file.buffer = null;
            console.log("Uploaded hero carousel image:", i + 1);

            heroCarouselUrls.push(`${brandSlug}_hero_${i + 1}.${ext}`);
        }

        // Upload category images if provided
        const categoryImagesUrls = [];
        if (req.files.categoryImages && req.files.categoryImages.length > 0) {
            const categoryImageFiles = req.files.categoryImages;

            for (let i = 0; i < categoryImageFiles.length; i++) {
                const file = categoryImageFiles[i];
                const ext = getExtensionFromMime(file.mimetype);
                const key = `brand-page-images/${brandSlug}_category_${i + 1}.${ext}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                file.buffer = null;
                console.log("Uploaded category image:", i + 1);

                categoryImagesUrls.push(`${brandSlug}_category_${i + 1}.${ext}`);
            }
        }

        // Map category images to categories array
        const processedCategories = categoriesArray.map((category, index) => ({
            categoryImage: categoryImagesUrls[index] || '',
            categoryTitle: category.categoryTitle || '',
            categoryUrl: category.categoryUrl || '',
        }));

        // Upload brand logo images if provided
        const brandLogoUrls = [];
        if (req.files.brandLogos && req.files.brandLogos.length > 0) {
            const brandLogoFiles = req.files.brandLogos;

            for (let i = 0; i < brandLogoFiles.length; i++) {
                const file = brandLogoFiles[i];
                const ext = getExtensionFromMime(file.mimetype);
                const key = `brand-page-images/${brandSlug}_brandlogo_${i + 1}.${ext}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                file.buffer = null;
                console.log("Uploaded brand logo:", i + 1);

                brandLogoUrls.push(`${brandSlug}_brandlogo_${i + 1}.${ext}`);
            }
        }

        // Map brand logos to brands array
        const processedBrands = brandsArray.map((brandItem, index) => ({
            brandImage: brandLogoUrls[index] || '',
            brandUrl: brandItem.brandUrl || ''
        }));

        // Upload carousel images (trusted by section)
        const carouselImageFiles = req.files.carouselImages || [];
        const carouselImageUrls = [];

        for (let i = 0; i < carouselImageFiles.length; i++) {
            const file = carouselImageFiles[i];
            const ext = getExtensionFromMime(file.mimetype);
            const key = `brand-page-images/${brandSlug}_carousel_${i + 1}.${ext}`;

            const command = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: key,
                Body: file.buffer,
                ContentType: file.mimetype,
            });

            await s3.send(command);
            file.buffer = null;
            console.log("Uploaded carousel image:", i + 1);

            carouselImageUrls.push(`${brandSlug}_carousel_${i + 1}.${ext}`);
        }

        // Create brand page
        const brandPage = await BrandPages.create({
            brand,
            brandImages: brandImageUrl,
            brandTitle: brandTitle.trim(),
            brandTitleColor: brandTitleColor?.trim() || '',
            brandDescription: brandDescription?.trim() || '',
            brandDescriptionColor: brandDescriptionColor?.trim() || '',
            heroCarouselImages: heroCarouselUrls,
            categoryHeadingText: categoryHeadingText.trim(),
            categoryHeadingTextColor: categoryHeadingTextColor?.trim() || '',
            categoryDescription: categoryDescription?.trim() || '',
            categoryDescriptionColor: categoryDescriptionColor?.trim() || '',
            categoryTitleBgColor: req.body.categoryTitleBgColor?.trim() || '#0025acff',
            categoryTitleColor: req.body.categoryTitleColor?.trim() || '#ffffffff',
            categories: processedCategories,
            brandHeadingText: brandHeadingText.trim(),
            brandHeadingTextColor: brandHeadingTextColor?.trim() || '',
            brandHeadingDescription: brandHeadingDescription?.trim() || '',
            brandHeadingDescriptionColor: brandHeadingDescriptionColor?.trim() || '',
            brands: processedBrands,
            QnaSectionBgColor: QnaSectionBgColor?.trim() || '',
            QnaHeadingText: QnaHeadingText.trim(),
            QnaHeadingTextColor: QnaHeadingTextColor?.trim() || '',
            questions: questionsArray,
            answers: answersArray,
            trustedByHeadingText: trustedByHeadingText.trim(),
            trustedByHeadingTextColor: trustedByHeadingTextColor?.trim() || '',
            carouselImages: carouselImageUrls
        });

        if (!brandPage) {
            throw new ApiError(500, "Failed to create brand page");
        }

        // Populate brand details
        await brandPage.populate('brand');

        return res.status(200).json(
            new ApiResponse(200, brandPage, "Brand page created successfully")
        );

    } catch (error) {
        console.error("Error creating brand page:", error);
        next(error);
    }
};

const getAllBrandPages = async (req, res) => {
    // await BrandPages.deleteMany({});
    // return res.json(new ApiResponse(200, null, "BrandPages deleted successfully"));
    try {
        const brandPages = await BrandPages.find()
            .populate('brand', 'name')
            .sort({ createdAt: -1 });

        if (!brandPages || brandPages.length === 0) {
            return res.json(new ApiResponse(404, null, "BrandPages not found"));
        }

        // Add S3 URLs to all brand pages
        const brandPagesWithUrls = await Promise.all(
            brandPages.map(async (page) => await addS3UrlsToBrandPage(page))
        );

        return res.json(new ApiResponse(200, brandPagesWithUrls, "BrandPages retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const getBrandPageById = async (req, res) => {
    try {
        const { id } = req.params;

        const brandPage = await BrandPages.findById(id)
            .populate('brand', 'name');

        if (!brandPage) {
            throw new ApiError(404, "Brand page not found");
        }

        // Add S3 URLs to the brand page
        const brandPageWithUrls = await addS3UrlsToBrandPage(brandPage);

        return res.json(new ApiResponse(200, brandPageWithUrls, "Brand page retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const getBrandPageByBrandId = async (req, res) => {
    try {
        const brandId = req.params.brand;
        const brandPage = await BrandPages.findOne({ brand: brandId })
            .populate('brand', 'name');

        if (!brandPage) {
            return res.json(new ApiResponse(404, null, "BrandPage not found"));
        }

        // Add S3 URLs to the brand page
        const brandPageWithUrls = await addS3UrlsToBrandPage(brandPage);

        return res.json(new ApiResponse(200, brandPageWithUrls, "BrandPage retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

// Helper function to add full S3 URLs to brand page
const addS3UrlsToBrandPage = async (brandPage) => {
    const brandPageObj = brandPage.toObject ? brandPage.toObject() : { ...brandPage };

    // Add full S3 URL for brand image
    if (brandPageObj.brandImages) {
        brandPageObj.brandImages = `https://${process.env.CLAUDE_FRONT_URL}/brand-page-images/${brandPageObj.brandImages}`;
    }

    // Add full S3 URLs for hero carousel images array
    if (brandPageObj.heroCarouselImages && Array.isArray(brandPageObj.heroCarouselImages)) {
        brandPageObj.heroCarouselImages = brandPageObj.heroCarouselImages.map(
            (img) =>
                `https://${process.env.CLAUDE_FRONT_URL}/brand-page-images/${img}`
        );
    }

    // Add full S3 URLs for carousel images array (trusted by section)
    if (brandPageObj.carouselImages && Array.isArray(brandPageObj.carouselImages)) {
        brandPageObj.carouselImages = brandPageObj.carouselImages.map(
            (img) =>
                `https://${process.env.CLAUDE_FRONT_URL}/brand-page-images/${img}`
        );
    }

    // Add full S3 URLs for categories images
    if (brandPageObj.categories && Array.isArray(brandPageObj.categories)) {
        brandPageObj.categories = brandPageObj.categories.map(category => ({
            ...category,
            categoryImage: category.categoryImage
                ? `https://${process.env.CLAUDE_FRONT_URL}/brand-page-images/${category.categoryImage}`
                : ''
        }));
    }

    // Add full S3 URLs for brands logos
    if (brandPageObj.brands && Array.isArray(brandPageObj.brands)) {
        brandPageObj.brands = brandPageObj.brands.map(brandItem => ({
            ...brandItem,
            brandImage: brandItem.brandImage
                ? `https://${process.env.CLAUDE_FRONT_URL}/brand-page-images/${brandItem.brandImage}`
                : ''
        }));
    }

    return brandPageObj;
};

const updateBrandPage = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            brand,
            brandTitle,
            brandTitleColor,
            brandDescription,
            brandDescriptionColor,
            categoryHeadingText,
            categoryHeadingTextColor,
            categoryDescription,
            categoryDescriptionColor,
            categories, // Array of category objects
            brandHeadingText,
            brandHeadingTextColor,
            brandHeadingDescription,
            brandHeadingDescriptionColor,
            brands, // Array of brand objects
            QnaSectionBgColor,
            QnaHeadingText,
            QnaHeadingTextColor,
            questions,
            answers,
            trustedByHeadingText,
            trustedByHeadingTextColor,
            categoryTitleBgColor,
            categoryTitleColor,
            removedBrandImage,
            removedHeroCarouselIndices,
            removedCarouselIndices,
            // New fields to handle removed category and brand images
            removedCategoryIndices = '[]',
            removedBrandLogoIndices = '[]',
            // Fields for replaced images
            replacedCategoryIndices = '[]',
            replacedBrandLogoIndices = '[]'
        } = req.body;

        // Validate required fields
        if (!brand || brand.trim() === "") {
            return res.json(new ApiResponse(400, null, "Brand is required"));
        }

        if (!brandTitle || brandTitle.trim() === "") {
            return res.json(new ApiResponse(400, null, "Brand title is required"));
        }

        if (!categoryHeadingText || categoryHeadingText.trim() === "") {
            return res.json(new ApiResponse(400, null, "Category heading text is required"));
        }

        if (!brandHeadingText || brandHeadingText.trim() === "") {
            return res.json(new ApiResponse(400, null, "Brand heading text is required"));
        }

        if (!QnaHeadingText || QnaHeadingText.trim() === "") {
            return res.json(new ApiResponse(400, null, "Q&A heading text is required"));
        }

        if (!trustedByHeadingText || trustedByHeadingText.trim() === "") {
            return res.json(new ApiResponse(400, null, "Trusted by heading text is required"));
        }

        // Find the existing brand page
        const existingBrandPage = await BrandPages.findById(id).populate('brand');
        if (!existingBrandPage) {
            return res.json(new ApiResponse(404, null, "BrandPage not found"));
        }

        // Check if brand is being changed and if new brand already has a brand page
        if (existingBrandPage?.brand?._id.toString() !== brand) {
            const brandPageExists = await BrandPages.findOne({ brand, _id: { $ne: id } });
            if (brandPageExists) {
                return res.json(new ApiResponse(400, null, "Brand page already exists for this brand"));
            }
        }

        // Validate brand exists
        const brandExists = await Brand.findById(brand);
        if (!brandExists) {
            return res.json(new ApiResponse(400, null, "Brand not found"));
        }

        // Use brand slug for AWS keys
        const brandSlug = brandExists.slug;
        const timestamp = Date.now();

        // Start with existing data
        const updateData = {
            brand,
            brandTitle: brandTitle.trim(),
            brandTitleColor: brandTitleColor?.trim() || '#000000',
            brandDescription: brandDescription?.trim() || '',
            brandDescriptionColor: brandDescriptionColor?.trim() || '#000000',
            categoryHeadingText: categoryHeadingText.trim(),
            categoryHeadingTextColor: categoryHeadingTextColor?.trim() || '#000000',
            categoryDescription: categoryDescription?.trim() || '',
            categoryDescriptionColor: categoryDescriptionColor?.trim() || '#000000',
            categoryTitleBgColor: categoryTitleBgColor?.trim() || '#0025acff',
            categoryTitleColor: categoryTitleColor?.trim() || '#ffffffff',
            brandHeadingText: brandHeadingText.trim(),
            brandHeadingTextColor: brandHeadingTextColor?.trim() || '#000000',
            brandHeadingDescription: brandHeadingDescription?.trim() || '',
            brandHeadingDescriptionColor: brandHeadingDescriptionColor?.trim() || '#000000',
            QnaSectionBgColor: QnaSectionBgColor?.trim() || '#ffffff',
            QnaHeadingText: QnaHeadingText.trim(),
            QnaHeadingTextColor: QnaHeadingTextColor?.trim() || '#000000',
            trustedByHeadingText: trustedByHeadingText.trim(),
            trustedByHeadingTextColor: trustedByHeadingTextColor?.trim() || '#000000',
            // Initialize with existing arrays (we'll modify them below)
            brandImages: existingBrandPage.brandImages,
            heroCarouselImages: [...existingBrandPage.heroCarouselImages],
            carouselImages: [...existingBrandPage.carouselImages],
            categories: [...existingBrandPage.categories],
            brands: [...existingBrandPage.brands]
        };

        // Parse JSON arrays from frontend
        const questionsArray = Array.isArray(questions) ? questions : JSON.parse(questions || '[]');
        const answersArray = Array.isArray(answers) ? answers : JSON.parse(answers || '[]');
        const categoriesArray = Array.isArray(categories) ? categories : JSON.parse(categories || '[]');
        const brandsArray = Array.isArray(brands) ? brands : JSON.parse(brands || '[]');
        const removedHeroIndices = JSON.parse(removedHeroCarouselIndices || '[]');
        const removedCarouselIndicesArray = JSON.parse(removedCarouselIndices || '[]');
        const removedCategoryIndicesArray = JSON.parse(removedCategoryIndices || '[]');
        const removedBrandLogoIndicesArray = JSON.parse(removedBrandLogoIndices || '[]');
        const replacedCategoryIndicesArray = JSON.parse(replacedCategoryIndices || '[]');
        const replacedBrandLogoIndicesArray = JSON.parse(replacedBrandLogoIndices || '[]');

        // Validate Q&A
        if (questionsArray.length === 0 || answersArray.length === 0) {
            return res.json(new ApiResponse(400, null, "At least one question and answer is required"));
        }

        if (questionsArray.length !== answersArray.length) {
            return res.json(new ApiResponse(400, null, "Number of questions and answers must match"));
        }

        updateData.questions = questionsArray;
        updateData.answers = answersArray;

        // 1. Handle Brand Image
        if (removedBrandImage === 'true') {
            if (existingBrandPage.brandImages) {
                try {
                    const deleteCommand = new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: `brand-page-images/${existingBrandPage.brandImages}`
                    });
                    await s3.send(deleteCommand);
                    console.log("Deleted existing brand image from S3");
                } catch (deleteError) {
                    console.error("Error deleting brand image from S3:", deleteError);
                }
            }
            updateData.brandImages = '';
        }

        // Upload new brand image if provided
        if (req.files?.brandImages?.[0]) {
            const brandImageFile = req.files.brandImages[0];
            const brandImageExt = getExtensionFromMime(brandImageFile.mimetype);
            const brandImageKey = `brand-page-images/${brandSlug}_brand_${timestamp}.${brandImageExt}`;

            // Delete old image if exists
            if (existingBrandPage.brandImages) {
                try {
                    const deleteCommand = new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: `brand-page-images/${existingBrandPage.brandImages}`
                    });
                    await s3.send(deleteCommand);
                } catch (deleteError) {
                    console.error("Error deleting old brand image:", deleteError);
                }
            }

            // Upload new image
            const brandImageCommand = new PutObjectCommand({
                Bucket: process.env.S3_BUCKET_NAME,
                Key: brandImageKey,
                Body: brandImageFile.buffer,
                ContentType: brandImageFile.mimetype,
            });
            await s3.send(brandImageCommand);
            brandImageFile.buffer = null;

            updateData.brandImages = `${brandSlug}_brand_${timestamp}.${brandImageExt}`;
        }

        // 2. Handle Hero Carousel Images
        // Remove images marked for deletion
        updateData.heroCarouselImages = updateData.heroCarouselImages.filter((_, index) =>
            !removedHeroIndices.includes(index)
        );

        // Delete removed images from S3
        for (const index of removedHeroIndices) {
            if (existingBrandPage.heroCarouselImages[index]) {
                try {
                    const deleteCommand = new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: `brand-page-images/${existingBrandPage.heroCarouselImages[index]}`
                    });
                    await s3.send(deleteCommand);
                } catch (deleteError) {
                    console.error("Error deleting hero carousel image:", deleteError);
                }
            }
        }

        // Add new hero carousel images
        if (req.files?.heroCarouselImages?.length > 0) {
            const heroCarouselFiles = req.files.heroCarouselImages;

            for (let i = 0; i < heroCarouselFiles.length; i++) {
                const file = heroCarouselFiles[i];
                const ext = getExtensionFromMime(file.mimetype);
                const key = `brand-page-images/${brandSlug}_hero_${timestamp}_${i + 1}.${ext}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                file.buffer = null;

                updateData.heroCarouselImages.push(`${brandSlug}_hero_${timestamp}_${i + 1}.${ext}`);
            }
        }

        // 3. Handle Categories with Images
        const processedCategories = [];
        const newCategoryImages = req.files?.categoryImages || [];

        for (let i = 0; i < categoriesArray.length; i++) {
            const categoryData = categoriesArray[i];

            // Check if this category is marked for image removal
            if (removedCategoryIndicesArray.includes(i)) {
                // Delete image from S3 if it exists
                if (i < existingBrandPage.categories.length && existingBrandPage.categories[i]?.categoryImage) {
                    try {
                        const deleteCommand = new DeleteObjectCommand({
                            Bucket: process.env.S3_BUCKET_NAME,
                            Key: `brand-page-images/${existingBrandPage.categories[i].categoryImage}`
                        });
                        await s3.send(deleteCommand);
                    } catch (deleteError) {
                        console.error("Error deleting category image:", deleteError);
                    }
                }
                // Add category without image
                processedCategories.push({
                    categoryTitle: categoryData.categoryTitle || '',
                    categoryUrl: categoryData.categoryUrl || '',
                    categoryImage: ''
                });
            }
            // Check if this category needs image replacement
            else if (replacedCategoryIndicesArray.includes(i) && i < newCategoryImages.length) {
                const file = newCategoryImages[i];
                const ext = getExtensionFromMime(file.mimetype);
                const key = `brand-page-images/${brandSlug}_category_${timestamp}_${i + 1}.${ext}`;

                // Delete old image if exists
                if (i < existingBrandPage.categories.length && existingBrandPage.categories[i]?.categoryImage) {
                    try {
                        const deleteCommand = new DeleteObjectCommand({
                            Bucket: process.env.S3_BUCKET_NAME,
                            Key: `brand-page-images/${existingBrandPage.categories[i].categoryImage}`
                        });
                        await s3.send(deleteCommand);
                    } catch (deleteError) {
                        console.error("Error deleting old category image:", deleteError);
                    }
                }

                // Upload new image
                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });
                await s3.send(command);
                file.buffer = null;

                processedCategories.push({
                    categoryTitle: categoryData.categoryTitle || '',
                    categoryUrl: categoryData.categoryUrl || '',
                    categoryImage: `${brandSlug}_category_${timestamp}_${i + 1}.${ext}`
                });
            }
            // Keep existing image (if any)
            else if (i < existingBrandPage.categories.length) {
                processedCategories.push({
                    categoryTitle: categoryData.categoryTitle || '',
                    categoryUrl: categoryData.categoryUrl || '',
                    categoryImage: existingBrandPage.categories[i].categoryImage || ''
                });
            }
            // New category without image
            else {
                processedCategories.push({
                    categoryTitle: categoryData.categoryTitle || '',
                    categoryUrl: categoryData.categoryUrl || '',
                    categoryImage: ''
                });
            }
        }

        updateData.categories = processedCategories;

        // 4. Handle Brands with Images
        const processedBrands = [];
        const newBrandLogos = req.files?.brandLogos || [];

        for (let i = 0; i < brandsArray.length; i++) {
            const brandData = brandsArray[i];

            // Check if this brand is marked for image removal
            if (removedBrandLogoIndicesArray.includes(i)) {
                // Delete image from S3 if it exists
                if (i < existingBrandPage.brands.length && existingBrandPage.brands[i]?.brandImage) {
                    try {
                        const deleteCommand = new DeleteObjectCommand({
                            Bucket: process.env.S3_BUCKET_NAME,
                            Key: `brand-page-images/${existingBrandPage.brands[i].brandImage}`
                        });
                        await s3.send(deleteCommand);
                    } catch (deleteError) {
                        console.error("Error deleting brand logo:", deleteError);
                    }
                }
                // Add brand without image
                processedBrands.push({
                    brandUrl: brandData.brandUrl || '',
                    brandImage: ''
                });
            }
            // Check if this brand needs image replacement
            else if (replacedBrandLogoIndicesArray.includes(i) && i < newBrandLogos.length) {
                const file = newBrandLogos[i];
                const ext = getExtensionFromMime(file.mimetype);
                const key = `brand-page-images/${brandSlug}_brandlogo_${timestamp}_${i + 1}.${ext}`;

                // Delete old image if exists
                if (i < existingBrandPage.brands.length && existingBrandPage.brands[i]?.brandImage) {
                    try {
                        const deleteCommand = new DeleteObjectCommand({
                            Bucket: process.env.S3_BUCKET_NAME,
                            Key: `brand-page-images/${existingBrandPage.brands[i].brandImage}`
                        });
                        await s3.send(deleteCommand);
                    } catch (deleteError) {
                        console.error("Error deleting old brand logo:", deleteError);
                    }
                }

                // Upload new image
                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });
                await s3.send(command);
                file.buffer = null;

                processedBrands.push({
                    brandUrl: brandData.brandUrl || '',
                    brandImage: `${brandSlug}_brandlogo_${timestamp}_${i + 1}.${ext}`
                });
            }
            // Keep existing image (if any)
            else if (i < existingBrandPage.brands.length) {
                processedBrands.push({
                    brandUrl: brandData.brandUrl || '',
                    brandImage: existingBrandPage.brands[i].brandImage || ''
                });
            }
            // New brand without image
            else {
                processedBrands.push({
                    brandUrl: brandData.brandUrl || '',
                    brandImage: ''
                });
            }
        }

        updateData.brands = processedBrands;

        // 5. Handle Carousel Images (Trusted By Section)
        // Remove images marked for deletion
        updateData.carouselImages = updateData.carouselImages.filter((_, index) =>
            !removedCarouselIndicesArray.includes(index)
        );

        // Delete removed images from S3
        for (const index of removedCarouselIndicesArray) {
            if (existingBrandPage.carouselImages[index]) {
                try {
                    const deleteCommand = new DeleteObjectCommand({
                        Bucket: process.env.S3_BUCKET_NAME,
                        Key: `brand-page-images/${existingBrandPage.carouselImages[index]}`
                    });
                    await s3.send(deleteCommand);
                } catch (deleteError) {
                    console.error("Error deleting carousel image:", deleteError);
                }
            }
        }

        // Add new carousel images
        if (req.files?.carouselImages?.length > 0) {
            const carouselImageFiles = req.files.carouselImages;

            for (let i = 0; i < carouselImageFiles.length; i++) {
                const file = carouselImageFiles[i];
                const ext = getExtensionFromMime(file.mimetype);
                const key = `brand-page-images/${brandSlug}_carousel_${timestamp}_${i + 1}.${ext}`;

                const command = new PutObjectCommand({
                    Bucket: process.env.S3_BUCKET_NAME,
                    Key: key,
                    Body: file.buffer,
                    ContentType: file.mimetype,
                });

                await s3.send(command);
                file.buffer = null;

                updateData.carouselImages.push(`${brandSlug}_carousel_${timestamp}_${i + 1}.${ext}`);
            }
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

        // Add S3 URLs to the response
        const brandPageWithUrls = await addS3UrlsToBrandPage(brandPage);

        return res.json(new ApiResponse(200, brandPageWithUrls, "BrandPage updated successfully"));
    } catch (error) {
        console.error("Error updating brand page:", error);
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

        const brandPageWithUrls = await addS3UrlsToBrandPage(brandPage);

        return res.json(new ApiResponse(200, brandPageWithUrls, "BrandPage retrieved successfully"));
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
    getBrandPageByBrandSlug,
}