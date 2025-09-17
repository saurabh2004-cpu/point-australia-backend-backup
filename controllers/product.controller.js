// controllers/productController.js
import Product from "../models/products.schema.js";
import PricingGroups from "../models/pricingGroups.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import PacksType from "../models/packsTypes.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import csv from "csv-parser";
import fs from "fs";
import mongoose from "mongoose";
import XLSX from "xlsx";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";

// Create a new product
const createProduct = async (req, res) => {
    try {
        const {
            // internalId,
            sku,
            ProductName,
            eachPrice,
            stockLevel,
            typesOfPacks,
            pricingGroup,
            commerceCategoriesOne,
            commerceCategoriesTwo,
            commerceCategoriesThree,
            commerceCategoriesFour,
            storeDescription,
            pageTitle,
            eachBarcodes,
            packBarcodes
        } = req.body;


        console.log("Creating product:", req.body);

        // Validate required fields
        if (!sku || !ProductName || eachPrice === undefined || !pricingGroup) {
            throw new ApiError(400, "SKU, Product Name, Each Price, and Pricing Group are required");
        }

        // Check if product with same SKU already exists
        const existingProduct = await Product.findOne({
            sku: sku.toUpperCase()?.trim()
        });

        if (existingProduct) {
            throw new ApiError(400, "Product with this SKU already exists");
        }

        // Validate referenced documents exist
        const pricingGroupExists = await PricingGroups.findById(pricingGroup);
        if (!pricingGroupExists) {
            throw new ApiError(400, "Pricing Group not found");
        }

        if (commerceCategoriesOne) {
            const brandExists = await Brand.findById(commerceCategoriesOne);
            if (!brandExists) {
                throw new ApiError(400, "Brand not found");
            }
        }

        if (commerceCategoriesTwo) {
            const categoryExists = await Category.findById(commerceCategoriesTwo);
            if (!categoryExists) {
                throw new ApiError(400, "Category not found");
            }
        }

        if (commerceCategoriesThree) {
            const subCategoryExists = await SubCategory.findById(commerceCategoriesThree);
            if (!subCategoryExists) {
                throw new ApiError(400, "Sub Category not found");
            }
        }

        if (commerceCategoriesFour) {
            const subCategoryTwoExists = await SubCategoryTwo.findById(commerceCategoriesFour);
            if (!subCategoryTwoExists) {
                throw new ApiError(400, "Sub Category not found");
            }
        }

        let packTypesObjects = [];
        if (typesOfPacks) {
            for (const pack of typesOfPacks) {
                const objectId = mongoose.Types.ObjectId.isValid(pack) ? pack : null;
                const packsTypeExists = await PacksType.findById(objectId);
                if (!packsTypeExists) {
                    throw new ApiError(400, "Packs Type not found");
                }
                packTypesObjects.push(packsTypeExists._id);
            }
        }

        console.log("Pack Types Objects:", packTypesObjects);

        // Create new product
        const product = await Product.create({
            sku: sku.toUpperCase().trim(),
            ProductName: ProductName.trim(),
            eachPrice: parseFloat(eachPrice),
            stockLevel: parseInt(stockLevel) || 0,
            typesOfPacks: packTypesObjects,
            pricingGroup: pricingGroup,
            commerceCategoriesOne: commerceCategoriesOne,
            commerceCategoriesTwo: commerceCategoriesTwo,
            commerceCategoriesThree: commerceCategoriesThree,
            commerceCategoriesFour: commerceCategoriesFour,
            storeDescription: storeDescription?.trim(),
            pageTitle: pageTitle?.trim(),
            eachBarcodes: eachBarcodes?.trim(),
            packBarcodes: packBarcodes?.trim()
        });

        // Populate references for response
        await product.populate([
            { path: 'pricingGroup' },
            { path: 'commerceCategoriesOne' },
            { path: 'commerceCategoriesTwo' },
            { path: 'commerceCategoriesThree' },
            { path: 'typesOfPacks' }
        ]);

        res.status(201).json(
            new ApiResponse(200, product, "Product created successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get all products with pagination and filtering
const getAllProducts = async (req, res) => {

    const p = await Product.find({}).populate([
        { path: 'pricingGroup' },
        { path: 'commerceCategoriesOne' },
        { path: 'commerceCategoriesTwo' },
        { path: 'commerceCategoriesThree' },
        { path: 'typesOfPacks' }
    ]);
    return res.status(200).json(new ApiResponse(200, p, "Products fetched successfully"));
    try {
        const {
            page = 1,
            limit = 10,
            search,
            sku,
            pricingGroup,
            brand,
            category,
            subCategory,
            inactive,
            sortBy = 'ProductName',
            sortOrder = 'asc'
        } = req.query;

        const filter = {};

        // Search filter
        if (search) {
            filter.$or = [
                { ProductName: { $regex: search, $options: 'i' } },
                { storeDescription: { $regex: search, $options: 'i' } },
                { sku: { $regex: search, $options: 'i' } }
            ];
        }

        // SKU filter
        if (sku) {
            filter.sku = { $regex: sku, $options: 'i' };
        }

        // Pricing group filter
        if (pricingGroup) {
            filter.pricingGroup = new mongoose.Types.ObjectId(pricingGroup);
        }

        // Brand filter
        if (brand) {
            filter.commerceCategoriesOne = new mongoose.Types.ObjectId(brand);
        }

        // Category filter
        if (category) {
            filter.commerceCategoriesTwo = new mongoose.Types.ObjectId(category);
        }

        // Sub Category filter
        if (subCategory) {
            filter.commerceCategoriesThree = new mongoose.Types.ObjectId(subCategory);
        }

        // Inactive filter
        if (inactive !== undefined) {
            filter.inactive = inactive === 'true';
        }

        // Build aggregation pipeline
        const aggregate = Product.aggregate([
            { $match: filter },

            // PricingGroup
            {
                $lookup: {
                    from: "pricinggroups",
                    localField: "pricingGroup",
                    foreignField: "_id",
                    as: "pricingGroup"
                }
            },
            { $unwind: { path: "$pricingGroup", preserveNullAndEmptyArrays: true } },

            // Brand
            {
                $lookup: {
                    from: "brands",
                    localField: "commerceCategoriesOne",
                    foreignField: "_id",
                    as: "commerceCategoriesOne"
                }
            },
            { $unwind: { path: "$commerceCategoriesOne", preserveNullAndEmptyArrays: true } },

            // Category
            {
                $lookup: {
                    from: "categories",
                    localField: "commerceCategoriesTwo",
                    foreignField: "_id",
                    as: "commerceCategoriesTwo"
                }
            },
            { $unwind: { path: "$commerceCategoriesTwo", preserveNullAndEmptyArrays: true } },

            // SubCategory
            {
                $lookup: {
                    from: "subcategories",
                    localField: "commerceCategoriesThree",
                    foreignField: "_id",
                    as: "commerceCategoriesThree"
                }
            },
            { $unwind: { path: "$commerceCategoriesThree", preserveNullAndEmptyArrays: true } },

            // TypesOfPacks
            {
                $lookup: {
                    from: "packstypes",
                    localField: "typesOfPacks",
                    foreignField: "_id",
                    as: "typesOfPacks"
                }
            },
            { $unwind: { path: "$typesOfPacks", preserveNullAndEmptyArrays: true } },

            // Sorting
            { $sort: { [sortBy]: sortOrder === 'desc' ? -1 : 1 } }
        ]);

        // Pagination options
        const options = {
            page: parseInt(page),
            limit: parseInt(limit)
        };

        const products = await Product.aggregatePaginate(aggregate);

        res.status(200).json(
            new ApiResponse(200, products, "Products retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};


// Get product by ID
const getProductById = async (req, res) => {
    try {
        const { id } = req.params;

        const product = await Product.findById(id)
            .populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('typesOfPacks', 'name');

        if (!product) {
            throw new ApiError(404, "Product not found");
        }

        res.status(200).json(
            new ApiResponse(200, product, "Product retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get product by SKU
const getProductBySku = async (req, res) => {
    try {
        const { sku } = req.params;

        const product = await Product.findOne({ sku: sku.toUpperCase() })
            .populate('pricingGroup', 'name slug')
            .populate('commerceCategoriesOne', 'name slug')
            .populate('commerceCategoriesTwo', 'name slug')
            .populate('commerceCategoriesThree', 'name slug')
            .populate('typesOfPacks', 'name');

        if (!product) {
            throw new ApiError(404, "Product not found");
        }

        res.status(200).json(
            new ApiResponse(200, product, "Product retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Update product
const updateProduct = async (req, res) => {
    try {
        const { id } = req.params;
        const updateData = req.body;

        // Find product
        const product = await Product.findById(id);
        if (!product) {
            throw new ApiError(404, "Product not found");
        }

        // Check for duplicate SKU if SKU is being updated
        if (updateData.sku && updateData.sku !== product.sku) {
            const existingProduct = await Product.findOne({
                sku: updateData.sku.toUpperCase().trim(),
                _id: { $ne: id }
            });

            if (existingProduct) {
                throw new ApiError(400, "Product with this SKU already exists");
            }
        }

        // Validate referenced documents exist if being updated
        if (updateData.pricingGroup) {
            const pricingGroupExists = await PricingGroups.findById(updateData.pricingGroup);
            if (!pricingGroupExists) {
                throw new ApiError(400, "Pricing Group not found");
            }
        }

        if (updateData.commerceCategoriesOne) {
            const brandExists = await Brand.findById(updateData.commerceCategoriesOne);
            if (!brandExists) {
                throw new ApiError(400, "Brand not found");
            }
        }

        if (updateData.commerceCategoriesTwo) {
            const categoryExists = await Category.findById(updateData.commerceCategoriesTwo);
            if (!categoryExists) {
                throw new ApiError(400, "Category not found");
            }
        }

        if (updateData.commerceCategoriesThree) {
            const subCategoryExists = await SubCategory.findById(updateData.commerceCategoriesThree);
            if (!subCategoryExists) {
                throw new ApiError(400, "Sub Category not found");
            }
        }

        if (updateData.typesOfPacks) {
            const packsTypeExists = await PacksType.findById(updateData.typesOfPacks);
            if (!packsTypeExists) {
                throw new ApiError(400, "Packs Type not found");
            }
        }

        // Clean and format update data
        if (updateData.sku) updateData.sku = updateData.sku.toUpperCase().trim();
        if (updateData.ProductName) updateData.ProductName = updateData.ProductName.trim();
        if (updateData.eachPrice) updateData.eachPrice = parseFloat(updateData.eachPrice);
        if (updateData.stockLevel) updateData.stockLevel = parseInt(updateData.stockLevel);

        // Handle array fields
        if (updateData.excludedUnitsOnStore && Array.isArray(updateData.excludedUnitsOnStore)) {
            updateData.excludedUnitsOnStore = updateData.excludedUnitsOnStore.map(u => u.trim());
        }
        if (updateData.eachBarcodes && Array.isArray(updateData.eachBarcodes)) {
            updateData.eachBarcodes = updateData.eachBarcodes.map(b => b.trim());
        }
        if (updateData.packBarcodes && Array.isArray(updateData.packBarcodes)) {
            updateData.packBarcodes = updateData.packBarcodes.map(b => b.trim());
        }

        const updatedProduct = await Product.findByIdAndUpdate(
            id,
            updateData,
            { new: true, runValidators: true }
        ).populate([
            { path: 'pricingGroup', select: 'name slug' },
            { path: 'commerceCategoriesOne', select: 'name slug' },
            { path: 'commerceCategoriesTwo', select: 'name slug' },
            { path: 'commerceCategoriesThree', select: 'name slug' },
            { path: 'typesOfPacks', select: 'name' }
        ]);

        res.status(200).json(
            new ApiResponse(200, updatedProduct, "Product updated successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Delete product
const deleteProduct = async (req, res) => {
    try {
        const { id } = req.params;

        const product = await Product.findByIdAndDelete(id);

        if (!product) {
            throw new ApiError(404, "Product not found");
        }

        res.status(200).json(
            new ApiResponse(200, null, "Product deleted successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getProductsPackTypes = async (req, res) => {

    try {
        const packTypes = await Product.findOne({ sku: req.params.sku })
            .populate('typesOfPacks');

        console.log("Pack types:", packTypes);

        if (!packTypes) {
            return res.json(new ApiResponse(400, null, "Product not found "))
        }


        res.status(200).json(new ApiResponse(200, packTypes.typesOfPacks, "Pack types retrieved successfully"));
    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const extractQuantityFromPackType = (packTypeString) => {
    if (!packTypeString) return 1;

    // Convert to lowercase for easier matching
    const lowerStr = packTypeString.toLowerCase().trim();

    // Remove common prefixes and clean the string
    const cleanStr = lowerStr.replace(/^(pack of |carton of |box of |case of )/i, '');

    // Extract number using regex
    const numberMatch = cleanStr.match(/(\d+)/);

    if (numberMatch) {
        return parseInt(numberMatch[1], 10);
    }

    // Default cases
    if (lowerStr.includes('each')) return 1;
    if (lowerStr.includes('dozen')) return 12;
    if (lowerStr.includes('pair')) return 2;

    return 1; // Default quantity
};

// Function to parse multiple pack types from comma-separated string
const parsePackTypes = async (typesOfPacksString) => {
    if (!typesOfPacksString) return [];

    const packTypes = [];
    const packStrings = typesOfPacksString.split(',').map(s => s.trim()).filter(s => s);

    for (const packString of packStrings) {
        if (!packString) continue;

        const quantity = extractQuantityFromPackType(packString);
        const cleanName = packString.trim();

        // Check if pack type already exists
        let packTypeDoc = await PacksType.findOne({
            name: { $regex: new RegExp(`^${cleanName}$`, "i") }
        });

        if (!packTypeDoc) {
            // Create new pack type
            packTypeDoc = await PacksType.create({
                name: cleanName,
                quantity: quantity
            });
            console.log(`Created new pack type: ${cleanName} (Quantity: ${quantity})`);
        } else if (packTypeDoc.quantity !== quantity) {
            // Update quantity if different
            packTypeDoc.quantity = quantity;
            await packTypeDoc.save();
            console.log(`Updated pack type quantity: ${cleanName} -> ${quantity}`);
        }

        packTypes.push(packTypeDoc._id);
    }

    return packTypes;
};

// Import products from CSV (Simplified version for reference structure)
const importProducts = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const results = [];
        const importStats = {
            totalRows: 0,
            processed: 0,
            created: 0,
            updated: 0,
            skipped: 0,
            errors: 0,
            errorDetails: []
        };

        // Read the CSV file manually to handle the specific format
        const fileContent = fs.readFileSync(file.path, 'utf8');
        const lines = fileContent.split('\n').filter(line => line.trim() !== '');

        // Skip the first two header rows
        const dataRows = lines.slice(2);

        for (const [index, row] of dataRows.entries()) {
            try {
                // Parse CSV row manually (since your CSV has quoted fields with commas)
                const columns = [];
                let currentColumn = '';
                let inQuotes = false;

                for (let i = 0; i < row.length; i++) {
                    const char = row[i];

                    if (char === '"') {
                        inQuotes = !inQuotes;
                    } else if (char === ',' && !inQuotes) {
                        columns.push(currentColumn.trim());
                        currentColumn = '';
                    } else {
                        currentColumn += char;
                    }
                }
                columns.push(currentColumn.trim());

                // Skip empty rows
                if (columns.length < 5 || !columns[1] || columns[1] === 'Name') {
                    continue;
                }

                // const internalId = columns[0];
                // const sku = columns[1];
                // const productName = columns[2];
                // const eachPrice = columns[3];
                // const type = columns[4];
                // const primaryUnitsType = columns[5];
                // const sellingUOMUnit = columns[6];
                // const stockLevel = columns[7];
                // const typesOfPacks = columns[8];
                // const excludedUnitsOnStore = columns[9];
                // const pricingGroupName = columns[10];
                // const displayInWebsite = columns[11];
                // const inactive = columns[12];
                // const commerceLevel1 = columns[13];
                // const commerceLevel2 = columns[14];
                // const commerceLevel3 = columns[15];
                // const storeDescription = columns[16];
                // const pageTitle = columns[17];
                // const eachBarcodes = columns[18];
                // const packBarcodes = columns[19];

                const internalId = columns[1];
                const sku = columns[2];
                const productName = columns[3];
                const eachPrice = columns[4];
                const type = columns[5];
                const primaryUnitsType = columns[6];
                const sellingUOMUnit = columns[7];
                const stockLevel = columns[8];
                const typesOfPacks = columns[9];
                const excludedUnitsOnStore = columns[10];
                const pricingGroupName = columns[11];
                const displayInWebsite = columns[12];
                const inactive = columns[13];
                const commerceLevel1 = columns[14];
                const commerceLevel2 = columns[15];
                const commerceLevel3 = columns[16];
                const storeDescription = columns[17];
                const pageTitle = columns[18];
                const eachBarcodes = columns[19];
                const packBarcodes = columns[20];
                importStats.totalRows++;

                // Skip empty rows
                if (!sku || !productName) {
                    console.log(`Skipping row ${index + 3} - missing SKU or product name`);
                    importStats.skipped++;
                    continue;
                }

                // Clean values
                const cleanSku = sku.trim().toUpperCase();
                const cleanProductName = productName.trim();
                const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
                const cleanStockLevel = parseInt(stockLevel) || 0;
                const cleanInactive = inactive?.toLowerCase() === "yes";
                const cleanDisplayInWebsite = displayInWebsite?.toLowerCase() === "yes";

                console.log(`Processing: ${cleanSku} - ${cleanProductName}`);

                // --- FIND OR CREATE REFERENCES ---

                // Pricing group
                let pricingGroupDoc = null;
                if (pricingGroupName) {
                    pricingGroupDoc = await PricingGroups.findOne({
                        name: { $regex: new RegExp(pricingGroupName.trim(), "i") }
                    });

                    if (!pricingGroupDoc) {
                        pricingGroupDoc = await PricingGroups.create({
                            name: pricingGroupName.trim(),
                            slug: pricingGroupName.toLowerCase().replace(/[^a-z0-9]+/g, "-")
                        });
                        console.log(`Created new pricing group: ${pricingGroupName}`);
                    }
                }

                // Brand (Commerce Category - Level 1)
                let brandDoc = null;
                if (commerceLevel1) {
                    brandDoc = await Brand.findOne({
                        name: { $regex: new RegExp(commerceLevel1.trim(), "i") }
                    });

                    if (!brandDoc) {
                        brandDoc = await Brand.create({
                            name: commerceLevel1.trim(),
                            slug: commerceLevel1.toLowerCase().replace(/[^a-z0-9]+/g, "-")
                        });
                        console.log(`Created new brand: ${commerceLevel1}`);
                    }
                }

                // Category (Commerce Category - Level 2)
                let categoryDoc = null;
                if (commerceLevel2) {
                    categoryDoc = await Category.findOne({
                        name: { $regex: new RegExp(commerceLevel2.trim(), "i") }
                    });

                    if (!categoryDoc) {
                        categoryDoc = await Category.create({
                            name: commerceLevel2.trim(),
                            slug: commerceLevel2.toLowerCase().replace(/[^a-z0-9]+/g, "-")
                        });
                        console.log(`Created new category: ${commerceLevel2}`);
                    }
                }

                // SubCategory (Commerce Category - Level 3)
                let subCategoryDoc = null;
                if (commerceLevel3) {
                    subCategoryDoc = await SubCategory.findOne({
                        name: { $regex: new RegExp(commerceLevel3.trim(), "i") }
                    });

                    if (!subCategoryDoc) {
                        subCategoryDoc = await SubCategory.create({
                            name: commerceLevel3.trim(),
                            slug: commerceLevel3.toLowerCase().replace(/[^a-z0-9]+/g, "-")
                        });
                        console.log(`Created new subcategory: ${commerceLevel3}`);
                    }
                }

                // Enhanced Types of packs parsing - Handle multiple pack types
                let packsTypeDocs = [];
                if (typesOfPacks) {
                    console.log(`Processing pack types: ${typesOfPacks}`);
                    packsTypeDocs = await parsePackTypes(typesOfPacks);
                }

                // Excluded units
                const excludedUnitsDocs = [];
                if (excludedUnitsOnStore) {
                    const units = excludedUnitsOnStore.split(",").map(u => u.trim()).filter(u => u);
                    for (const unitName of units) {
                        const unitDoc = await PacksType.findOne({
                            name: { $regex: new RegExp(unitName, "i") }
                        });

                        if (!unitDoc) {
                            const newUnitDoc = await PacksType.create({
                                name: unitName,
                                quantity: unitName
                            });
                            excludedUnitsDocs.push(newUnitDoc._id);
                            console.log(`Created new packs type for excluded unit: ${unitName}`);
                        } else {
                            excludedUnitsDocs.push(unitDoc._id);
                        }
                    }
                }

                // --- UPSERT PRODUCT ---
                const existingProduct = await Product.findOne({ sku: cleanSku });

                if (existingProduct) {
                    // Update existing product
                    existingProduct.internalId = internalId;
                    existingProduct.ProductName = cleanProductName;
                    existingProduct.eachPrice = cleanEachPrice;
                    existingProduct.type = type || "Inventory Item";
                    existingProduct.primaryUnitsType = primaryUnitsType;
                    existingProduct.pricingGroup = pricingGroupDoc?._id;
                    existingProduct.sellingUOMUnit = sellingUOMUnit;
                    existingProduct.stockLevel = cleanStockLevel;
                    existingProduct.typesOfPacks = packsTypeDocs.map(doc => doc._id);
                    existingProduct.excludedUnitsOnStore = excludedUnitsDocs;
                    existingProduct.displayInWebsite = cleanDisplayInWebsite;
                    existingProduct.inactive = cleanInactive;
                    existingProduct.commerceCategoriesOne = brandDoc?._id;
                    existingProduct.commerceCategoriesTwo = categoryDoc?._id;
                    existingProduct.commerceCategoriesThree = subCategoryDoc?._id;
                    existingProduct.storeDescription = storeDescription;
                    existingProduct.pageTitle = pageTitle;
                    existingProduct.eachBarcodes = eachBarcodes;
                    existingProduct.packBarcodes = packBarcodes;

                    await existingProduct.save();
                    importStats.updated++;
                    console.log(`✓ Updated: ${cleanSku}`);
                } else {
                    // Create new product
                    const newProduct = await Product.create({
                        internalId: internalId,
                        sku: cleanSku,
                        ProductName: cleanProductName,
                        eachPrice: cleanEachPrice,
                        type: type || "Inventory Item",
                        primaryUnitsType: primaryUnitsType,
                        pricingGroup: pricingGroupDoc?._id,
                        sellingUOMUnit: sellingUOMUnit,
                        stockLevel: cleanStockLevel,
                        typesOfPacks: packsTypeDocs.map(doc => doc._id),
                        excludedUnitsOnStore: excludedUnitsDocs,
                        displayInWebsite: cleanDisplayInWebsite,
                        inactive: cleanInactive,
                        commerceCategoriesOne: brandDoc?._id,
                        commerceCategoriesTwo: categoryDoc?._id,
                        commerceCategoriesThree: subCategoryDoc?._id,
                        storeDescription: storeDescription,
                        pageTitle: pageTitle,
                        eachBarcodes: eachBarcodes,
                        packBarcodes: packBarcodes
                    });

                    importStats.created++;
                    console.log(`✓ Created: ${cleanSku}`);
                }

                importStats.processed++;

            } catch (error) {
                console.error(`❌ Error in row ${index + 3}:`, error.message);
                importStats.errors++;
                importStats.errorDetails.push({
                    row: index + 3,
                    error: error.message
                });
            }
        }

        // Clean up uploaded file
        fs.unlinkSync(file.path);

        console.log("=== IMPORT FINISHED ===", importStats);
        res.status(200).json(new ApiResponse(200, { importStats }, "Import completed"));

    } catch (error) {
        // Clean up uploaded file in case of error
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        throw new ApiError(error.statusCode || 500, error.message);
    }
};

// const importProducts = async (req, res) => {
//     const file = req.file;

//     if (!file) {
//         throw new ApiError(400, "No file uploaded");
//     }

//     try {
//         const results = [];
//         const importStats = {
//             totalRows: 0,
//             processed: 0,
//             created: 0,
//             updated: 0,
//             skipped: 0,
//             errors: 0,
//             errorDetails: []
//         };

//         let dataRows = [];

//         // Determine file type and parse accordingly
//         const fileExtension = file.originalname.toLowerCase().split('.').pop();

//         if (fileExtension === 'csv') {
//             // Parse CSV file
//             dataRows = parseCSVFile(file.path);
//         } else if (fileExtension === 'xlsx' || fileExtension === 'xls') {
//             // Parse XLSX file
//             dataRows = parseXLSXFile(file.path);
//         } else {
//             throw new ApiError(400, "Unsupported file format. Please upload CSV or XLSX files only.");
//         }

//         // Process each row
//         for (const [index, rowData] of dataRows.entries()) {
//             try {
//                 // Skip empty rows or header rows
//                 if (!rowData || rowData.length < 5 || !rowData[1] || rowData[1] === 'Name') {
//                     continue;
//                 }

//                 const internalId = rowData[0];
//                 const sku = rowData[1];
//                 const productName = rowData[2];
//                 const eachPrice = rowData[3];
//                 const type = rowData[4];
//                 const primaryUnitsType = rowData[5];
//                 const sellingUOMUnit = rowData[6];
//                 const stockLevel = rowData[7];
//                 const typesOfPacks = rowData[8];
//                 const excludedUnitsOnStore = rowData[9];
//                 const pricingGroupName = rowData[10];
//                 const displayInWebsite = rowData[11];
//                 const inactive = rowData[12];
//                 const commerceLevel1 = rowData[13];
//                 const commerceLevel2 = rowData[14];
//                 const commerceLevel3 = rowData[15];
//                 const storeDescription = rowData[16];
//                 const pageTitle = rowData[17];
//                 const eachBarcodes = rowData[18];
//                 const packBarcodes = rowData[19];

//                 importStats.totalRows++;

//                 // Skip empty rows
//                 if (!sku || !productName) {
//                     console.log(`Skipping row ${index + 1} - missing SKU or product name`);
//                     importStats.skipped++;
//                     continue;
//                 }

//                 // Clean values
//                 const cleanSku = sku.toString().trim().toUpperCase();
//                 const cleanProductName = productName.toString().trim();
//                 const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
//                 const cleanStockLevel = parseInt(stockLevel) || 0;
//                 const cleanInactive = inactive?.toString().toLowerCase() === "yes";
//                 const cleanDisplayInWebsite = displayInWebsite?.toString().toLowerCase() === "yes";

//                 console.log(`Processing: ${cleanSku} - ${cleanProductName}`);

//                 // --- FIND OR CREATE REFERENCES ---

//                 // Pricing group
//                 let pricingGroupDoc = null;
//                 if (pricingGroupName) {
//                     pricingGroupDoc = await PricingGroups.findOne({
//                         name: { $regex: new RegExp(pricingGroupName.toString().trim(), "i") }
//                     });

//                     if (!pricingGroupDoc) {
//                         pricingGroupDoc = await PricingGroups.create({
//                             name: pricingGroupName.toString().trim(),
//                             slug: pricingGroupName.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new pricing group: ${pricingGroupName}`);
//                     }
//                 }

//                 // Brand (Commerce Category - Level 1)
//                 let brandDoc = null;
//                 if (commerceLevel1) {
//                     brandDoc = await Brand.findOne({
//                         name: { $regex: new RegExp(commerceLevel1.toString().trim(), "i") }
//                     });

//                     if (!brandDoc) {
//                         brandDoc = await Brand.create({
//                             name: commerceLevel1.toString().trim(),
//                             slug: commerceLevel1.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new brand: ${commerceLevel1}`);
//                     }
//                 }

//                 // Category (Commerce Category - Level 2)
//                 let categoryDoc = null;
//                 if (commerceLevel2) {
//                     categoryDoc = await Category.findOne({
//                         name: { $regex: new RegExp(commerceLevel2.toString().trim(), "i") }
//                     });

//                     if (!categoryDoc) {
//                         categoryDoc = await Category.create({
//                             name: commerceLevel2.toString().trim(),
//                             slug: commerceLevel2.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new category: ${commerceLevel2}`);
//                     }
//                 }

//                 // SubCategory (Commerce Category - Level 3)
//                 let subCategoryDoc = null;
//                 if (commerceLevel3) {
//                     subCategoryDoc = await SubCategory.findOne({
//                         name: { $regex: new RegExp(commerceLevel3.toString().trim(), "i") }
//                     });

//                     if (!subCategoryDoc) {
//                         subCategoryDoc = await SubCategory.create({
//                             name: commerceLevel3.toString().trim(),
//                             slug: commerceLevel3.toString().toLowerCase().replace(/[^a-z0-9]+/g, "-")
//                         });
//                         console.log(`Created new subcategory: ${commerceLevel3}`);
//                     }
//                 }

//                 // Enhanced Types of packs parsing - Handle multiple pack types
//                 let packsTypeDocs = [];
//                 if (typesOfPacks) {
//                     console.log(`Processing pack types: ${typesOfPacks}`);
//                     packsTypeDocs = await parsePackTypes(typesOfPacks.toString());
//                 }

//                 // Excluded units
//                 const excludedUnitsDocs = [];
//                 if (excludedUnitsOnStore) {
//                     const units = excludedUnitsOnStore.toString().split(",").map(u => u.trim()).filter(u => u);
//                     for (const unitName of units) {
//                         const unitDoc = await PacksType.findOne({
//                             name: { $regex: new RegExp(unitName, "i") }
//                         });

//                         if (!unitDoc) {
//                             const newUnitDoc = await PacksType.create({
//                                 name: unitName,
//                                 quantity: unitName
//                             });
//                             excludedUnitsDocs.push(newUnitDoc._id);
//                             console.log(`Created new packs type for excluded unit: ${unitName}`);
//                         } else {
//                             excludedUnitsDocs.push(unitDoc._id);
//                         }
//                     }
//                 }

//                 // --- UPSERT PRODUCT ---
//                 const existingProduct = await Product.findOne({ sku: cleanSku });

//                 if (existingProduct) {
//                     // Update existing product
//                     existingProduct.internalId = internalId;
//                     existingProduct.ProductName = cleanProductName;
//                     existingProduct.eachPrice = cleanEachPrice;
//                     existingProduct.type = type || "Inventory Item";
//                     existingProduct.primaryUnitsType = primaryUnitsType;
//                     existingProduct.pricingGroup = pricingGroupDoc?._id;
//                     existingProduct.sellingUOMUnit = sellingUOMUnit;
//                     existingProduct.stockLevel = cleanStockLevel;
//                     existingProduct.typesOfPacks = packsTypeDocs.map(doc => doc._id);
//                     existingProduct.excludedUnitsOnStore = excludedUnitsDocs;
//                     existingProduct.displayInWebsite = cleanDisplayInWebsite;
//                     existingProduct.inactive = cleanInactive;
//                     existingProduct.commerceCategoriesOne = brandDoc?._id;
//                     existingProduct.commerceCategoriesTwo = categoryDoc?._id;
//                     existingProduct.commerceCategoriesThree = subCategoryDoc?._id;
//                     existingProduct.storeDescription = storeDescription;
//                     existingProduct.pageTitle = pageTitle;
//                     existingProduct.eachBarcodes = eachBarcodes;
//                     existingProduct.packBarcodes = packBarcodes;

//                     await existingProduct.save();
//                     importStats.updated++;
//                     console.log(`✓ Updated: ${cleanSku}`);
//                 } else {
//                     // Create new product
//                     const newProduct = await Product.create({
//                         internalId: internalId,
//                         sku: cleanSku,
//                         ProductName: cleanProductName,
//                         eachPrice: cleanEachPrice,
//                         type: type || "Inventory Item",
//                         primaryUnitsType: primaryUnitsType,
//                         pricingGroup: pricingGroupDoc?._id,
//                         sellingUOMUnit: sellingUOMUnit,
//                         stockLevel: cleanStockLevel,
//                         typesOfPacks: packsTypeDocs.map(doc => doc._id),
//                         excludedUnitsOnStore: excludedUnitsDocs,
//                         displayInWebsite: cleanDisplayInWebsite,
//                         inactive: cleanInactive,
//                         commerceCategoriesOne: brandDoc?._id,
//                         commerceCategoriesTwo: categoryDoc?._id,
//                         commerceCategoriesThree: subCategoryDoc?._id,
//                         storeDescription: storeDescription,
//                         pageTitle: pageTitle,
//                         eachBarcodes: eachBarcodes,
//                         packBarcodes: packBarcodes
//                     });

//                     importStats.created++;
//                     console.log(`✓ Created: ${cleanSku}`);
//                 }

//                 importStats.processed++;

//             } catch (error) {
//                 console.error(`❌ Error in row ${index + 1}:`, error.message);
//                 importStats.errors++;
//                 importStats.errorDetails.push({
//                     row: index + 1,
//                     error: error.message
//                 });
//             }
//         }

//         // Clean up uploaded file
//         fs.unlinkSync(file.path);

//         console.log("=== IMPORT FINISHED ===", importStats);
//         res.status(200).json(new ApiResponse(200, { importStats }, "Import completed"));

//     } catch (error) {
//         // Clean up uploaded file in case of error
//         if (file && fs.existsSync(file.path)) {
//             fs.unlinkSync(file.path);
//         }
//         throw new ApiError(error.statusCode || 500, error.message);
//     }
// };

// Helper function to parse CSV files
// function parseCSVFile(filePath) {
//     const fileContent = fs.readFileSync(filePath, 'utf8');
//     const lines = fileContent.split('\n').filter(line => line.trim() !== '');

//     // Skip the first two header rows as per your original logic
//     const dataRows = lines.slice(2);
//     const parsedRows = [];

//     for (const row of dataRows) {
//         // Parse CSV row manually (handling quoted fields with commas)
//         const columns = [];
//         let currentColumn = '';
//         let inQuotes = false;

//         for (let i = 0; i < row.length; i++) {
//             const char = row[i];

//             if (char === '"') {
//                 inQuotes = !inQuotes;
//             } else if (char === ',' && !inQuotes) {
//                 columns.push(currentColumn.trim());
//                 currentColumn = '';
//             } else {
//                 currentColumn += char;
//             }
//         }
//         columns.push(currentColumn.trim());

//         if (columns.length > 0) {
//             parsedRows.push(columns);
//         }
//     }

//     return parsedRows;
// }

// // Helper function to parse XLSX files
// function parseXLSXFile(filePath) {
//     try {
//         const workbook = XLSX.readFile(filePath);
//         const sheetName = workbook.SheetNames[0]; // Use the first sheet
//         const worksheet = workbook.Sheets[sheetName];

//         // Convert sheet to JSON array
//         const jsonData = XLSX.utils.sheet_to_json(worksheet, {
//             header: 1, // Return arrays instead of objects
//             raw: false, // Get formatted text values
//             defval: '' // Default value for empty cells
//         });

//         // Skip the first two header rows as per your original logic
//         return jsonData.slice(2);

//     } catch (error) {
//         console.error('Error parsing XLSX file:', error);
//         throw new ApiError(500, `Failed to parse XLSX file: ${error.message}`);
//     }
// }



// Export products to CSV
const exportProductsCSV = async (req, res) => {
    try {
        // Fetch all products with populated references
        const products = await Product.find({})
            .populate('pricingGroup')
            .populate('commerceCategoriesOne')
            .populate('commerceCategoriesTwo')
            .populate('commerceCategoriesThree')
            .populate('typesOfPacks')
            .populate('excludedUnitsOnStore');

        // Create CSV header rows (exactly matching the import format)
        const headerRow1 = ',SKU,Product Name,Each Price,,,,Stock Level,Types of Packs,,Discount Category group name,,,,,,Product Description,,,';
        const headerRow2 = ',,,,,,,,,,,,,,,,,,,';
        const headerRow3 = 'Internal ID,Name,Description,Each Price of Base Price,Type,Primary Units Type,Selling UOM unit,Available,,Excluded Units on Store,Pricing Group,Display in Web Site,Inactive,Commerce Category - Level 1,Commerce Category - Level 2,Commerce Category - Level 3,Store Description,Page Title,Each Barcodes,Pack Barcodes';

        // Prepare CSV content
        let csvContent = `${headerRow1}\n${headerRow2}\n${headerRow3}\n`;

        // Add product rows
        for (const product of products) {
            const row = [
                product.internalId || '',
                product.sku || '',
                product.ProductName || '',
                product.eachPrice ? product.eachPrice.toFixed(2) + ' ' : '0.00 ',
                product.type || 'Inventory Item',
                product.primaryUnitsType || '',
                product.sellingUOMUnit || '',
                product.stockLevel?.toString() || '0',
                product.typesOfPacks?.map(pack => pack.name).join(',') || '',
                product.excludedUnitsOnStore?.map(unit => unit.name).join(',') || '',
                product.pricingGroup?.name || '',
                product.displayInWebsite ? 'Yes' : 'No',
                product.inactive ? 'Yes' : 'No',
                product.commerceCategoriesOne?.name || '',
                product.commerceCategoriesTwo?.name || '',
                product.commerceCategoriesThree?.name || '',
                product.storeDescription || '',
                product.pageTitle || '',
                product.eachBarcodes || '',
                product.packBarcodes || ''
            ];

            // Convert all fields to strings and escape fields that contain commas by wrapping in quotes
            const escapedRow = row.map(field => {
                const fieldString = String(field || '');
                if (fieldString.includes(',') || fieldString.includes('"') || fieldString.includes('\n')) {
                    return `"${fieldString.replace(/"/g, '""')}"`;
                }
                return fieldString;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=products_export.csv');

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting products:', error);
        throw new ApiError(500, 'Failed to export products');
    }
};

export {
    createProduct,
    getAllProducts,
    getProductById,
    getProductBySku,
    updateProduct,
    deleteProduct,
    importProducts,
    exportProductsCSV,
    getProductsPackTypes
};