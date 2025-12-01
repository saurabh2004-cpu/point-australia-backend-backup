import Category from "../models/category.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import SubCategory from "../models/subCategory.schema.js";
import Brand from "../models/brand.schema.js";
import mongoose from "mongoose";
import BrandPages from "../models/brandPages.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";


const createCategory = async (req, res) => {
    const { name, brand, slug, description, descriptionColour } = req.body;

    if ([name, brand, description].some((field) => field?.trim() === "")) {
        return res.json(new ApiResponse(400, null, "All fields are required"));
    }

    try {

        const existing = await Category.findOne({ slug });
        if (existing) {
            return res.json(new ApiResponse(400, null, "Category already exists"));
        }

        const category = await Category.create({
            name,
            brand,
            slug,
            description,
            descriptionColour
        });

        if (!category) {
            throw new ApiError(500, "Error while creating category");
        }
        return res.json(new ApiResponse(200, category, "Category created successfully"));

    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getCategories = async (req, res) => {
    // await Category.deleteMany({});
    // return res.json(new ApiResponse(200, null, "Categories deleted successfully"));
    try {
        const categories = await Category.find()
            .populate("brand", "name")
            .sort({ createdAt: -1 });

        if (!categories || categories.length === 0) {
            return res.json(new ApiResponse(404, null, "Categories not found"));
        }

        return res.json(new ApiResponse(200, categories, "Categories fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getCategoryById = async (req, res) => {
    try {
        const category = await Category.findById(req.params.id).populate("brand");

        if (!category) {
            return res.json(new ApiResponse(404, null, "Category not found"));
        }

        return res.json(new ApiResponse(200, category, "Category fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getCategoryBySlug = async (req, res) => {

    console.log("get categoty by slug", req.query.slug)

    try {
        const category = await Category.findOne({ slug: req.query.slug });

        if (!category) {
            return res.json(new ApiResponse(404, null, "Category not found"));
        }

        return res.json(new ApiResponse(200, category, "Category fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getCategoryByBrandId = async (req, res) => {

    // await Category.deleteMany({});
    // await BrandPages.deleteMany({});
    // await SubCategory.deleteMany({});
    // await SubCategoryTwo.deleteMany({});

    try {
        const categories = await Category.aggregate([
            {
                $match: { brand: new mongoose.Types.ObjectId(req.params.id) }
            },
            {
                $addFields: {
                    sortPriority: {
                        $cond: [{ $eq: ["$sequence", 0] }, null, "$sequence"]
                    }
                }
            },
            {
                $sort: {
                    sortPriority: -1,  // sort by sequence (non-zero first)
                    createdAt: -1     // fallback: newest first
                }
            }
        ]);

        console.log("categories", categories)

        if (!categories || categories.length === 0) {
            return res.json(new ApiResponse(204, [], "Category not found"));
        }

        // Add hasChild field to each category
        const categoriesWithHasChild = await Promise.all(
            categories.map(async (category) => {
                // Check if this category has any subcategories
                const hasChild = await SubCategory.exists({ category: category._id });

                return {
                    ...category,
                    hasChild: !!hasChild
                };
            })
        );

        return res.json(new ApiResponse(200, categoriesWithHasChild, "Categories fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const updateCategory = async (req, res) => {
    try {
        const { name, brand, slug, description, descriptionColour, sequence } = req.body;

        const category = await Category.findById(req.params.id);

        if (!category) {
            throw new ApiError(404, "Error while updating category");
        }

        category.name = name;
        category.brand = brand;
        category.slug = slug;
        category.description = description
        category.descriptionColour = descriptionColour
        category.sequence = sequence
        await category.save();

        return res.json(new ApiResponse(200, category, "Category updated successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const deleteCategory = async (req, res) => {
    try {
        const category = await Category.findByIdAndDelete(req.params.id);

        if (!category) {
            throw new ApiError(404, "Category not found");
        }

        return res.json(new ApiResponse(200, category, "Category deleted successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getCategoryByBrandSlug = async (req, res) => {
    try {
        const brand = await Brand.findOne({ slug: req.params.slug });

        if (!brand) {
            return res.json(new ApiResponse(404, null, "Brand not found"));
        }

        const categories = await Category.aggregate([
            {
                $match: { brand: brand._id }
            },
            {
                $addFields: {
                    sortPriority: {
                        $cond: [
                            { $or: [{ $eq: ["$sequence", null] }, { $eq: ["$sequence", 0] }] },
                            Number.MAX_SAFE_INTEGER, // Push null/0 to end
                            "$sequence"
                        ]
                    }
                }
            },
            {
                $sort: {
                    sortPriority: 1,   // ✅ Sort ASCENDING (1, 2, 3...)
                    createdAt: -1      // For items with same sequence, newest first
                }
            },
            {
                $project: {
                    sortPriority: 0  // Remove temporary field from results
                }
            }
        ]);

        if (!categories || categories.length === 0) {
            return res.json(new ApiResponse(204, [], "Categories not found"));
        }

        // Add hasChild field to each category
        const categoriesWithHasChild = await Promise.all(
            categories.map(async (category) => {
                const hasChild = await SubCategory.exists({ category: category._id });
                return {
                    ...category,
                    hasChild: !!hasChild
                };
            })
        );

        return res.json(new ApiResponse(200, categoriesWithHasChild, "Categories fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

export {
    createCategory,
    getCategories,
    getCategoryById,
    updateCategory,
    deleteCategory,
    getCategoryByBrandId,
    getCategoryBySlug,
    getCategoryByBrandSlug
}