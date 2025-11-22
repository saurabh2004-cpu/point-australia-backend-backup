import AdminEmails from "../models/adminEmail.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";


const getAllAdminEmails = async (req, res) => {

    // await AdminEmails.deleteMany({});
    // return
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
        console.log("Request body:", req.body);
        console.log("Request headers:", req.headers);

        if (!req.body) {
            return res.status(400).json(
                new ApiResponse(400, null, "Request body is missing")
            );
        }

        const { email, active = true } = req.body; // Default active to true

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
            adminEmails = await AdminEmails.create({
                email: [{ email, active }]
            });
        } else {
            // Check if email already exists
            const emailExists = adminEmails.email.some(item => item.email === email);

            if (emailExists) {
                return res.status(400).json(
                    new ApiResponse(400, null, "Email already exists in admin list")
                );
            }

            // Add the new email
            adminEmails.email.push({ email, active });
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
        let newEmail, active;

        // Handle different content types
        if (req.get('Content-Type') === 'application/x-www-form-urlencoded') {
            newEmail = req.body.newEmail;
            active = req.body.active;
        } else if (req.get('Content-Type')?.includes('multipart/form-data')) {
            newEmail = req.body.newEmail;
            active = req.body.active;
        } else {
            // Handle JSON
            if (!req.body) {
                return res.status(400).json(
                    new ApiResponse(400, null, "Request body is missing")
                );
            }
            newEmail = req.body.newEmail;
            active = req.body.active;
        }

        if (!oldEmail) {
            return res.status(400).json(
                new ApiResponse(400, null, "oldEmail is required")
            );
        }

        // If newEmail is provided, validate it
        if (newEmail) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(newEmail)) {
                return res.status(400).json(
                    new ApiResponse(400, null, "Please provide a valid new email address")
                );
            }
        }

        const adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            return res.status(404).json(
                new ApiResponse(404, null, "No admin emails found")
            );
        }

        // Find the email object
        const emailIndex = adminEmails.email.findIndex(item => item.email === oldEmail);

        if (emailIndex === -1) {
            return res.status(404).json(
                new ApiResponse(404, null, "Email not found in admin list")
            );
        }

        // Check if new email already exists (if provided and different from old)
        if (newEmail && newEmail !== oldEmail) {
            const emailExists = adminEmails.email.some(item => item.email === newEmail);
            if (emailExists) {
                return res.status(400).json(
                    new ApiResponse(400, null, "New email already exists in admin list")
                );
            }
        }

        // Update the email and/or active status
        if (newEmail) {
            adminEmails.email[emailIndex].email = newEmail;
        }
        if (active !== undefined) {
            adminEmails.email[emailIndex].active = active === 'true' || active === true;
        }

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

        // Find the email object index
        const emailIndex = adminEmails.email.findIndex(item => item.email === email);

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
                new ApiResponse(200, { isAdmin: false, active: false }, "Email check completed")
            );
        }

        // Find the email object
        const emailObj = adminEmails.email.find(item => item.email === email);

        if (!emailObj) {
            return res.status(200).json(
                new ApiResponse(200, { isAdmin: false, active: false }, "Email check completed")
            );
        }

        // Return both isAdmin and active status
        return res.status(200).json(
            new ApiResponse(
                200,
                {
                    isAdmin: true,
                    active: emailObj.active
                },
                "Email check completed successfully"
            )
        );
    } catch (error) {
        console.error("Error checking admin email:", error);
        throw new ApiError(500, "Failed to check admin email");
    }
};

const bulkAddAdminEmails = async (req, res) => {
    try {
        const { emails } = req.body; // Expected format: [{ email: "test@test.com", active: true }, ...]

        if (!emails || !Array.isArray(emails) || emails.length === 0) {
            return res.status(400).json(
                new ApiResponse(400, null, "Emails array is required")
            );
        }

        // Validate all emails and structure
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        const invalidEmails = [];

        const processedEmails = emails.map((item, index) => {
            // Handle both string format and object format
            let emailStr, active;

            if (typeof item === 'string') {
                emailStr = item;
                active = true; // Default to true
            } else if (typeof item === 'object' && item.email) {
                emailStr = item.email;
                active = item.active !== undefined ? item.active : true;
            } else {
                invalidEmails.push(`Item at index ${index} is invalid`);
                return null;
            }

            if (!emailRegex.test(emailStr)) {
                invalidEmails.push(emailStr);
                return null;
            }

            return { email: emailStr, active };
        }).filter(Boolean); // Remove null entries

        if (invalidEmails.length > 0) {
            return res.status(400).json(
                new ApiResponse(400, { invalidEmails }, "Some emails are invalid")
            );
        }

        let adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            adminEmails = await AdminEmails.create({ email: processedEmails });
        } else {
            // Filter out duplicates
            const newEmails = processedEmails.filter(
                item => !adminEmails.email.some(existing => existing.email === item.email)
            );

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

// New function to toggle active status
const toggleAdminEmailStatus = async (req, res) => {
    try {
        const { email } = req.params;
        const { active } = req.body;

        if (!email) {
            return res.status(400).json(
                new ApiResponse(400, null, "Email is required")
            );
        }

        if (active === undefined) {
            return res.status(400).json(
                new ApiResponse(400, null, "Active status is required")
            );
        }

        const adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            return res.status(404).json(
                new ApiResponse(404, null, "No admin emails found")
            );
        }

        // Find the email object
        const emailIndex = adminEmails.email.findIndex(item => item.email === email);

        if (emailIndex === -1) {
            return res.status(404).json(
                new ApiResponse(404, null, "Email not found in admin list")
            );
        }

        // Toggle or set the active status
        adminEmails.email[emailIndex].active = active === 'true' || active === true;
        await adminEmails.save();

        return res.status(200).json(
            new ApiResponse(200, adminEmails, "Admin email status updated successfully")
        );
    } catch (error) {
        console.error("Error toggling admin email status:", error);
        throw new ApiError(500, "Failed to toggle admin email status");
    }
};

// New function to get only active admin emails
const getActiveAdminEmails = async (req, res) => {
    try {
        const adminEmails = await AdminEmails.findOne();

        if (!adminEmails) {
            return res.status(200).json(
                new ApiResponse(200, { emails: [] }, "No admin emails found")
            );
        }

        // Filter only active emails
        const activeEmails = adminEmails.email.filter(item => item.active === true);

        return res.status(200).json(
            new ApiResponse(
                200,
                { emails: activeEmails.map(item => item.email) },
                "Active admin emails retrieved successfully"
            )
        );
    } catch (error) {
        console.error("Error getting active admin emails:", error);
        throw new ApiError(500, "Failed to retrieve active admin emails");
    }
};

export {
    getAllAdminEmails,
    addAdminEmail,
    updateAdminEmail,
    removeAdminEmail,
    checkAdminEmail,
    bulkAddAdminEmails,
    toggleAdminEmailStatus,
    getActiveAdminEmails
};