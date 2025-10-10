import Brand from "../models/brand.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import fs from "fs";
import xlsx from "xlsx";
import slugify from "slugify";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";


//  Create a new brand
export const createBrand = async (req, res) => {
    try {
        const { name, slug } = req.body;

        if (!name || !slug) {
            return res.json(new ApiResponse(400, null, "All fields are required"));
        }

        const brandImg = req.file;

        if (!brandImg) {
            return res.json(new ApiResponse(400, null, "Brand image is required"));
        }

        // check if brand already exists
        const existing = await Brand.findOne({ slug });
        if (existing) {
            return res.json(new ApiResponse(400, null, "Brand already exists"));
        }

        const brand = new Brand({ name, slug });
        await brand.save();

        res.json(new ApiResponse(200, brand, "Brand created successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// ✅ Get all brands (with categories populated)
export const getBrands = async (req, res) => {
    try {
        const brands = await Brand.find()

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

        const brandImg = req.file;

        if (!brandImg) {
            return res.json(new ApiResponse(400, null, "Brand image is required"));
        }

        const brand = await Brand.findByIdAndUpdate(
            req.params.id,
            { name, slug },
            { new: true, runValidators: true }
        );

        if (!brand) {
            throw new ApiError(404, "Error while updating brand");
        }

        res.json(new ApiResponse(200, brand, "Brand updated successfully"));
    } catch (err) {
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

// export const importCommerceCategories = async (req, res) => {
//     const file = req.file;

//     if (!file) {
//         throw new ApiError(400, "No file uploaded");
//     }

//     try {
//         const importStats = {
//             totalRows: 0,
//             processed: 0,
//             brandsCreated: 0,
//             categoriesCreated: 0,
//             subCategoriesCreated: 0,
//             skipped: 0,
//             errors: 0,
//             errorDetails: []
//         };

//         // Read the Excel file
//         const workbook = xlsx.readFile(file.path);
//         const sheetName = workbook.SheetNames[0];
//         const worksheet = workbook.Sheets[sheetName];

//         // Convert to JSON
//         const data = xlsx.utils.sheet_to_json(worksheet, {
//             header: ['brandName', 'categoryName', 'subCategoryName']
//         });

//         // Skip the header row
//         const rows = data.slice(1);

//         // Process each row
//         for (const [index, row] of rows.entries()) {
//             try {
//                 importStats.totalRows++;

//                 const brandName = row.brandName;
//                 const categoryName = row.categoryName;
//                 const subCategoryName = row.subCategoryName;

//                 // Skip empty rows or header rows
//                 if (!brandName || !categoryName ||
//                     brandName === 'Commerce Category - Level 1' ||
//                     categoryName === 'Commerce Category - Level 2' ||
//                     subCategoryName === 'Commerce Category - Level 3') {
//                     importStats.skipped++;
//                     continue;
//                 }

//                 console.log(`Processing: ${brandName} > ${categoryName} > ${subCategoryName || 'N/A'}`);

//                 // --- PROCESS BRAND ---
//                 let brandDoc = null;
//                 if (brandName) {
//                     const brandSlug = slugify(brandName, { lower: true, strict: true });
//                     brandDoc = await Brand.findOne({
//                         name: { $regex: new RegExp(`^${brandName}$`, "i") }
//                     });

//                     if (!brandDoc) {
//                         brandDoc = await Brand.create({
//                             name: brandName.trim(),
//                             slug: brandSlug
//                         });
//                         importStats.brandsCreated++;
//                         console.log(`✓ Created brand: ${brandName}`);
//                     }
//                 }

//                 // --- PROCESS CATEGORY ---
//                 let categoryDoc = null;
//                 if (categoryName && brandDoc) {
//                     const categorySlug = `${brandDoc.slug}/${slugify(categoryName, { lower: true, strict: true })}`;

//                     categoryDoc = await Category.findOne({
//                         name: { $regex: new RegExp(`^${categoryName}$`, "i") },
//                         brand: brandDoc._id
//                     });

//                     if (!categoryDoc) {
//                         categoryDoc = await Category.create({
//                             name: categoryName.trim(),
//                             brand: brandDoc._id,
//                             slug: categorySlug
//                         });
//                         importStats.categoriesCreated++;
//                         console.log(`✓ Created category: ${categoryName}`);
//                     }
//                 }

//                 // --- PROCESS SUBCATEGORY ---
//                 if (subCategoryName && categoryDoc && brandDoc) {
//                     const subCategorySlug = `${categoryDoc.slug}/${slugify(subCategoryName, { lower: true, strict: true })}`;

//                     const existingSubCategory = await SubCategory.findOne({
//                         name: { $regex: new RegExp(`^${subCategoryName}$`, "i") },
//                         category: categoryDoc._id
//                     });

//                     if (!existingSubCategory) {
//                         await SubCategory.create({
//                             name: subCategoryName.trim(),
//                             category: categoryDoc._id,
//                             slug: subCategorySlug
//                         });
//                         importStats.subCategoriesCreated++;
//                         console.log(`✓ Created subcategory: ${subCategoryName}`);
//                     }
//                 }

//                 importStats.processed++;

//             } catch (error) {
//                 console.error(`❌ Error in row ${index + 2}:`, error.message);
//                 importStats.errors++;
//                 importStats.errorDetails.push({
//                     row: index + 2,
//                     brand: row.brandName,
//                     category: row.categoryName,
//                     subCategory: row.subCategoryName,
//                     error: error.message
//                 });
//             }
//         }

//         // Clean up uploaded file
//         fs.unlinkSync(file.path);

//         console.log("=== COMMERCE CATEGORIES IMPORT FINISHED ===", importStats);
//         res.status(200).json(new ApiResponse(200, { importStats }, "Commerce categories import completed"));

//     } catch (error) {
//         // Clean up uploaded file in case of error
//         if (file && fs.existsSync(file.path)) {
//             fs.unlinkSync(file.path);
//         }
//         throw new ApiError(error.statusCode || 500, error.message);
//     }
// };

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

        // Use a Map to track processed brand-category combinations
        const processedCategories = new Map();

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
                    const brandSlug = slugify(brandName, { lower: true, strict: true });
                    brandDoc = await Brand.findOne({
                        name: { $regex: new RegExp(`^${brandName}$`, "i") }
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
                }

                // --- PROCESS CATEGORY ---
                let categoryDoc = null;
                if (categoryName && brandDoc) {
                    const categoryKey = `${brandDoc._id}-${categoryName}`;

                    // Check if we've already processed this category in this import session
                    if (processedCategories.has(categoryKey)) {
                        categoryDoc = processedCategories.get(categoryKey);
                        console.log(`✓ Using cached category: ${categoryName}`);
                    } else {
                        // CORRECTED: Category slug should be brand-name/category-name
                        const categorySlug = `${brandDoc.slug}/${slugify(categoryName, { lower: true, strict: true })}`;

                        // Find existing category with proper brand reference
                        categoryDoc = await Category.findOne({
                            name: { $regex: new RegExp(`^${categoryName}$`, "i") },
                            brand: brandDoc._id  // This is crucial - link to brand
                        });

                        if (!categoryDoc) {
                            categoryDoc = await Category.create({
                                name: categoryName,
                                brand: brandDoc._id,  // Ensure brand is referenced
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
                    // CORRECTED: Subcategory slug should be brand-name/category-name/sub-category-name
                    const subCategorySlug = `${categoryDoc.slug}/${slugify(subCategoryName, { lower: true, strict: true })}`;

                    const existingSubCategory = await SubCategory.findOne({
                        name: { $regex: new RegExp(`^${subCategoryName}$`, "i") },
                        category: categoryDoc._id
                    });

                    if (!existingSubCategory) {
                        await SubCategory.create({
                            name: subCategoryName,
                            category: categoryDoc._id,
                            slug: subCategorySlug
                        });
                        importStats.subCategoriesCreated++;
                        console.log(`✓ Created subcategory: ${subCategoryName}`);
                    } else {
                        console.log(`✓ Subcategory already exists: ${subCategoryName}`);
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




export default {
    createBrand,
    getBrands,
    getBrandById,
    updateBrand,
    deleteBrand,
    importCommerceCategories
};