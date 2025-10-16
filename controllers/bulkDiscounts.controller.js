import BulkDiscount from "../models/bulkDiscounts.schema.js";

import Product from '../models/products.schema.js';
import User from '../models/user.schema.js';
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import mongoose from "mongoose";

// Create Bulk Discount
export const createBulkDiscount = async (req, res) => {
  try {
    const { name, product, customers, discount } = req.body;

    // Validation
    if (!name || !product || !customers || !discount) {
      throw new ApiError(400, 'All fields are required');
    }

    if (discount <= 0 || discount > 100) {
      throw new ApiError(400, 'Discount must be between 1 and 100');
    }

    const bulkDiscount = new BulkDiscount({
      name,
      product,
      customers,
      discount
    });

    await bulkDiscount.save();

    return res.status(201).json(
      new ApiResponse(201, bulkDiscount, "Bulk discount created successfully")
    );

  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(error.statusCode || 500, error.message || "Failed to create bulk discount");
  }
};

// Get All Bulk Discounts
export const getAllBulkDiscounts = async (req, res) => {
  try {
    const bulkDiscounts = await BulkDiscount.find()
      .populate('product')
      .sort({ createdAt: -1 });

    return res.status(200).json(
      new ApiResponse(200, bulkDiscounts, "Bulk discounts retrieved successfully")
    );

  } catch (error) {
    throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve bulk discounts");
  }
};

// Get Bulk Discount by ID
export const getBulkDiscountById = async (req, res) => {
  try {
    const { id } = req.params;

    const bulkDiscount = await BulkDiscount.findById(id)
      .populate('product')
      .populate('customers');

    if (!bulkDiscount) {
      throw new ApiError(404, "Bulk discount not found");
    }

    return res.status(200).json(
      new ApiResponse(200, bulkDiscount, "Bulk discount retrieved successfully")
    );

  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve bulk discount");
  }
};

// Update Bulk Discount
export const updateBulkDiscount = async (req, res) => {
  try {
    const { id } = req.params;
    const { name, product, customers, discount } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid bulk discount ID");
    }

    // Find existing bulk discount
    const existingBulkDiscount = await BulkDiscount.findById(id);
    if (!existingBulkDiscount) {
      throw new ApiError(404, "Bulk discount not found");
    }

    // Validate discount if provided
    if (discount && (discount <= 0 || discount > 100)) {
      throw new ApiError(400, 'Discount must be between 1 and 100');
    }

    // Check if product exists if provided
    if (product) {
      const productExists = await Product.findById(product);
      if (!productExists) {
        throw new ApiError(404, 'Product not found');
      }
    }

    // Check if all customers exist if provided
    if (customers && customers.length > 0) {
      const customersExist = await User.find({ _id: { $in: customers } });
      if (customersExist.length !== customers.length) {
        throw new ApiError(404, 'One or more customers not found');
      }
    }

    const updatedBulkDiscount = await BulkDiscount.findByIdAndUpdate(
      id,
      {
        ...(name && { name }),
        ...(product && { product }),
        ...(customers && { customers }),
        ...(discount && { discount })
      },
      { new: true, runValidators: true }
    ).populate('product').populate('customers');

    return res.status(200).json(
      new ApiResponse(200, updatedBulkDiscount, "Bulk discount updated successfully")
    );

  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(error.statusCode || 500, error.message || "Failed to update bulk discount");
  }
};

// Delete Bulk Discount
export const deleteBulkDiscount = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new ApiError(400, "Invalid bulk discount ID");
    }

    const bulkDiscount = await BulkDiscount.findByIdAndDelete(id);

    if (!bulkDiscount) {
      throw new ApiError(404, "Bulk discount not found");
    }

    return res.status(200).json(
      new ApiResponse(200, null, "Bulk discount deleted successfully")
    );

  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw new ApiError(error.statusCode || 500, error.message || "Failed to delete bulk discount");
  }
};

// Get Bulk Discounts by Product
export const getBulkDiscountsByProduct = async (req, res) => {
  try {
    const { productId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      throw new ApiError(400, "Invalid product ID");
    }

    const bulkDiscounts = await BulkDiscount.find({ product: productId })
      .populate('product')
      .populate('customers')
      .sort({ createdAt: -1 });

    return res.status(200).json(
      new ApiResponse(200, bulkDiscounts, "Bulk discounts for product retrieved successfully")
    );

  } catch (error) {
    throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve bulk discounts for product");
  }
};

// Get Bulk Discounts by Customer
export const getBulkDiscountsByCustomer = async (req, res) => {
  try {
    const { customerId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new ApiError(400, "Invalid customer ID");
    }

    const bulkDiscounts = await BulkDiscount.find({ customers: customerId })
      .populate('product')
      .populate('customers')
      .sort({ createdAt: -1 });

    return res.status(200).json(
      new ApiResponse(200, bulkDiscounts, "Bulk discounts for customer retrieved successfully")
    );

  } catch (error) {
    throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve bulk discounts for customer");
  }
};

export const getCustomerByBulkDiscountId = async (req, res) => {
  try {
    const { bulkDiscountId } = req.params;

    const bulkDiscount = await BulkDiscount.findById(bulkDiscountId).populate('customers');

    if (!bulkDiscount) {
      throw new ApiError(404, "Bulk discount not found");
    }

    return res.status(200).json(
      new ApiResponse(200, bulkDiscount.customers, "Customer retrieved successfully")
    );


  } catch (error) {
    throw new ApiError(error.statusCode || 500, error.message || "Failed to retrieve customer");
  }
}

export const removeCustomerFromBulkDiscount = async (req, res) => {
  try {
    const { bulkDiscountId, customerId } = req.params;

    const bulkDiscount = await BulkDiscount.findById(bulkDiscountId);

    if (!bulkDiscount) {
      throw new ApiError(404, "Bulk discount not found");
    }

    if (!bulkDiscount.customers.includes(customerId)) {
      throw new ApiError(404, "Customer not found in bulk discount");
    }

    bulkDiscount.customers.pull(customerId);
    await bulkDiscount.save();

    return res.status(200).json(
      new ApiResponse(200, bulkDiscount, "Customer removed from bulk discount successfully")
    );

  } catch (error) {
    throw new ApiError(error.statusCode || 500, error.message || "Failed to remove customer from bulk discount");
  }
}

