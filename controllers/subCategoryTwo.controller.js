import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import Category from "../models/category.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import SubCategory from "../models/subCategory.schema.js";


const createSubCategoryTwo = async (req, res) => {
    try {
        const { name, subCategory, slug, description, descriptionColour, sequence } = req.body;

        if ([name, subCategory, slug].some((field) => field?.trim() === "")) {
            return res.json(new ApiResponse(400, null, "All fields are required"));
        }

        const existing = await SubCategoryTwo.findOne({ slug });
        if (existing) {
            throw new ApiError(400, "SubCategory already exists");
        }

        const subCategoryTwo = await SubCategoryTwo.create({
            name,
            subCategory,
            slug,
            description,
            descriptionColour,
            sequence
        });

        if (!subCategoryTwo) {
            throw new ApiError(500, "Error while creating subCategory");
        }
        return res.json(new ApiResponse(200, subCategoryTwo, "SubCategory created successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getSubCategoriesTwo = async (req, res) => {
    try {
        const subCategoriesTwo = await SubCategoryTwo.find()
            .populate("subCategory", "name")
            .sort({ createdAt: -1 });

        if (!subCategoriesTwo || subCategoriesTwo.length === 0) {
            return res.json(new ApiResponse(404, null, "SubCategories not found"));
        }

        return res.json(new ApiResponse(200, subCategoriesTwo, "subCategoriesTwo fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getSubCategoryTwoBySlug = async (req, res) => {
    try {
        const subCategoryTwo = await SubCategoryTwo.findOne({ slug: req.query.slug });

        if (!subCategoryTwo) {
            return res.json(new ApiResponse(404, null, "subCategoryTwo not found"));
        }

        return res.json(new ApiResponse(200, subCategoryTwo, "subCategoryTwo fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getSubCtegoryTwoById = async (req, res) => {
    try {
        const subCategoryTwo = await SubCategoryTwo.findById(req.params.id).populate("subCategory", "name");

        if (!subCategoryTwo) {
            return res.json(new ApiResponse(404, null, "subCategoryTwo not found"));
        }

        return res.json(new ApiResponse(200, subCategoryTwo, "subCategoryTwo fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getSubCategoriesTwoByCategoryId = async (req, res) => {

    console.log("get sub categories two by sub category", req.params.id)

    try {
        const subCategoriesTwo = await SubCategoryTwo.find({ subCategory: req.params.id });

        if (!subCategoriesTwo || subCategoriesTwo.length === 0) {
            return res.json(new ApiResponse(204, [], "SubCategories not found"));
        }

        // Add hasChild field (set to false for subcategory two as they are the last level)
        const subCategoriesTwoWithHasChild = subCategoriesTwo.map(subCategoryTwo => ({
            ...subCategoryTwo.toObject(),
            hasChild: false // SubCategoryTwo is the last level, no children
        }));

        return res.json(new ApiResponse(200, subCategoriesTwoWithHasChild, "SubCategories fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const updateSubCategoryTwo = async (req, res) => {
    try {
        const { name, subCategory, slug, description, descriptionColour, sequence } = req.body;

        if ([name, subCategory, slug].some((field) => !field || field.trim() === "")) {
            return res
                .status(400)
                .json(new ApiResponse(400, null, "All fields are required"));
        }

        // ✅ Find subcategory by ID only
        const subCategoryTwo = await SubCategoryTwo.findById(req.params.id);
        if (!subCategoryTwo) {
            throw new ApiError(404, "SubCategory not found");
        }

        // ✅ Ensure category exists
        const existingSubCategory = await SubCategory.findById(subCategory);
        if (!existingSubCategory) {
            throw new ApiError(404, "Category not found");
        }

        // ✅ Update fields
        subCategoryTwo.name = name;
        subCategoryTwo.subCategory = subCategory;
        subCategoryTwo.slug = slug;
        subCategoryTwo.description = description;
        subCategoryTwo.descriptionColour = descriptionColour;
        subCategoryTwo.sequence = sequence;

        await subCategoryTwo.save();

        return res.json(
            new ApiResponse(200, subCategory, "SubCategory updated successfully")
        );
    } catch (error) {
        throw new ApiError(500, error.message || "Internal server error");
    }
};

const deleteSubCategoryTwo = async (req, res) => {
    try {
        const subCategoryTwo = await SubCategoryTwo.findByIdAndDelete(req.params.id);

        if (!subCategoryTwo) {
            throw new ApiError(404, "SubCategory not found");
        }

        return res.json(new ApiResponse(200, subCategoryTwo, "subCategoryTwo deleted successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

export {
    createSubCategoryTwo,
    getSubCategoriesTwo,
    getSubCtegoryTwoById,
    updateSubCategoryTwo,
    deleteSubCategoryTwo,
    getSubCategoriesTwoByCategoryId,
    getSubCategoryTwoBySlug
}
