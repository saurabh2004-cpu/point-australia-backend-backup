import Brand from "../models/brand.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import fs from "fs";
import xlsx from "xlsx";
import slugify from "slugify";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import { getExtensionFromMime } from "../utils/helper.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { s3 } from '../app.js';
import { th } from "date-fns/locale";


//  Create a new brand
export const createBrand = async (req, res) => {
    try {
        const { name, slug } = req.body;


        if (!name || !slug) {
            return res.json(new ApiResponse(400, null, "All fields are required"));
        }



        // check if brand already exists
        const existing = await Brand.findOne({ slug });
        if (existing) {
            return res.json(new ApiResponse(400, null, "Brand already exists"));
        }

        const brand = new Brand({
            name,
            slug,
        });
        await brand.save();

        res.json(new ApiResponse(200, brand, "Brand created successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// ✅ Get all brands (with categories populated)
export const getBrands = async (req, res) => {

    // await Brand.deleteMany({});
    // return res.json(new ApiResponse(200, null, "Brands deleted successfully"));

    try {
        const brands = await Brand.find().sort({ createdAt: -1 });

        if (!brands || brands.length === 0) {
            return res.json(new ApiResponse(404, null, "Brands not found"));
        }

        res.json(new ApiResponse(200, brands, "Brands fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// ✅ Get single brand by ID
export const getBrandById = async (req, res) => {
    try {
        const brand = await Brand.findById(req.params.id)

        if (!brand) {
            return res.json(new ApiResponse(404, null, "Brand not found"));
        }

        res.json(new ApiResponse(200, brand, "Brand fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

//  Update brand
export const updateBrand = async (req, res) => {
    try {
        const { name, slug } = req.body;

        if (!name || !slug) {
            return res.json(new ApiResponse(400, null, "All fields are required"));
        }

        // Get existing brand first
        const existingBrand = await Brand.findById(req.params.id);
        if (!existingBrand) {
            return res.json(new ApiResponse(404, null, "Brand not found"));
        }


        const brand = await Brand.findByIdAndUpdate(
            req.params.id,
            {
                name,
                slug,
            },
            { new: true, runValidators: true }
        );

        if (!brand) {
            throw new ApiError(404, "Error while updating brand");
        }

        res.json(new ApiResponse(200, brand, "Brand updated successfully"));
    } catch (err) {
        console.error("Update brand error:", err);
        throw new ApiError(500, err.message);
    }
};

// ✅ Delete brand
export const deleteBrand = async (req, res) => {
    try {
        const brand = await Brand.findByIdAndDelete(req.params.id);

        if (!brand) {
            throw new ApiError(404, "Brand not found");
        }

        res.json(new ApiResponse(200, brand, "Brand deleted successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};


export const importCommerceCategories = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const importStats = {
            totalRows: 0,
            processed: 0,
            brandsCreated: 0,
            categoriesCreated: 0,
            subCategoriesCreated: 0,
            skipped: 0,
            errors: 0,
            errorDetails: []
        };

        // Read the Excel file
        const workbook = xlsx.readFile(file.path);
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];

        // Convert to JSON with proper headers
        const data = xlsx.utils.sheet_to_json(worksheet, {
            header: ['brandName', 'categoryName', 'subCategoryName']
        });

        // Skip the header row
        const rows = data.slice(1);

        // Use Maps to track processed combinations
        const processedBrands = new Map();
        const processedCategories = new Map();
        const processedSubCategories = new Map();

        // Process each row
        for (const [index, row] of rows.entries()) {
            try {
                importStats.totalRows++;

                const brandName = row.brandName?.toString().trim();
                const categoryName = row.categoryName?.toString().trim();
                const subCategoryName = row.subCategoryName?.toString().trim();

                // Skip empty rows or header rows
                if (!brandName || !categoryName ||
                    brandName === 'Commerce Category - Level 1' ||
                    categoryName === 'Commerce Category - Level 2' ||
                    subCategoryName === 'Commerce Category - Level 3') {
                    importStats.skipped++;
                    continue;
                }

                console.log(`Processing: ${brandName} > ${categoryName} > ${subCategoryName || 'N/A'}`);

                // --- PROCESS BRAND ---
                let brandDoc = null;
                if (brandName) {
                    const brandKey = brandName.toLowerCase();

                    // Check cache first
                    if (processedBrands.has(brandKey)) {
                        brandDoc = processedBrands.get(brandKey);
                        console.log(`✓ Using cached brand: ${brandName}`);
                    } else {
                        const brandSlug = slugify(brandName, { lower: true, strict: true });

                        // Find or create brand
                        brandDoc = await Brand.findOne({
                            $or: [
                                { name: { $regex: new RegExp(`^${brandName}$`, "i") } },
                                { slug: brandSlug }
                            ]
                        });

                        if (!brandDoc) {
                            brandDoc = await Brand.create({
                                name: brandName,
                                slug: brandSlug
                            });
                            importStats.brandsCreated++;
                            console.log(`✓ Created brand: ${brandName}`);
                        } else {
                            console.log(`✓ Found existing brand: ${brandName}`);
                        }

                        // Cache the brand
                        processedBrands.set(brandKey, brandDoc);
                    }
                }

                // --- PROCESS CATEGORY ---
                let categoryDoc = null;
                if (categoryName && brandDoc) {
                    const categoryKey = `${brandDoc._id}-${categoryName.toLowerCase()}`;

                    // Check if we've already processed this category in this import session
                    if (processedCategories.has(categoryKey)) {
                        categoryDoc = processedCategories.get(categoryKey);
                        console.log(`✓ Using cached category: ${categoryName}`);
                    } else {
                        // CORRECTED: Category slug should be brand-name/category-name
                        const categorySlug = `${brandDoc.slug}/${slugify(categoryName, { lower: true, strict: true })}`;

                        // Find existing category with proper brand reference
                        categoryDoc = await Category.findOne({
                            $and: [
                                { name: { $regex: new RegExp(`^${categoryName}$`, "i") } },
                                { brand: brandDoc._id }
                            ]
                        });

                        if (!categoryDoc) {
                            categoryDoc = await Category.create({
                                name: categoryName,
                                brand: brandDoc._id,
                                slug: categorySlug
                            });
                            importStats.categoriesCreated++;
                            console.log(`✓ Created category: ${categoryName} for brand: ${brandName}`);
                        } else {
                            console.log(`✓ Found existing category: ${categoryName}`);
                        }

                        // Cache the category for this import session
                        processedCategories.set(categoryKey, categoryDoc);
                    }
                }

                // --- PROCESS SUBCATEGORY ---
                if (subCategoryName && categoryDoc && brandDoc) {
                    const subCategoryKey = `${categoryDoc._id}-${subCategoryName.toLowerCase()}`;

                    // Check cache first
                    if (processedSubCategories.has(subCategoryKey)) {
                        console.log(`✓ Using cached subcategory: ${subCategoryName}`);
                    } else {
                        // CORRECTED: Subcategory slug should be brand-name/category-name/sub-category-name
                        const subCategorySlug = `${categoryDoc.slug}/${slugify(subCategoryName, { lower: true, strict: true })}`;

                        // Find existing subcategory with proper category reference
                        const existingSubCategory = await SubCategory.findOne({
                            $and: [
                                { name: { $regex: new RegExp(`^${subCategoryName}$`, "i") } },
                                { category: categoryDoc._id }
                            ]
                        });

                        if (!existingSubCategory) {
                            await SubCategory.create({
                                name: subCategoryName,
                                category: categoryDoc._id, // This ensures parent category assignment
                                slug: subCategorySlug
                            });
                            importStats.subCategoriesCreated++;
                            console.log(`✓ Created subcategory: ${subCategoryName} for category: ${categoryName}`);

                            // Cache the subcategory
                            processedSubCategories.set(subCategoryKey, true);
                        } else {
                            console.log(`✓ Subcategory already exists: ${subCategoryName}`);
                        }
                    }
                }

                importStats.processed++;

            } catch (error) {
                console.error(`❌ Error in row ${index + 2}:`, error.message);
                importStats.errors++;
                importStats.errorDetails.push({
                    row: index + 2,
                    brand: row.brandName,
                    category: row.categoryName,
                    subCategory: row.subCategoryName,
                    error: error.message
                });
            }
        }

        // Clean up uploaded file
        fs.unlinkSync(file.path);

        console.log("=== COMMERCE CATEGORIES IMPORT FINISHED ===");
        console.log("Import Statistics:", importStats);

        res.status(200).json(
            new ApiResponse(
                200,
                { importStats },
                "Commerce categories import completed successfully"
            )
        );

    } catch (error) {
        // Clean up uploaded file in case of error
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        throw new ApiError(error.statusCode || 500, error.message || "Import failed");
    }
};

// Optional: Get import template
export const getCommerceCategoriesTemplate = async (req, res) => {
    try {
        const templateData = [
            {
                'brandName': 'Point Accessories',
                'categoryName': 'Hair Claw',
                'subCategoryName': 'Mini Hair Claws'
            },
            {
                'brandName': 'Point Accessories',
                'categoryName': 'Hair Claw',
                'subCategoryName': 'Small Hair Claws'
            }
        ];

        const workbook = xlsx.utils.book_new();
        const worksheet = xlsx.utils.json_to_sheet(templateData);

        xlsx.utils.book_append_sheet(workbook, worksheet, 'Template');

        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename=commerce-categories-template.xlsx');

        const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        res.send(buffer);

    } catch (error) {
        throw new ApiError(500, error.message || "Failed to generate template");
    }
};


export const getBrandBySlug = async (req, res) => {
    const slug = req.params.slug;
    try {
        const brand = await Brand.findOne({ slug: slug });
        if (!brand) {
            throw new ApiError(404, "Brand not found");
        }
        res.status(200).json(new ApiResponse(200, brand, "Brand retrieved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

export const getNavigationDataAggregation = async (req, res) => {
    try {
        const brands = await Brand.aggregate([
            {
                $lookup: {
                    from: "categories",
                    localField: "_id",
                    foreignField: "brand",
                    as: "categories",
                    pipeline: [
                        {
                            $lookup: {
                                from: "subcategories",
                                localField: "_id",
                                foreignField: "category",
                                as: "subcategories",
                                pipeline: [
                                    {
                                        $lookup: {
                                            from: "subcategorytwos",
                                            localField: "_id",
                                            foreignField: "subCategory",
                                            as: "subcategoriesTwo"
                                        }
                                    },
                                    {
                                        $project: {
                                            _id: 0,
                                            id: "$_id",
                                            label: "$name",
                                            slug: 1,
                                            link: { $concat: ["/", "$slug"] },
                                            subcategoriesTwo: {
                                                $map: {
                                                    input: "$subcategoriesTwo",
                                                    as: "subTwo",
                                                    in: {
                                                        id: "$$subTwo._id",
                                                        label: "$$subTwo.name",
                                                        slug: "$$subTwo.slug",
                                                        link: { $concat: ["/", "$$subTwo.slug"] }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                ]
                            }
                        },
                        {
                            $addFields: {
                                // Calculate column based on position in array
                                column: { $add: [{ $mod: [{ $indexOfArray: ["$categories", "$$ROOT"] }, 5] }, 1] }
                            }
                        },
                        {
                            $project: {
                                _id: 0,
                                id: "$_id",
                                label: "$name",
                                slug: 1,
                                link: { $concat: ["/", "$slug"] },
                                column: 1,
                                subcategories: 1
                            }
                        }
                    ]
                }
            },
            {
                $project: {
                    _id: 1,
                    name: 1,
                    slug: 1,
                    categories: 1
                }
            }
        ]);

        // Transform to match frontend structure
        const navigationItems = [
            { label: "HOME", index: 0, link: '/' }
        ];

        brands.forEach((brand, idx) => {
            navigationItems.push({
                label: brand.name.toUpperCase(),
                index: idx + 1,
                brandId: brand._id,
                brandSlug: brand.slug,
                brandRoute: `/brand/${brand.slug}`,
                hasDropdown: true,
                categories: brand.categories.map(cat => ({
                    ...cat,
                    brandId: brand._id,
                    brandSlug: brand.slug,
                    subcategories: cat.subcategories?.map(sub => ({
                        ...sub,
                        brandId: brand._id,
                        brandSlug: brand.slug
                    }))
                }))
            });
        });

        res.status(200).json({
            statusCode: 200,
            message: "Navigation data fetched successfully",
            data: navigationItems,
            brands: brands // Keep brands separate for other uses
        });
    } catch (error) {
        console.error("Error fetching navigation data:", error);
        res.status(500).json({
            statusCode: 500,
            message: "Error fetching navigation data",
            error: error.message
        });
    }
};

