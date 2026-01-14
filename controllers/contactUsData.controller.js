import ContactUsData from '../models/contactUsData.schema.js';
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import { buildHtmlTemplateContactUs, sendMail } from '../utils/helper.js';
import axios from 'axios';


// Create new contact us entry
const createContactUs = async (req, res) => {

    const { captchaToken } = req.body

    if (!captchaToken) {
        return res.status(400).json({ message: "Captcha token missing" })
    }

    // Verify captcha
    const googleResponse = await axios.post(
        "https://www.google.com/recaptcha/api/siteverify",
        null,
        {
            params: {
                secret: process.env.RECAPTCHA_SECRET_KEY,
                response: captchaToken,
            },
        }
    )

    const { success, score } = googleResponse.data

    //  IMPORTANT: score check
    if (!success || score < 0.5) {
        return res.status(403).json({
            message: "Failed captcha verification",
            score,
        })
    }

    try {
        const { FullName, Company, Email, PhoneNumber, Address, Message } = req.body;

        // Validate required fields
        if (!FullName || !Company || !Email || !PhoneNumber || !Address || !Message) {
            return res.json(new ApiResponse(400, null, "All fields are required"));
        }

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(Email)) {
            return res.json(new ApiResponse(400, null, "Please provide a valid email address"));
        }

        // Create new contact us entry
        const contactUsData = new ContactUsData({
            FullName: FullName.trim(),
            Company: Company.trim(),
            Email: Email.trim().toLowerCase(),
            PhoneNumber: PhoneNumber.trim(),
            Address: Address.trim(),
            Message: Message.trim()
        });

        const savedContactUs = await contactUsData.save();

        if (!savedContactUs) {
            return res.json(new ApiResponse(400, null, "Failed to create contact us entry"));
        }

        const htmlTemplate = buildHtmlTemplateContactUs(savedContactUs);

        await sendMail("New Contact Us Entry", 'noreply@pointaustralia.com.au', htmlTemplate);

        res.json(new ApiResponse(201, savedContactUs, "Contact us entry created successfully"));

    } catch (error) {
        console.error("Error creating contact us entry:", error);

        // Handle duplicate email errors or other MongoDB errors
        if (error.code === 11000) {
            return res.json(new ApiResponse(400, null, "Email already exists"));
        }

        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get all contact us entries with pagination and filtering
const getAllContactUs = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            search,
            sortBy = 'createdAt',
            sortOrder = 'desc' // desc means newest first
        } = req.query;

        // Build match stage for filtering
        let matchStage = {};
        if (search) {
            matchStage.$or = [
                { FullName: { $regex: search, $options: 'i' } },
                { Company: { $regex: search, $options: 'i' } },
                { Email: { $regex: search, $options: 'i' } },
                { PhoneNumber: { $regex: search, $options: 'i' } }
            ];
        }

        // Calculate pagination
        const skip = (parseInt(page) - 1) * parseInt(limit);
        const limitValue = parseInt(limit);

        // Sort configuration - FIXED
        // In MongoDB: 1 = ascending (oldest first), -1 = descending (newest first)
        const sortStage = {};
        sortStage[sortBy] = sortOrder === 'desc' ? -1 : 1;

        console.log(`Sorting by ${sortBy} in ${sortOrder} order (MongoDB: ${sortStage[sortBy]})`);

        // Get contact us entries with pagination
        const contactUsEntries = await ContactUsData.find(matchStage)
            .sort(sortStage)
            .skip(skip)
            .limit(limitValue)
            .lean();

        // Log first and last created dates for debugging
        if (contactUsEntries.length > 0) {
            console.log(`Sample dates - First: ${contactUsEntries[0]?.createdAt}, Last: ${contactUsEntries[contactUsEntries.length - 1]?.createdAt}`);
        }

        // Get total count for pagination
        const totalCount = await ContactUsData.countDocuments(matchStage);
        const totalPages = Math.ceil(totalCount / limitValue);

        res.json(new ApiResponse(200, {
            contactUsEntries,
            pagination: {
                currentPage: parseInt(page),
                totalPages,
                totalCount,
                hasNext: page < totalPages,
                hasPrev: page > 1,
                limit: limitValue
            }
        }, "Contact us entries retrieved successfully"));

    } catch (error) {
        console.error("Error retrieving contact us entries:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get single contact us entry by ID
const getContactUsById = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate ID format
        if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.json(new ApiResponse(400, null, "Invalid contact us entry ID"));
        }

        const contactUsEntry = await ContactUsData.findById(id);

        if (!contactUsEntry) {
            return res.json(new ApiResponse(404, null, "Contact us entry not found"));
        }

        res.json(new ApiResponse(200, contactUsEntry, "Contact us entry retrieved successfully"));

    } catch (error) {
        console.error("Error retrieving contact us entry:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Update contact us entry
const updateContactUs = async (req, res) => {
    try {
        const { id } = req.params;
        const { FullName, Company, Email, PhoneNumber, Address, Message } = req.body;

        // Validate ID format
        if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.json(new ApiResponse(400, null, "Invalid contact us entry ID"));
        }

        // Check if contact us entry exists
        const existingEntry = await ContactUsData.findById(id);
        if (!existingEntry) {
            return res.json(new ApiResponse(404, null, "Contact us entry not found"));
        }

        // Prepare update data
        const updateData = {};
        if (FullName !== undefined) updateData.FullName = FullName.trim();
        if (Company !== undefined) updateData.Company = Company.trim();
        if (Email !== undefined) {
            // Validate email format if provided
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(Email)) {
                return res.json(new ApiResponse(400, null, "Please provide a valid email address"));
            }
            updateData.Email = Email.trim().toLowerCase();
        }
        if (PhoneNumber !== undefined) updateData.PhoneNumber = PhoneNumber.trim();
        if (Address !== undefined) updateData.Address = Address.trim();
        if (Message !== undefined) updateData.Message = Message.trim();

        // Update contact us entry
        const updatedEntry = await ContactUsData.findByIdAndUpdate(
            id,
            updateData,
            {
                new: true,
                runValidators: true
            }
        );

        if (!updatedEntry) {
            return res.json(new ApiResponse(400, null, "Failed to update contact us entry"));
        }

        res.json(new ApiResponse(200, updatedEntry, "Contact us entry updated successfully"));

    } catch (error) {
        console.error("Error updating contact us entry:", error);

        // Handle duplicate email errors
        if (error.code === 11000) {
            return res.json(new ApiResponse(400, null, "Email already exists"));
        }

        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Delete contact us entry
const deleteContactUs = async (req, res) => {
    try {
        const { id } = req.params;

        // Validate ID format
        if (!id || !id.match(/^[0-9a-fA-F]{24}$/)) {
            return res.json(new ApiResponse(400, null, "Invalid contact us entry ID"));
        }

        // Check if contact us entry exists
        const existingEntry = await ContactUsData.findById(id);
        if (!existingEntry) {
            return res.json(new ApiResponse(404, null, "Contact us entry not found"));
        }

        // Delete contact us entry
        const deletedEntry = await ContactUsData.findByIdAndDelete(id);

        if (!deletedEntry) {
            return res.json(new ApiResponse(400, null, "Failed to delete contact us entry"));
        }

        res.json(new ApiResponse(200, { deletedId: id }, "Contact us entry deleted successfully"));

    } catch (error) {
        console.error("Error deleting contact us entry:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Bulk delete contact us entries
const bulkDeleteContactUs = async (req, res) => {
    try {
        const { ids } = req.body;

        // Validate IDs
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.json(new ApiResponse(400, null, "Please provide an array of valid IDs"));
        }

        // Validate each ID format
        for (const id of ids) {
            if (!id.match(/^[0-9a-fA-F]{24}$/)) {
                return res.json(new ApiResponse(400, null, `Invalid ID format: ${id}`));
            }
        }

        // Delete multiple entries
        const deleteResult = await ContactUsData.deleteMany({
            _id: { $in: ids }
        });

        if (deleteResult.deletedCount === 0) {
            return res.json(new ApiResponse(400, null, "No contact us entries were deleted"));
        }

        res.json(new ApiResponse(200, {
            deletedCount: deleteResult.deletedCount,
            deletedIds: ids
        }, `${deleteResult.deletedCount} contact us entries deleted successfully`));

    } catch (error) {
        console.error("Error in bulk delete:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Get contact us statistics
const getContactUsStats = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        let matchStage = {};
        if (startDate || endDate) {
            matchStage.createdAt = {};
            if (startDate) matchStage.createdAt.$gte = new Date(startDate);
            if (endDate) matchStage.createdAt.$lte = new Date(endDate);
        }

        // Get total count
        const totalEntries = await ContactUsData.countDocuments(matchStage);

        // Get entries by date (last 30 days)
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const recentEntries = await ContactUsData.countDocuments({
            createdAt: { $gte: thirtyDaysAgo }
        });

        // Get entries by company (top 5 companies)
        const companiesStats = await ContactUsData.aggregate([
            { $match: matchStage },
            {
                $group: {
                    _id: "$Company",
                    count: { $sum: 1 }
                }
            },
            { $sort: { count: -1 } },
            { $limit: 5 }
        ]);

        // Get monthly entries for the current year
        const currentYear = new Date().getFullYear();
        const monthlyStats = await ContactUsData.aggregate([
            {
                $match: {
                    createdAt: {
                        $gte: new Date(`${currentYear}-01-01`),
                        $lte: new Date(`${currentYear}-12-31`)
                    }
                }
            },
            {
                $group: {
                    _id: { $month: "$createdAt" },
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ]);

        res.json(new ApiResponse(200, {
            totalEntries,
            recentEntries,
            companies: companiesStats,
            monthlyStats,
            timeRange: {
                startDate,
                endDate
            }
        }, "Contact us statistics retrieved successfully"));

    } catch (error) {
        console.error("Error retrieving contact us statistics:", error);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

// Export contact us data as CSV
const exportContactUsData = async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        let query = {};
        if (startDate || endDate) {
            query.createdAt = {};
            if (startDate) query.createdAt.$gte = new Date(startDate);
            if (endDate) query.createdAt.$lte = new Date(endDate);
        }

        const contactUsEntries = await ContactUsData.find(query)
            .sort({ createdAt: -1 })
            .lean();

        if (contactUsEntries.length === 0) {
            return res.json(new ApiResponse(404, null, "No contact us entries found for export"));
        }

        // Create CSV header
        const headers = ['Full Name', 'Company', 'Email', 'Phone Number', 'Address', 'Message', 'Created At'];

        // Create CSV content
        let csvContent = headers.join(',') + '\n';

        for (const entry of contactUsEntries) {
            const row = [
                `"${entry.FullName?.replace(/"/g, '""') || ''}"`,
                `"${entry.Company?.replace(/"/g, '""') || ''}"`,
                `"${entry.Email?.replace(/"/g, '""') || ''}"`,
                `"${entry.PhoneNumber?.replace(/"/g, '""') || ''}"`,
                `"${entry.Address?.replace(/"/g, '""') || ''}"`,
                `"${entry.Message?.replace(/"/g, '""') || ''}"`,
                `"${entry.createdAt.toISOString()}"`
            ];
            csvContent += row.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=contact-us-data-${new Date().toISOString().split('T')[0]}.csv`);

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error('Error exporting contact us data:', error);
        throw new ApiError(500, 'Failed to export contact us data');
    }
};

export {
    createContactUs,
    getAllContactUs,
    getContactUsById,
    updateContactUs,
    deleteContactUs,
    bulkDeleteContactUs,
    getContactUsStats,
    exportContactUsData
};