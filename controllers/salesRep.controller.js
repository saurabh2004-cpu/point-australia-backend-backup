import SalesRep from '../models/salesRep.schema.js';
import User from '../models/user.schema.js';
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import mongoose from 'mongoose';
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { generateAccessAndRefreshTokens } from '../utils/helper.js';

// Create Sales Rep
// CREATE SALES REP FUNCTION
export const createSalesRep = async (req, res) => {
    try {
        const { email, name, password, customers, role } = req.body;

        // Validation
        if (!email || !name || !password) {
            throw new ApiError(400, 'Email, name, and password are required');
        }

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            throw new ApiError(400, 'Invalid email format');
        }

        // Check if sales rep already exists
        const existingSalesRep = await SalesRep.findOne({ email });
        if (existingSalesRep) {
            throw new ApiError(400, 'Sales representative with this email already exists');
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

        // Create new sales rep
        const salesRep = new SalesRep({
            email,
            name,
            password: hashedPassword,
            customers: customers || [],
            role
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

// UPDATE SALES REP FUNCTION
export const updateSalesRep = async (req, res) => {
    try {
        const { id } = req.params;

        console.log("sales rep id", req.params);
        const { email, name, password, customers, role } = req.body;

        // Find existing sales rep by _id
        const existingSalesRep = await SalesRep.findById(id);
        if (!existingSalesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        // Check if email is being changed and if it already exists
        if (email && email !== existingSalesRep.email) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(email)) {
                throw new ApiError(400, 'Invalid email format');
            }

            const salesRepWithSameEmail = await SalesRep.findOne({ email });
            if (salesRepWithSameEmail) {
                throw new ApiError(400, 'Sales representative with this email already exists');
            }
        }

        // Check if all customers exist if provided
        if (customers && customers.length > 0) {
            const customersExist = await User.find({ _id: { $in: customers } });
            if (customersExist.length !== customers.length) {
                throw new ApiError(404, 'One or more customers not found');
            }
        }

        // Prepare update data
        const updateData = {};

        if (email) updateData.email = email;
        if (name) updateData.name = name;
        if (customers !== undefined) updateData.customers = customers;
        if (role !== undefined) updateData.role = role

        // Hash new password if provided
        if (password) {
            updateData.password = await bcrypt.hash(password, 10);
        }

        // Update sales rep
        const updatedSalesRep = await SalesRep.findByIdAndUpdate(
            id,
            updateData,
            { new: true, runValidators: true }
        ).select('-password');

        if (!updatedSalesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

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

        const salesRep = await SalesRep.findById(id)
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
        const { email, password } = req.body;

        if (!email || !password) {
            throw new ApiError(400, 'Sales Rep ID and password are required');
        }

        // Find sales rep by salesRepId
        const salesRep = await SalesRep.findOne({ email })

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

export const getSalesRepCustomers = async (req, res) => {
    try {
        const { id } = req.params;

        const salesRep = await SalesRep.findById(id).populate('customers');

        const sortedCustomers = [...salesRep.customers].sort((a, b) => {
            const nameA = a.customerName || "";
            const nameB = b.customerName || "";

            return nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
        });

        if (!salesRep) {
            throw new ApiError(404, "Sales representative not found");
        }

        // Sort the customers array by createdAt in descending order (newest first)
        salesRep.customers.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

        return res.status(200).json(
            new ApiResponse(200, sortedCustomers, "Sales representative customers retrieved successfully")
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
        const { salesRepId, customerId } = req.params;

        console.log("Sales Rep ID:", salesRepId);
        console.log("Customer ID:", customerId);

        // 🧩 Validation
        if (!mongoose.Types.ObjectId.isValid(salesRepId)) {
            throw new ApiError(400, "Invalid Sales Representative ID");
        }
        if (!mongoose.Types.ObjectId.isValid(customerId)) {
            throw new ApiError(400, "Invalid Customer ID");
        }

        // ✅ Check if customer exists
        const customer = await User.findById(customerId);
        if (!customer) throw new ApiError(404, "Customer not found");

        // ✅ Check if target sales rep exists
        const salesRep = await SalesRep.findById(salesRepId);
        if (!salesRep) throw new ApiError(404, "Sales Representative not found");

        // ✅ Check if the customer already belongs to ANY sales rep
        const existingSalesRep = await SalesRep.findOne({ customers: customerId });

        if (existingSalesRep) {
            // If the customer is already under a different sales rep
            if (existingSalesRep._id.toString() !== salesRepId) {
                console.log(
                    `Customer currently belongs to SalesRep ${existingSalesRep._id}, moving to ${salesRepId}`
                );

                // ❌ Remove customer from old sales rep
                existingSalesRep.customers.pull(customerId);
                await existingSalesRep.save();
            } else {
                // Customer already exists under the same rep
                throw new ApiError(400, "Customer already assigned to this Sales Representative");
            }
        }

        // ✅ Add customer to new sales rep
        salesRep.customers.push(customerId);
        await salesRep.save();

        // ✅ Populate for response clarity
        await salesRep.populate("customers", "name email phone");

        return res
            .status(200)
            .json(new ApiResponse(200, salesRep, "Customer reassigned successfully"));

    } catch (error) {
        console.error("Error adding customer to sales rep:", error);
        if (error instanceof ApiError) throw error;
        throw new ApiError(
            error.statusCode || 500,
            error.message || "Failed to add customer to sales representative"
        );
    }
};

// Remove Customer from Sales Rep
export const removeCustomerFromSalesRep = async (req, res) => {
    try {
        const { id, customerId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(customerId)) {
            throw new ApiError(400, "Invalid customer ID");
        }

        const salesRep = await SalesRep.findById(id);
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

        // const cookieOptions = {
        //     httpOnly: true,
        //     sameSite: "lax", // works on HTTP
        //     path: "/",
        // };

        const cookieOptions = {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/",
            domain: ".pointaustralia.com.au",
            maxAge: 7 * 24 * 60 * 60 * 1000,
        };

        res
            // .cookie("accessToken", accessToken, process.env.COOKIE_OPTIONS)
            // .cookie("refreshToken", refreshToken, process.env.COOKIE_OPTIONS)
            .cookie("accessToken", accessToken, cookieOptions)
            .cookie("refreshToken", refreshToken, cookieOptions)
            .json(new ApiResponse(200, user, "User fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};


export const getSalesRepByCustomer = async (req, res) => {
    try {
        const { customerId } = req.params;

        // ✅ Check if the customer exists
        const customer = await User.findById(customerId);
        if (!customer) {
            throw new ApiError(404, "Customer not found");
        }

        // ✅ Find the SalesRep whose customers array contains this customer's ObjectId
        const salesRep = await SalesRep.findOne({ customers: customerId }).populate(
            "customers",
            "name email phone"
        );

        if (!salesRep) {
            throw new ApiError(404, "Sales representative not found for this customer");
        }

        return res
            .status(200)
            .json(
                new ApiResponse(
                    200,
                    salesRep,
                    "Sales representative retrieved successfully"
                )
            );
    } catch (error) {
        console.error("Error fetching sales rep for customer:", error);
        if (error instanceof ApiError) {
            throw error;
        }
        throw new ApiError(
            error.statusCode || 500,
            error.message || "Failed to retrieve sales representative"
        );
    }
};
