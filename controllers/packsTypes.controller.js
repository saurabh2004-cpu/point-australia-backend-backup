import PacksType from "../models/packsTypes.schema.js";
import ApiError from "../utils/apiError.js";
import ApiResponse from "../utils/apiResponse.js";
import xlsx from "xlsx";
import fs from "fs";

//  Create PacksType
const createPacksType = async (req, res, next) => {
    try {
        const { name, quantity, isDefault } = req.body;


        if (!name || !quantity) {
            throw new ApiError(400, "Name and Quantity are required");
        }

        const exists = await PacksType.findOne({ name });


        if (exists) {
            return res.json(new ApiResponse(400, null, "PacksType with this name already exists"));
        }


        const pack = await PacksType.create({ name, quantity, isDefault });


        if (!pack) {
            throw new ApiError(400, "Failed to create PacksType");
        }

        res.json(new ApiResponse(200, pack, "PacksType created successfully"));
    } catch (error) {
        throw new ApiError(500, "Internal Server Error", error)

    }
};

//  Get all PacksTypes (with pagination)
const getAllPacksTypes = async (req, res, next) => {
    try {
        const { page = 1, limit = 10 } = req.query;
        const skip = (parseInt(page) - 1) * parseInt(limit);

        const packs = await PacksType.find()
            .sort({ createdAt: -1 });

        const total = await PacksType.countDocuments();

        res.status(200).json(
            new ApiResponse(200, {
                packs,
                pagination: {
                    total,
                    page: parseInt(page),
                    pages: Math.ceil(total / limit),
                },
            }, "PacksTypes retrieved successfully")
        );
    } catch (error) {
        next(error);
    }
};

//  Get single PacksType by ID
const getPacksTypeById = async (req, res, next) => {
    try {
        const { id } = req.params;

        const pack = await PacksType.findById(id);
        if (!pack) {
            throw new ApiError(404, "PacksType not found");
        }

        res
            .status(200)
            .json(new ApiResponse(200, pack, "PacksType retrieved successfully"));
    } catch (error) {
        next(error);
    }
};

//  Update PacksType
const updatePacksType = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, quantity, isDefault } = req.body;
        console.log(name, quantity, isDefault);

        const pack = await PacksType.findById(id);
        if (!pack) {
            throw new ApiError(404, "PacksType not found");
        }

        if (name) pack.name = name;
        if (quantity) pack.quantity = quantity;
        if (isDefault !== undefined) pack.isDefault = isDefault;

        await pack.save();

        res
            .status(200)
            .json(new ApiResponse(200, pack, "PacksType updated successfully"));
    } catch (error) {
        next(error);
    }
};

//  Delete PacksType
const deletePacksType = async (req, res, next) => {
    try {
        const { id } = req.params;

        const pack = await PacksType.findById(id);
        if (!pack) {
            throw new ApiError(404, "PacksType not found");
        }

        await pack.deleteOne();

        res
            .status(200)
            .json(new ApiResponse(200, {}, "PacksType deleted successfully"));
    } catch (error) {
        next(error);
    }
};


const importPackTypesFromExcel = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const importStats = {
            totalRows: 0,
            processed: 0,
            created: 0,
            updated: 0,
            skipped: 0,
            errors: 0,
            errorDetails: []
        };

        // Read the Excel file
        const workbook = xlsx.readFile(file.path);
        const sheetName = workbook.SheetNames[0]; // Get the first sheet
        const worksheet = workbook.Sheets[sheetName];

        // Convert to JSON (assuming first column is name, second is quantity)
        const data = xlsx.utils.sheet_to_json(worksheet, { header: ['name', 'quantity'] });

        // Skip the header row
        const rows = data.slice(1);

        for (const [index, row] of rows.entries()) {
            try {
                importStats.totalRows++;

                const name = row.name;
                const quantity = row.quantity;

                // Skip empty rows or header rows
                if (!name || !quantity || name === 'Primary Sale Unit' || quantity === 'Selling UOM unit') {
                    console.log(`Skipping row ${index + 2} - missing name or quantity or header row`);
                    importStats.skipped++;
                    continue;
                }

                // Convert to string and clean values
                const cleanName = name.toString().trim();
                const cleanQuantity = quantity.toString().trim();

                console.log(`Processing: ${cleanName} - ${cleanQuantity}`);

                // Check if pack type already exists
                const existingPackType = await PacksType.findOne({
                    name: { $regex: new RegExp(`^${cleanName}$`, "i") }
                });

                if (existingPackType) {
                    // If it exists, just skip it
                    importStats.skipped++;
                    console.log(`✓ Skipped (already exists): ${cleanName}`);
                } else {
                    // Create new pack type if it doesn't exist
                    await PacksType.create({
                        name: cleanName,
                        quantity: cleanQuantity
                    });
                    importStats.created++;
                    console.log(`✓ Created: ${cleanName}`);
                }

                importStats.processed++;

            } catch (error) {
                console.error(`❌ Error in row ${index + 2}:`, error.message);
                importStats.errors++;
                importStats.errorDetails.push({
                    row: index + 2,
                    error: error.message
                });
            }
        }

        // Clean up uploaded file
        fs.unlinkSync(file.path);

        console.log("=== PACK TYPES IMPORT FINISHED ===", importStats);
        res.status(200).json(new ApiResponse(200, { importStats }, "Pack types import completed"));

    } catch (error) {
        // Clean up uploaded file in case of error
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        throw new ApiError(error.statusCode || 500, error.message);
    }
};


export {
    createPacksType,
    getAllPacksTypes,
    getPacksTypeById,
    updatePacksType,
    deletePacksType,
    importPackTypesFromExcel
}