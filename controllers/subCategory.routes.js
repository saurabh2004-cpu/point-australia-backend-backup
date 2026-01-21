import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import SubCategory from "../models/subCategory.schema.js";
import Category from "../models/category.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";


const createSubCategory = async (req, res) => {
    try {
        const { name, category, slug, description, descriptionColour, sequence } = req.body;

        if ([name, category, slug].some((field) => field?.trim() === "")) {
            return res.json(new ApiResponse(400, null, "All fields are required"));
        }

        const existing = await SubCategory.findOne({ slug });
        if (existing) {
            throw new ApiError(400, "SubCategory already exists");
        }

        const subCategory = await SubCategory.create({
            name,
            category,
            slug,
            description,
            descriptionColour,
            sequence
        });

        if (!subCategory) {
            throw new ApiError(500, "Error while creating subCategory");
        }
        return res.json(new ApiResponse(200, subCategory, "SubCategory created successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}


const getSubCategories = async (req, res) => {
    try {
        const subCategories = await SubCategory.find()
            .populate({
                path: "category",
                populate: {
                    path: "brand",
                    // 👈 populate brand inside category
                },
            })
            .sort({ createdAt: -1 });

        if (!subCategories || subCategories.length === 0) {
            return res.json(new ApiResponse(404, null, "SubCategories not found"));
        }

        return res.json(new ApiResponse(200, subCategories, "SubCategories fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getSubCtegoryById = async (req, res) => {
    try {
        const subCategory = await SubCategory.findById(req.params.id).populate("category", "name");

        if (!subCategory) {
            return res.json(new ApiResponse(404, null, "SubCategory not found"));
        }

        return res.json(new ApiResponse(200, subCategory, "SubCategory fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getSubCategoryBySlug = async (req, res) => {
    try {
        const subCategory = await SubCategory.findOne({ slug: req.query.slug });

        if (!subCategory) {
            return res.json(new ApiResponse(404, null, "SubCategory not found"));
        }

        return res.json(new ApiResponse(200, subCategory, "SubCategory fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getSubCategoriesByCategoryId = async (req, res) => {
    try {
        const subCategories = await SubCategory.find({ category: req.params.id });

        if (!subCategories || subCategories.length === 0) {
            return res.json(new ApiResponse(204, [], "SubCategories not found"));
        }

        // Add hasChild field to each subcategory
        const subCategoriesWithHasChild = await Promise.all(
            subCategories.map(async (subCategory) => {
                // Check if this subcategory has any subcategory two
                const hasChild = await SubCategoryTwo.exists({ subCategory: subCategory._id });

                return {
                    ...subCategory.toObject(),
                    hasChild: !!hasChild
                };
            })
        );

        return res.json(new ApiResponse(200, subCategoriesWithHasChild, "SubCategories fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const updateSubCategory = async (req, res) => {
    try {
        const { name, category, slug, description, descriptionColour, sequence } = req.body;

        console.log("req.body", req.body);

        // ✅ Validation: check if any field is missing/empty
        if ([name, category, slug].some((field) => !field || field.trim() === "")) {
            return res
                .status(400)
                .json(new ApiResponse(400, null, "All fields are required"));
        }

        // ✅ Find subcategory by ID only
        const subCategory = await SubCategory.findById(req.params.id);
        if (!subCategory) {
            throw new ApiError(404, "SubCategory not found");
        }

        // ✅ Ensure category exists
        const existingCategory = await Category.findById(category);
        if (!existingCategory) {
            throw new ApiError(404, "Category not found");
        }

        // ✅ Update fields
        subCategory.name = name;
        subCategory.category = category;
        subCategory.slug = slug;
        subCategory.description = description;
        subCategory.descriptionColour = descriptionColour;
        subCategory.sequence = sequence;

        await subCategory.save();

        return res.json(
            new ApiResponse(200, subCategory, "SubCategory updated successfully")
        );
    } catch (error) {
        throw new ApiError(500, error.message || "Internal server error");
    }
};


const deleteSubCategory = async (req, res) => {
    try {
        const subCategory = await SubCategory.findByIdAndDelete(req.params.id);

        if (!subCategory) {
            throw new ApiError(404, "SubCategory not found");
        }

        return res.json(new ApiResponse(200, subCategory, "SubCategory deleted successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

export {
    createSubCategory,
    getSubCategories,
    getSubCtegoryById,
    updateSubCategory,
    deleteSubCategory,
    getSubCategoriesByCategoryId,
    getSubCategoryBySlug
}
