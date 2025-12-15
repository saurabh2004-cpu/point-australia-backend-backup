// controllers/netTermsListController.js
import NetTermsList from "../models/netTermsList.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";

// Create a new net term
const createNetTerm = async (req, res) => {
    try {
        const { netTermName, daysCount } = req.body;

        // Validate required fields
        if (!netTermName) {
            throw new ApiError(400, "Net term name and days count are required");
        }

        // Check if net term with same name already exists
        const existingNetTerm = await NetTermsList.findOne({
            netTermName: { $regex: new RegExp(`^${netTermName}$`, 'i') }
        });

        if (existingNetTerm) {
            throw new ApiError(400, "Net term with this name already exists");
        }

        // Create new net term
        const netTerm = await NetTermsList.create({
            netTermName: netTermName.trim(),
            daysCount: parseInt(daysCount) ? parseInt(daysCount) : null,
        });

        res.status(201).json(
            new ApiResponse(200, netTerm, "Net term created successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get all net terms
const getAllNetTerms = async (req, res) => {
    try {
        const { search, sortBy = 'createdAt', sortOrder = 'desc', page = 1, limit = 10 } = req.query;

        // Build query
        const query = {};

        if (search) {
            query.$or = [
                { netTermName: { $regex: search, $options: 'i' } }
            ];
        }

        // Calculate pagination
        const pageNumber = parseInt(page);
        const pageSize = parseInt(limit);
        const skip = (pageNumber - 1) * pageSize;

        // Build sort object
        const sort = {};
        sort[sortBy] = sortOrder === 'desc' ? -1 : 1;

        // Execute query with pagination
        const [netTerms, totalCount] = await Promise.all([
            NetTermsList.find(query)
                .sort(sort)
                .skip(skip)
                .limit(pageSize),
            NetTermsList.countDocuments(query)
        ]);

        // Calculate pagination metadata
        const totalPages = Math.ceil(totalCount / pageSize);

        const responseData = {
            netTerms,
            pagination: {
                currentPage: pageNumber,
                totalPages,
                totalItems: totalCount,
                itemsPerPage: pageSize,
                hasNextPage: pageNumber < totalPages,
                hasPreviousPage: pageNumber > 1
            }
        };

        res.status(200).json(
            new ApiResponse(200, responseData, "Net terms retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get net term by ID
const getNetTermById = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate ID
        if (!id) {
            throw new ApiError(400, "Net term ID is required");
        }

        // Find net term
        const netTerm = await NetTermsList.findById(id);

        if (!netTerm) {
            throw new ApiError(404, "Net term not found");
        }

        res.status(200).json(
            new ApiResponse(200, netTerm, "Net term retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Update net term
const updateNetTerm = async (req, res) => {
    try {
        const { id } = req.params;
        const { netTermName, daysCount } = req.body;


        // Validate ID
        if (!id) {
            throw new ApiError(400, "Net term ID is required");
        }

        // Find net term
        const netTerm = await NetTermsList.findById(id);

        if (!netTerm) {
            throw new ApiError(404, "Net term not found");
        }

        // Check for duplicate name if name is being updated
        if (netTermName && netTermName.trim() !== netTerm.netTermName) {
            const existingNetTerm = await NetTermsList.findOne({
                netTermName: { $regex: new RegExp(`^${netTermName.trim()}$`, 'i') },
                _id: { $ne: id }
            });

            if (existingNetTerm) {
                throw new ApiError(400, "Net term with this name already exists");
            }
        }

        // Update netTermName if provided
        if (netTermName) {
            netTerm.netTermName = netTermName.trim();
        }

        // Update daysCount - handle empty string, null, undefined
        if (daysCount !== undefined && daysCount !== null && daysCount !== '') {
            const parsedDays = parseInt(daysCount);
            netTerm.daysCount = isNaN(parsedDays) ? null : parsedDays;
        } else {
            netTerm.daysCount = null;
        }

        // Save updated net term
        await netTerm.save();

        res.status(200).json(
            new ApiResponse(200, netTerm, "Net term updated successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Delete net term
const deleteNetTerm = async (req, res) => {
    try {
        const { id } = req.params;

        console.log("net terms id", id)

        // Validate ID
        if (!id) {
            throw new ApiError(400, "Net term ID is required");
        }

        // Find and delete net term
        const netTerm = await NetTermsList.findByIdAndDelete(id);

        if (!netTerm) {
            throw new ApiError(404, "Net term not found");
        }

        res.status(200).json(
            new ApiResponse(200, null, "Net term deleted successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get all net terms without pagination (for dropdowns, etc.)
const getAllNetTermsSimple = async (req, res) => {
    try {
        const netTerms = await NetTermsList.find({})
            .sort({ createdAt: 1 }) // Sort alphabetically by name

        res.status(200).json(
            new ApiResponse(200, netTerms, "Net terms retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

export {
    createNetTerm,
    getAllNetTerms,
    getNetTermById,
    updateNetTerm,
    deleteNetTerm,
    getAllNetTermsSimple
};