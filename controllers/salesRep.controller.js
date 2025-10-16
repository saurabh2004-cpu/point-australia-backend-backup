import SalesRep from '../models/salesRep.schema.js';
import User from '../models/user.schema.js';
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import mongoose from 'mongoose';
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { generateAccessAndRefreshTokens } from '../utils/helper.js';

// Create Sales Rep
export const createSalesRep = async (req, res) => {
    try {
        const { salesRepId, password, customers } = req.body;

        // Validation
        if (!salesRepId || !password) {
            throw new ApiError(400, 'Sales Rep ID and password are required');
        }

        // Check if sales rep already exists
        const existingSalesRep = await SalesRep.findOne({ salesRepId });
        if (existingSalesRep) {
            throw new ApiError(400, 'Sales Rep ID already exists');
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Check if all customers exist if provided
        if (customers && customers.length > 0) {
            const customersExist = await User.find({ _id: { $in: customers } });
            if (customersExist.length !== customers.length) {
                throw new ApiError(404, 'One or more customers not found');
            }
        }

        const salesRep = new SalesRep({
            salesRepId,
            password: hashedPassword,
            customers: customers || []
        });

        await salesRep.save();

        // Remove password from response
        const salesRepResponse = salesRep.toObject();
        delete salesRepResponse.password;

        return res.status(201).json(
            new ApiResponse(201, salesRepResponse, "Sales representative created successfully")
        );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to create sales representative");
    }
};

// Get All Sales Reps
export const getAllSalesReps = async (req, res) => {
    try {
        const salesReps = await SalesRep.find()
            .select('-password')
            .sort({ createdAt: -1 });

        return res.status(200).json(
            new ApiResponse(200, salesReps, "Sales representatives retrieved successfully")
        );

    } catch (error) {
        throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve sales representatives");
    }
};

// Get Sales Rep by ID
export const getSalesRepById = async (req, res) => {
    try {
        const { id } = req.params;

        const salesRep = await SalesRep.findOne({ salesRepId: id })
            .select('-password')
            .populate('customers');

        if (!salesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        return res.status(200).json(
            new ApiResponse(200, salesRep, "Sales representative retrieved successfully")
        );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve sales representative");
    }
};

// Update Sales Rep
export const updateSalesRep = async (req, res) => {
    try {
        const { id } = req.params;

        console.log("sales rep id", req.params);
        const { salesRepId, password, customers } = req.body;

        const existingSalesRep = await SalesRep.findOne({ salesRepId: id });
        if (!existingSalesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        // Check if salesRepId is being changed and if it already exists
        if (salesRepId && salesRepId !== existingSalesRep.salesRepId) {
            const salesRepWithSameId = await SalesRep.findOne({ salesRepId });
            if (salesRepWithSameId) {
                throw new ApiError(400, 'Sales Rep ID already exists');
            }
        }

        // Check if all customers exist if provided
        if (customers && customers.length > 0) {
            const customersExist = await User.find({ _id: { $in: customers } });
            if (customersExist.length !== customers.length) {
                throw new ApiError(404, 'One or more customers not found');
            }
        }

        const updateData = {
            ...(salesRepId && { salesRepId }),
            ...(customers && { customers })
        };

        // Hash new password if provided
        if (password) {
            updateData.password = await bcrypt.hash(password, 10);
        }

        const updatedSalesRep = await SalesRep.findOneAndUpdate(
            { salesRepId: id },
            updateData,
            { new: true, runValidators: true }
        ).select('-password');

        return res.status(200).json(
            new ApiResponse(200, updatedSalesRep, "Sales representative updated successfully")
        );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to update sales representative");
    }
};

// Delete Sales Rep
export const deleteSalesRep = async (req, res) => {
    try {
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            throw new ApiError(400, "Invalid sales representative ID");
        }

        const salesRep = await SalesRep.findByIdAndDelete(id);

        if (!salesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        return res.status(200).json(
            new ApiResponse(200, null, "Sales representative deleted successfully")
        );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to delete sales representative");
    }
};

// Login Sales Rep
export const loginSalesRep = async (req, res) => {
    try {
        const { salesRepId, password } = req.body;

        if (!salesRepId || !password) {
            throw new ApiError(400, 'Sales Rep ID and password are required');
        }

        // Find sales rep by salesRepId
        const salesRep = await SalesRep.findOne({ salesRepId })

        if (!salesRep) {
            throw new ApiError(401, 'Invalid Sales Rep ID or password');
        }

        // Check password
        const isPasswordValid = await bcrypt.compare(password, salesRep.password);
        if (!isPasswordValid) {
            throw new ApiError(401, 'Invalid Sales Rep ID or password');
        }

        // Remove password from response
        const salesRepResponse = salesRep.toObject();
        delete salesRepResponse.password;

        const salesRepaccessToken = salesRep.generateSalesRepAccessToken();
        const cookieOptions = {
            httpOnly: true,
            secure: true,
        };

        return res
            .cookie('salesRepAccessToken', salesRepaccessToken, cookieOptions)
            .json(
                new ApiResponse(200, salesRepResponse, "Sales representative logged in successfully")
            );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to login sales representative");
    }
};

export const logoutSalesRep = async (req, res) => {
    try {
        res.clearCookie('salesRepAccessToken');
        return res.status(200).json(
            new ApiResponse(200, null, "Sales representative logged out successfully")
        );
    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to logout sales representative");
    }
}

// Get Sales Rep Customers
export const getSalesRepCustomers = async (req, res) => {
    try {
        const { id } = req.params;


        const salesRep = await SalesRep.findOne({ salesRepId: id })
            .populate('customers');

        if (!salesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        return res.status(200).json(
            new ApiResponse(200, salesRep.customers, "Sales representative customers retrieved successfully")
        );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve sales representative customers");
    }
};

// Add Customer to Sales Rep
export const addCustomerToSalesRep = async (req, res) => {
    try {
        const { id } = req.params;
        const { customerId } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            throw new ApiError(400, "Invalid sales representative ID");
        }

        if (!customerId) {
            throw new ApiError(400, "Customer ID is required");
        }

        // Check if customer exists
        const customer = await User.findById(customerId);
        if (!customer) {
            throw new ApiError(404, "Customer not found");
        }

        const salesRep = await SalesRep.findById(id);
        if (!salesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        // Check if customer already exists in sales rep
        if (salesRep.customers.includes(customerId)) {
            throw new ApiError(400, "Customer already exists in this sales representative");
        }

        salesRep.customers.push(customerId);
        await salesRep.save();

        await salesRep.populate('customers', 'customerName name email phone customerId');

        return res.status(200).json(
            new ApiResponse(200, salesRep, "Customer added to sales representative successfully")
        );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to add customer to sales representative");
    }
};

// Remove Customer from Sales Rep
export const removeCustomerFromSalesRep = async (req, res) => {
    try {
        const { id, customerId } = req.params;



        if (!mongoose.Types.ObjectId.isValid(customerId)) {
            throw new ApiError(400, "Invalid customer ID");
        }

        const salesRep = await SalesRep.findOne({ salesRepId: id });
        if (!salesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        if (!salesRep.customers.includes(customerId)) {
            throw new ApiError(404, "Customer not found in this sales representative");
        }

        salesRep.customers.pull(customerId);
        await salesRep.save();

        return res.status(200).json(
            new ApiResponse(200, salesRep, "Customer removed from sales representative successfully")
        );

    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to remove customer from sales representative");
    }
};

export const getCurrentSalesRep = async (req, res) => {
    try {
        const salesRep = req.salesRep;
        return res.status(200).json(new ApiResponse(200, salesRep, "Sales representative retrieved successfully"));
    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve sales representative");
    }
};

export const getCurrentUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            throw new ApiError(404, "User not found");
        }

        const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(user._id);

        if (!accessToken || !refreshToken) {
            throw new ApiError(500, "Error generating tokens");
        }
        user.refreshToken = refreshToken;
        await user.save({ validateBeforeSave: false });

        const cookieOptions = {
            httpOnly: true,
            sameSite: "lax", // works on HTTP
            path: "/",
        };

        res
            .cookie("accessToken", accessToken, cookieOptions)
            .cookie("refreshToken", refreshToken, cookieOptions)
            .json(new ApiResponse(200, user, "User fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};