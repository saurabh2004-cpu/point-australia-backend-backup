// controllers/metaData.controller.js
import MetaData from '../models/metaData.schema.js';
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";


export const getAllMetaData = async (req, res) => {
    try {
        const metaData = await MetaData.find().sort({ createdAt: -1 });

        if (!metaData) {
            return res.json(new ApiResponse(404, [], "Meta data not found"));
        }

        res.json(new ApiResponse(200, metaData, "Meta data fetched successfully"));
    } catch (error) {
        throw new ApiError(500, "Server Error");
    }
};


export const getMetaDataByPage = async (req, res) => {
    try {
        const { page } = req.params;

        const metaData = await MetaData.findOne({ page });

        if (!metaData) {
            return res.status(404).json({
                success: false,
                error: `Meta data not found for page: ${page}`,
                default: {
                    title: `${page.charAt(0).toUpperCase() + page.slice(1)} - Default Title`,
                    description: `Default description for ${page} page`,
                    keywords: '',
                    ogImage: ''
                }
            });
        }

        res.status(200).json({
            success: true,
            data: metaData
        });
    } catch (error) {
        console.error('Error fetching meta data:', error);
        res.status(500).json({
            success: false,
            error: 'Server Error'
        });
    }
};


export const createMetaData = async (req, res) => {

    console.log("create meta data")
    try {
        const { page, title, description, keywords } = req.body;

        // Check if meta data already exists for this page
        const existingMetaData = await MetaData.findOne({ page });
        if (existingMetaData) {
            return res.json(new ApiError('Meta data already exists for this page', 400));
        }

        const metaData = new MetaData({
            page,
            title,
            description,
            keywords,
        });

        const createdMetaData = await metaData.save();

        res.json(new ApiResponse(200, createdMetaData, "Meta data created successfully"));

    } catch (error) {
        if (error.name === 'ValidationError') {
            const messages = Object.values(error.errors).map(val => val.message);
            return res.json(new ApiResponse(400, null, messages));
        } else {
            console.error('Error creating meta data:', error);
            res.json(new ApiResponse(500, null, "Server Error"));
        }
    }
};


export const updateMetaData = async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, keywords } = req.body;

        const metaData = await MetaData.findById(id);

        if (!metaData) {
            return res.json(new ApiResponse(404, null, `Meta data not found for page: ${page}`));
        }

        // Update fields if provided
        if (title) metaData.title = title;
        if (description) metaData.description = description;
        if (keywords !== undefined) metaData.keywords = keywords;

        const updatedMetaData = await metaData.save();

        res.json(new ApiResponse(200, updatedMetaData, "Meta data updated successfully"));
    } catch (error) {
        if (error.name === 'ValidationError') {
            const messages = Object.values(error.errors).map(val => val.message);
            return res.json(new ApiResponse(400, null, messages));
        } else {
            console.error('Error updating meta data:', error);
            res.json(new ApiResponse(500, null, "Server Error"));
        }
    }
};

export const getMetaDataPageById = async (req, res) => {
    const { id } = req.params;


    try {
        const metaData = await MetaData.findById(id);
        if (!metaData) {
            return res.json(new ApiResponse(404, null, `Meta data not found for page: ${id}`));
        }
        res.json(new ApiResponse(200, metaData, "Meta data fetched successfully"));
    } catch (error) {
        throw new ApiError(500, "Server Error");
    }
}

export const deleteMetaData = async (req, res) => {
    try {
        const { page } = req.params;

        const metaData = await MetaData.findOne({ page });

        if (!metaData) {
            return res.json(new ApiResponse(404, null, `Meta data not found for page: ${page}`));
        }

        await MetaData.deleteOne({ page });

        res.json(new ApiResponse(200, null, "Meta data deleted successfully"));
    } catch (error) {
        throw new ApiError(500, "Server Error");
    }
};


export const getBulkMetaData = async (req, res) => {
    try {
        const { pages } = req.body;

        if (!Array.isArray(pages) || pages.length === 0) {
            return res.status(400).json({
                success: false,
                error: 'Pages array is required and cannot be empty'
            });
        }

        const metaData = await MetaData.find({ page: { $in: pages } });

        // Create a map for easy access
        const metaDataMap = {};
        metaData.forEach(item => {
            metaDataMap[item.page] = item;
        });

        res.status(200).json({
            success: true,
            data: metaDataMap
        });
    } catch (error) {
        console.error('Error fetching bulk meta data:', error);
        res.status(500).json({
            success: false,
            error: 'Server Error'
        });
    }
};

