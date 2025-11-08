import AdminEmails from "../models/adminEmail.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";


const getAllAdminEmails = async (req, res) => {
    try {
        const adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            // If no document exists, create one with empty array
            const newAdminEmails = await AdminEmails.create({ email: [] });
            return res.status(200).json(
                new ApiResponse(200, newAdminEmails, "Admin emails retrieved successfully")
            );
        }

        return res.status(200).json(
            new ApiResponse(200, adminEmails, "Admin emails retrieved successfully")
        );
    } catch (error) {
        console.error("Error getting admin emails:", error);
        throw new ApiError(500, "Failed to retrieve admin emails");
    }
};

const addAdminEmail = async (req, res) => {
    try {
        console.log("Request body:", req.body); // Debug log
        console.log("Request headers:", req.headers); // Debug log

        // Check if req.body exists
        if (!req.body) {
            return res.status(400).json(
                new ApiResponse(400, null, "Request body is missing")
            );
        }

        const { email } = req.body;

        if (!email) {
            return res.status(400).json(
                new ApiResponse(400, null, "Email is required")
            );
        }

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json(
                new ApiResponse(400, null, "Please provide a valid email address")
            );
        }

        // Find the admin emails document or create one if it doesn't exist
        let adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            adminEmails = await AdminEmails.create({ email: [email] });
        } else {
            // Check if email already exists
            if (adminEmails.email.includes(email)) {
                return res.status(400).json(
                    new ApiResponse(400, null, "Email already exists in admin list")
                );
            }

            // Add the new email
            adminEmails.email.push(email);
            await adminEmails.save();
        }

        return res.status(201).json(
            new ApiResponse(201, adminEmails, "Admin email added successfully")
        );
    } catch (error) {
        console.error("Error adding admin email:", error);
        throw new ApiError(500, "Failed to add admin email");
    }
};

const updateAdminEmail = async (req, res) => {
    try {
        console.log("Update - Request body:", req.body);
        console.log("Update - Content-Type:", req.get('Content-Type'));
        console.log("Update - Params:", req.params);

        const { oldEmail } = req.params;
        let newEmail;

        // Handle different content types
        if (req.get('Content-Type') === 'application/x-www-form-urlencoded') {
            newEmail = req.body.newEmail;
        } else if (req.get('Content-Type')?.includes('multipart/form-data')) {
            newEmail = req.body.newEmail;
        } else {
            // Handle JSON
            if (!req.body) {
                return res.status(400).json(
                    new ApiResponse(400, null, "Request body is missing")
                );
            }
            newEmail = req.body.newEmail;
        }

        if (!oldEmail || !newEmail) {
            return res.status(400).json(
                new ApiResponse(400, null, "Both oldEmail and newEmail are required")
            );
        }

        // Validate new email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(newEmail)) {
            return res.status(400).json(
                new ApiResponse(400, null, "Please provide a valid new email address")
            );
        }

        const adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            return res.status(404).json(
                new ApiResponse(404, null, "No admin emails found")
            );
        }

        // Check if old email exists
        const emailIndex = adminEmails.email.indexOf(oldEmail);
        if (emailIndex === -1) {
            return res.status(404).json(
                new ApiResponse(404, null, "Email not found in admin list")
            );
        }

        // Check if new email already exists (and it's not the same as old email)
        if (adminEmails.email.includes(newEmail) && newEmail !== oldEmail) {
            return res.status(400).json(
                new ApiResponse(400, null, "New email already exists in admin list")
            );
        }

        // Update the email
        adminEmails.email[emailIndex] = newEmail;
        await adminEmails.save();

        return res.status(200).json(
            new ApiResponse(200, adminEmails, "Admin email updated successfully")
        );
    } catch (error) {
        console.error("Error updating admin email:", error);
        throw new ApiError(500, "Failed to update admin email");
    }
};


const removeAdminEmail = async (req, res) => {
    try {
        const { email } = req.params;

        if (!email) {
            return res.status(400).json(
                new ApiResponse(400, null, "Email is required")
            );
        }

        const adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            return res.status(404).json(
                new ApiResponse(404, null, "No admin emails found")
            );
        }

        // Check if email exists
        const emailIndex = adminEmails.email.indexOf(email);
        if (emailIndex === -1) {
            return res.status(404).json(
                new ApiResponse(404, null, "Email not found in admin list")
            );
        }

        // Remove the email
        adminEmails.email.splice(emailIndex, 1);
        await adminEmails.save();

        return res.status(200).json(
            new ApiResponse(200, adminEmails, "Admin email removed successfully")
        );
    } catch (error) {
        console.error("Error removing admin email:", error);
        throw new ApiError(500, "Failed to remove admin email");
    }
};


const checkAdminEmail = async (req, res) => {
    try {
        const { email } = req.params;

        if (!email) {
            return res.status(400).json(
                new ApiResponse(400, null, "Email is required")
            );
        }

        const adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            return res.status(200).json(
                new ApiResponse(200, { isAdmin: false }, "Email check completed")
            );
        }

        const isAdmin = adminEmails.email.includes(email);

        return res.status(200).json(
            new ApiResponse(200, { isAdmin }, "Email check completed successfully")
        );
    } catch (error) {
        console.error("Error checking admin email:", error);
        throw new ApiError(500, "Failed to check admin email");
    }
};


const bulkAddAdminEmails = async (req, res) => {
    try {
        const { emails } = req.body;

        if (!emails || !Array.isArray(emails) || emails.length === 0) {
            return res.status(400).json(
                new ApiResponse(400, null, "Emails array is required")
            );
        }

        // Validate all emails
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const invalidEmails = emails.filter(email => !emailRegex.test(email));

        if (invalidEmails.length > 0) {
            return res.status(400).json(
                new ApiResponse(400, { invalidEmails }, "Some emails are invalid")
            );
        }

        let adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            adminEmails = await AdminEmails.create({ email: emails });
        } else {
            // Filter out duplicates
            const newEmails = emails.filter(email => !adminEmails.email.includes(email));

            if (newEmails.length === 0) {
                return res.status(400).json(
                    new ApiResponse(400, null, "All emails already exist in admin list")
                );
            }

            // Add new emails
            adminEmails.email.push(...newEmails);
            await adminEmails.save();
        }

        return res.status(201).json(
            new ApiResponse(201, adminEmails, "Admin emails added successfully")
        );
    } catch (error) {
        console.error("Error bulk adding admin emails:", error);
        throw new ApiError(500, "Failed to bulk add admin emails");
    }
};

export {
    getAllAdminEmails,
    addAdminEmail,
    updateAdminEmail,
    removeAdminEmail,
    checkAdminEmail,
    bulkAddAdminEmails
};