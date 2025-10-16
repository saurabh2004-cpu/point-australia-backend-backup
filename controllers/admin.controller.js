import Admin from "../models/admin.schema.js";
import bcrypt from "bcrypt";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import User from "../models/user.schema.js";
import fs from "fs";
import csv from "csv-parser";
import { generateAccessAndRefreshTokens, sendEMail } from "../utils/helper.js";
import { Resend } from "resend";


const signup = async (req, res) => {
    try {
        const { email, username, password } = req.body;

        if ([email, password, username].some((field) => field?.trim() === "")) {
            throw new ApiError(400, "all fields are required")
        }

        const existing = await Admin.findOne({ email });
        if (existing) {
            return res.json(new ApiResponse(400, null, "Admin already exists"));
        }

        // const hashedPassword = await bcrypt.hash(password, 10);

        const admin = await Admin.create({
            email,
            password,
            username,
            role: "MASTER ADMIN"
        });

        const accessToken = admin.generateAccessToken();
        const refreshToken = admin.generateRefreshToken();

        admin.refreshToken = refreshToken;
        await admin.save({ validateBeforeSave: false });

        const cookieOptions = {
            httpOnly: true,
            secure: true,
        };

        return res
            .status(201)
            .cookie("accessToken", accessToken, cookieOptions)
            .cookie("refreshToken", refreshToken, cookieOptions)
            .json(new ApiResponse(200, admin, "Admin created successfully"));

    } catch (err) {
        throw new ApiError(500, err.message)
    }
};

//2. login
const loginAdmin = async (req, res) => {
    const { email, password } = req.body

    if (!password || !email) {
        throw new ApiError(400, "username or email is required")
    }

    //3. find the user
    const admin = await Admin.findOne({
        $or: [{ email }]
    })

    if (!admin) {
        throw new ApiError(404, "user does not exist !")
    }

    //4. password check
    const isPasswordValid = await bcrypt.compare(password, admin.password)

    if (!isPasswordValid) {
        throw new ApiError(401, "password does not correct !")
    }

    const accessToken = admin.generateAccessToken();
    const refreshToken = admin.generateRefreshToken();

    admin.refreshToken = refreshToken;
    await admin.save({ validateBeforeSave: false });

    //6. send cookie
    const loggedInAdmin = await Admin.findById(admin._id).
        select("-password -refreshToken")

    const options = {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production', // true in production, false in development
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        domain: process.env.NODE_ENV === 'production' ? '.thesocio.in' : undefined,
        maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
    }

    return res
        .status(200)
        .cookie("accessToken", accessToken, options)
        .cookie("refreshToken", refreshToken, options)
        .json(
            new ApiResponse(
                200, {
                user: loggedInAdmin, accessToken, refreshToken
            },
                "User LoggedIn Successfully"
            )
        )

}

// 3.logout
const logout = async (req, res) => {
    try {
        await User.findByIdAndUpdate(
            req.admin._id,
            {
                $unset: {
                    refreshToken: 1   //removes the field from document
                }
            },
            {
                new: true
            }
        )
        const options = {
            httpOnly: true,
            secure: true,
        }

        return res
            .status(200)
            .clearCookie("accessToken", options)
            .clearCookie("refreshToken", options)
            .json(new ApiResponse(200, {}, "User Logged Out"))
    } catch (error) {
        throw new ApiError(500, error.message)
    }


}

// 4. refresh
const refreshAccessToken = async (req, res) => {

    try {
        const incomingRefreshToken = req.cookies.refreshToken || req.body.refreshToken

        if (!incomingRefreshToken) {
            throw new ApiError(401, "unauthorized request")
        }

        const decodedToken = jwt.verify(
            incomingRefreshToken,
            process.env.REFRESH_TOKEN_SECRET
        )

        const admin = await Admin.findById(decodedToken?._id)

        if (!admin) {
            throw new ApiError(401, "invalid refresh token")
        }

        if (incomingRefreshToken !== user?.refreshToken) {
            throw new ApiError(401, "Refresh token is expired or used")
        }

        const options = {
            httpOnly: true,
            secure: true
        }

        const { accessToken, newRefreshToken } = await generateAccessAndRefreshTokens(admin._id)

        return res
            .status(200)
            .cookie("accessToken", accessToken, options)
            .cookie("refreshToken", newRefreshToken, options)
            .json(
                new ApiResponse(
                    200,
                    { accessToken, newRefreshToken },
                    "Access token refreshed"
                )
            )

    } catch (error) {
        throw new ApiError(401, error?.message || "invalid refresh token")
    }


}

// 5. change password
const changeCurrentPassword = async (req, res) => {

    const { oldPassword, newPassword } = req.body //confpassword

    if (oldPassword === newPassword) {
        throw new ApiError(400, "new password can not be same as old password")
    }

    const admin = await Admin.findById(req.user?._id)
    const isPasswordCorrect = await admin.isPasswordCorrect(oldPassword)

    if (!isPasswordCorrect) {
        throw new ApiError(400, "Invalid old password")
    }

    admin.password = newPassword
    await admin.save({ validateBeforeSave: false })

    return res
        .status(200)
        .json(new ApiResponse(200, admin, "password changed successfully"))

}

//6.get current admin
const getCurrentAdmin = async (req, res) => {

    if (!req.admin) {
        res.json(new ApiResponse(400, null, "user not found"))
    }

    return res
        .status(200)
        .json(new ApiResponse(200, req.admin, "current user fetched succusssfully"))
}


const createNewAdmin = async (req, res) => {

    const { email, password, role, username } = req.body;

    if ([email, password, role].some((field) => field?.trim() === "")) {
        throw new ApiError(400, "all fields are required")
    }

    const existing = await Admin.findOne({ email });
    if (existing) {
        return res.json(new ApiResponse(400, null, "Admin already exists"));
    }

    const admin = await Admin.create({
        username,
        email,
        password,
        role: role
    });
    const refreshToken = admin.generateRefreshToken();

    admin.refreshToken = refreshToken;
    await admin.save({ validateBeforeSave: false });

    return res
        .status(200)
        .json(new ApiResponse(200, admin, "Admin created successfully"));
}

const importUsers = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const users = [];

        fs.createReadStream(file.path)
            .pipe(csv({
                skipLines: 4, // Skip the first 4 rows (explanation, empty, labels, empty)
                headers: [
                    'Internal ID', 'ID', 'Name', 'Email', 'Phone', 'Category', 'Terms',
                    'Shipping Address 1', 'Shipping Address 2', 'Shipping Address 3',
                    'Shipping City', 'Shipping State/Province', 'Shipping Zip',
                    'Billing Address 1', 'Billing Address 2', 'Billing Address 3',
                    'Billing City', 'Billing State/Province', 'Billing Zip',
                    'Contact Name', 'Contact Email', 'Contact Phone',
                    'Primary Brand', 'Default Shipping Rate', 'Order Approval',
                    'Comments', 'Inactive'
                ],
                trim: true
            }))
            .on("data", (row) => {
                // Filter out empty rows
                if (row['Internal ID'] && row['Internal ID'] !== '') {
                    users.push(row);
                }
            })
            .on("end", async () => {
                console.log(`CSV file successfully processed. Found ${users.length} valid rows.`);

                // Process each user
                for (let i = 0; i < users.length; i++) {
                    try {
                        const userData = users[i];

                        // Check if user already exists
                        const exists = await User.findOne({ customerId: userData.ID });

                        if (exists) {
                            console.log(`Skipping existing user: ${userData.Name}`);
                            continue;
                        }

                        console.log(`Processing user: ${userData.ID}`);

                        // Create shipping address object
                        const shippingAddress = {
                            shippingAddressOne: userData['Shipping Address 1'] || '',
                            shippingAddressTwo: userData['Shipping Address 2'] || '',
                            shippingAddressThree: userData['Shipping Address 3'] || '',
                            shippingCity: userData['Shipping City'] || '',
                            shippingState: userData['Shipping State/Province'] || '',
                            shippingZip: userData['Shipping Zip'] || ''
                        };

                        // Create billing address object
                        const billingAddress = {
                            billingAddressOne: userData['Billing Address 1'] || '',
                            billingAddressTwo: userData['Billing Address 2'] || '',
                            billingAddressThree: userData['Billing Address 3'] || '',
                            billingCity: userData['Billing City'] || '',
                            billingState: userData['Billing State/Province'] || '',
                            billingZip: userData['Billing Zip'] || ''
                        };


                        // Map CSV columns to schema fields correctly
                        const newUser = new User({
                            internalId: userData['Internal ID'] || '',
                            customerId: userData['ID'], // This is 'ID' in CSV, not 'Customer ID'
                            customerName: userData['Name'], // This is 'Name' in CSV, not 'Customer Name'
                            contactName: userData['Contact Name'] || '',
                            contactEmail: userData['Contact Email'] || '',
                            customerEmail: userData['Email'], // This is 'Email' in CSV, not 'Customer Email'
                            CustomerPhoneNo: userData['Phone'], // This is 'Phone' in CSV, not 'Customer Phone No'
                            contactPhone: userData['Contact Phone'] ? parseInt(userData['Contact Phone'].replace(/\D/g, '')) || null : null,
                            category: userData['Category'] || '',
                            netTerms: parseInt(userData['Terms'].replace(/\D/g, '') || null),
                            shippingAddresses: [shippingAddress],
                            billingAddresses: [billingAddress],
                            primaryBrand: userData['Primary Brand'] || '',
                            defaultShippingRate: parseFloat(userData['Default Shipping Rate'].replace(/[^\d.]/g, '') || null),
                            orderApproval: userData['Order Approval'] || 'N/A',
                            comments: userData['Comments'] || 'No comments',
                            inactive: userData['Inactive'] === 'Yes' || userData['Inactive'] === 'true' || userData['Inactive'] === '1',
                            password: 'pass123',
                            masterPassword: 'master123',
                            refreshToken: "",
                            role: "CUSTOMER"
                        });

                        await newUser.save();
                        console.log(`Successfully created user: ${userData.Name}`);

                    } catch (err) {
                        console.error(`Error processing user ${users[i]?.ID}:`, err.message);
                        // Continue with next user instead of stopping
                        continue;
                    }
                }

                // Clean up uploaded file
                fs.unlinkSync(file.path);

                res.json(new ApiResponse(200, { importedCount: users.length }, "Users imported successfully"));
            })
            .on("error", (error) => {
                console.error("Error reading CSV file:", error.message);
                throw new ApiError(500, "Error reading CSV file");
            });

    } catch (error) {
        // Clean up uploaded file in case of error
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        console.error("Error in importUsers:", error.message);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const getAllUsers = async (req, res) => {
    try {
        const users = await User.find({}).sort({ createdAt: -1 });
        res.json(new ApiResponse(200, users, "Users fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const createSingleUser = async (req, res) => {
    try {
        const {
            customerId,
            customerName,
            contactName,
            contactEmail,
            customerEmail,
            CustomerPhoneNo,
            contactPhone,
            primaryBrand,
            defaultShippingRate,
            orderApproval,
            comments,
            category,
            netTerms,
            // Shipping address fields
            shippingAddresses,
            // Billing address fields
            billingAddresses,
            password,
            inactive,
        } = req.body;

        // Validate required fields from schema
        if (
            !customerId ||
            !customerName ||
            !contactName ||
            // !customerEmail ||
            !CustomerPhoneNo ||
            // !category ||
            !defaultShippingRate ||
            // !orderApproval ||
            // !comments ||
            !password
        ) {
            return res.status(400).json(new ApiResponse(400, null, "Missing required fields"));
        }

        // Validate shipping addresses
        if (!shippingAddresses || !shippingAddresses.length ||
            !shippingAddresses[0].shippingAddressOne ||
            !shippingAddresses[0].shippingCity ||
            !shippingAddresses[0].shippingState ||
            !shippingAddresses[0].shippingZip
        ) {
            return res.status(400).json(new ApiResponse(400, null, "Missing required shipping address fields"));
        }

        // Validate billing addresses
        if (!billingAddresses || !billingAddresses.length ||
            !billingAddresses[0].billingAddressOne ||
            !billingAddresses[0].billingCity ||
            !billingAddresses[0].billingState
        ) {
            return res.status(400).json(new ApiResponse(400, null, "Missing required billing address fields"));
        }

        // Check for unique fields
        const existingUser = await User.findOne({
            $or: [
                { customerEmail },
                { CustomerPhoneNo },
                { customerId }
            ],
        });

        if (existingUser) {
            return res.json(new ApiResponse(400, null, "User already exists with same email/phone/customerId"));
        }

        // Create user with proper schema structure
        const user = await User.create({
            customerId,
            customerName,
            contactName,
            contactEmail,
            customerEmail,
            CustomerPhoneNo,
            contactPhone,
            primaryBrand,
            defaultShippingRate,
            orderApproval,
            comments,
            category,
            netTerms,
            shippingAddresses, // Array of shipping addresses
            billingAddresses,  // Array of billing addresses
            password,
            inactive: inactive || false,
            role: "CUSTOMER"
        });

        if (!user) {
            return res.json(new ApiResponse(400, null, "Failed to create user"));
        }

        // Generate tokens
        const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(user._id);

        user.refreshToken = refreshToken;
        await user.save({ validateBeforeSave: false });

        // Remove sensitive information before sending response
        const userResponse = user.toObject();
        delete userResponse.password;
        delete userResponse.refreshToken;

        return res.json(new ApiResponse(200, userResponse, "User registered successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

const deleteUser = async (req, res) => {
    try {
        const user = await User.findByIdAndDelete(req.params.id);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        res.json(new ApiResponse(200, user, "User deleted successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

const getUser = async (req, res) => {
    try {
        const user = await User.findById(req.params.id);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        res.json(new ApiResponse(200, user, "User fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

const updateUserDetails = async (req, res) => {
    try {
        const user = await User.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        res.json(new ApiResponse(200, user, "User updated successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// const exportUsersToCSV = async (req, res) => {
//     try {
//         // Fetch all users from the database
//         const users = await User.find({}).sort({ internalId: 1 });

//         if (!users || users.length === 0) {
//             return res.status(404).json(new ApiResponse(404, null, "No users found to export"));
//         }

//         // Create CSV headers exactly matching the original format
//         const csvHeaders = [
//             'Text Field', 'Unique Customer ID', 'Customer Name', '', '', 'Dropdown Menu', 'Net Terms',
//             '', '', '', '', '', '', '', '', '', '', '', '',
//             'Contact name', 'Contact Email', 'Contact Phone', 'Primary Brand', 'Default Shipping Rate',
//             'Text Field', 'Text Field', 'Tick Box'
//         ];

//         // Second row with actual column mappings
//         const columnHeaders = [
//             'Internal ID', 'ID', 'Name', 'Email', 'Phone', 'Category', 'Terms',
//             'Shipping Address 1', 'Shipping Address 2', 'Shipping Address 3',
//             'Shipping City', 'Shipping State/Province', 'Shipping Zip',
//             'Billing Address 1', 'Billing Address 2', 'Billing Address 3',
//             'Billing City', 'Billing State/Province', 'Billing Zip',
//             'Name', 'Email', 'Phone', 'Default Invoice Brand', 'Default Shipping Method',
//             'Order Approval', 'Comments', 'Inactive'
//         ];

//         // Prepare CSV content
//         let csvContent = '"Reason for multiple entries for same customer is due to contact(name,email, phone)"\n\n';

//         // Add headers
//         csvContent += csvHeaders.join(',') + '\n';
//         csvContent += columnHeaders.join(',') + '\n';

//         // Add user data
//         users.forEach(user => {
//             const row = [
//                 user.internalId || '',
//                 user.customerId || '',
//                 user.customerName || '',
//                 user.customerEmail || '',
//                 user.CustomerPhoneNo || '',
//                 user.category || '',
//                 user.netTerms || '',
//                 // Shipping Address fields
//                 user.shippingAddresses.shippingAddressOne || '',
//                 user.shippingAddresses.shippingAddressTwo || '',
//                 user.shippingAddresses.shippingAddressThree || '',
//                 user.shippingAddresses.shippingCity || '',
//                 user.shippingAddresses.shippingState || '',
//                 user.shippingAddresses.shippingZip || '',
//                 // Billing Address fields
//                 user.billingAddresses.billingAddressOne || '',
//                 user.billingAddresses.billingAddressTwo || '',
//                 user.billingAddresses.billingAddressThree || '',
//                 user.billingAddresses.billingCity || '',
//                 user.billingAddresses.billingState || '',
//                 user.billingAddresses.billingZip || '',
//                 user.contactName || '',
//                 user.contactEmail || '',
//                 user.contactPhone || '',
//                 user.primaryBrand || '',
//                 user.defaultShippingRate || '',
//                 user.orderApproval || '',
//                 user.comments || '',
//                 user.inactive ? 'Yes' : 'No'
//             ];

//             // Escape fields that might contain commas or quotes
//             const escapedRow = row.map(field => {
//                 if (typeof field === 'string' && (field.includes(',') || field.includes('"'))) {
//                     return `"${field.replace(/"/g, '""')}"`;
//                 }
//                 return field;
//             });

//             csvContent += escapedRow.join(',') + '\n';
//         });

//         // Set response headers for file download
//         res.setHeader('Content-Type', 'text/csv');
//         res.setHeader('Content-Disposition', 'attachment; filename=customer_export.csv');

//         // Send the CSV content
//         res.send(csvContent);

//     } catch (error) {
//         console.error("Error exporting users to CSV:", error.message);
//         throw new ApiError(500, "Error exporting users to CSV");
//     }
// };

const exportUsersToCSV = async (req, res) => {
    try {
        // Fetch all users from the database
        const users = await User.find({}).sort({ internalId: 1 });

        if (!users || users.length === 0) {
            return res.status(404).json(new ApiResponse(404, null, "No users found to export"));
        }

        // Prepare CSV content with exact same structure as import file
        let csvContent = '"Reason for multiple entries for same customer is due to contact(name,email, phone)"\n';
        csvContent += '\n'; // Empty line
        csvContent += 'Text Field,Unique Customer ID,Customer Name,,,Dropdown Menu,Net Terms,,,,,,,,,,,,,Contact name,Contact Email,Contact Phone,Primary Brand,Default Shipping Rate,Text Field,Text Field,Tick Box\n';
        csvContent += '\n'; // Empty line
        csvContent += 'Internal ID,ID,Name,Email,Phone,Category,Terms,Shipping Address 1,Shipping Address 2,Shipping Address 3,Shipping City,Shipping State/Province,Shipping Zip,Billing Address 1,Billing Address 2,Billing Address 3,Billing City,Billing State/Province,Billing Zip,Name,Email,Phone,Default Invoice Brand,Default Shipping Method,Order Approval ,Comments,Inactive,User Approval\n';

        // Add user data - create multiple rows for each address combination
        users.forEach(user => {
            // Get the maximum number of addresses to determine how many rows to create
            const maxAddresses = Math.max(
                user.shippingAddresses.length,
                user.billingAddresses.length,
                1 // At least one row per user
            );

            for (let i = 0; i < maxAddresses; i++) {
                const shippingAddr = user.shippingAddresses[i] || user.shippingAddresses[0] || {};
                const billingAddr = user.billingAddresses[i] || user.billingAddresses[0] || {};

                const row = [
                    user.internalId || '',
                    user.customerId || '',
                    user.customerName || '',
                    user.customerEmail || '',
                    user.CustomerPhoneNo || '',
                    user.category || '',
                    user.netTerms || '',
                    // Shipping Address fields - use first address or empty if none
                    shippingAddr.shippingAddressOne || '',
                    shippingAddr.shippingAddressTwo || '',
                    shippingAddr.shippingAddressThree || '',
                    shippingAddr.shippingCity || '',
                    shippingAddr.shippingState || '',
                    shippingAddr.shippingZip || '',
                    // Billing Address fields - use first address or empty if none
                    billingAddr.billingAddressOne || '',
                    billingAddr.billingAddressTwo || '',
                    billingAddr.billingAddressThree || '',
                    billingAddr.billingCity || '',
                    billingAddr.billingState || '',
                    billingAddr.billingZip || '',
                    user.contactName || '',
                    user.contactEmail || '',
                    user.contactPhone || '',
                    user.primaryBrand || '', // Fixed: using maryBrand instead of primaryBrand
                    user.defaultShippingRate || '',
                    user.orderApproval || '',
                    user.comments || '',
                    user.inactive ? 'Yes' : 'No',
                    user.userApproval ? 'Approved' : 'Not Approved'
                ];

                // Escape fields that might contain commas, quotes, or newlines
                const escapedRow = row.map(field => {
                    if (typeof field === 'string') {
                        // Handle multi-line fields (like comments)
                        const cleanedField = field.replace(/\n/g, ' ').replace(/\r/g, '');
                        if (cleanedField.includes(',') || cleanedField.includes('"') || cleanedField.includes('\n')) {
                            return `"${cleanedField.replace(/"/g, '""')}"`;
                        }
                        return cleanedField;
                    }
                    return field;
                });

                csvContent += escapedRow.join(',') + '\n';
            }
        });

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=customer_export_${Date.now()}.csv`);

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error("Error exporting users to CSV:", error.message);
        throw new ApiError(500, "Error exporting users to CSV");
    }
};

const changeUsersPassword = async (req, res) => {

    const userId = req.params.id
    const { newPassword } = req.body

    try {
        const user = await User.findById(userId)

        if (!user) throw new ApiError(404, "User not found")

        const hashedPassword = await bcrypt.hash(newPassword, 10)

        user.password = hashedPassword
        await user.save()
        res.json(new ApiResponse(200, user, "Password changed successfully"))

    } catch (error) {
        throw new ApiError(500, error.message)
    }
}

const getUserByCustomerId = async (req, res) => {
    try {
        const user = await User.findOne({ customerId: req.params.customerId });
        if (!user) {
            return res.json(new ApiResponse(404, "User not found"));
        }
        res.json(new ApiResponse(200, user, "User fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

const getUserAddresses = async (req, res) => {
    try {
        const user = await User.findOne({ customerName: req.params.customerName });
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        const billingAddresses = user?.billingAddresses || [];
        const shippingAddresses = user?.shippingAddresses || [];

        res.json(new ApiResponse(200, { billingAddresses, shippingAddresses }, "User fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message)
    }
}


const sendPasswordResetEmail = async (req, res) => {
    const { email } = req.body

    console.log("email", email)
    try {

        const user = await User.findOne({ $or: [{ customerEmail: email }, { contactEmail: email }] });
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        const accessToken = user.generateAccessToken();
        const refreshToken = user.generateRefreshToken();

        user.refreshToken = refreshToken;
        await user.save({ validateBeforeSave: false });

        const resetLink = `http://localhost:5173/reset-password?accessToken=${accessToken}`;

        const response = await sendEMail(email, "Password Reset", resetLink)

        if (!response) {
            throw new ApiError(500, "someonething went wrong while sending email")
        }

        res.json(new ApiResponse(200, user, "Email sent successfully"));

    } catch (error) {
        throw new ApiError(500, error.message);
    }
};


const changePassword = async (req, res) => {
    const { newPassword } = req.body

    if (!newPassword) {
        throw new ApiError(400, "all fields are required")
    }
    try {
        const user = await User.findById(req.user._id)

        if (!user) {
            throw new ApiError(404, "User not found")
        }

        user.password = newPassword
        await user.save({ validateBeforeSave: false })

        return res
            .status(200)
            .json(new ApiResponse(200, user, "password changed successfully"))

    } catch (error) {
        throw new ApiError(500, error.message)
    }
}

const getUnappriovedCustomers = async (req, res) => {
    try {
        const users = await User.find({ userApproval: false })

        if (!users) {
            throw new ApiError(404, "Users not found")
        }

        res.json(new ApiResponse(200, users, "Users fetched successfully"))
    } catch (error) {
        throw new ApiError(500, error.message)
    }
}

const addNewShippingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const newAddress = req.body;
        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        user.shippingAddresses.push(newAddress);
        await user.save();
        res.json(new ApiResponse(200, user, "Shipping address added successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const addNewBillingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const newAddress = req.body;

        console.log("userId, newAddress", userId, newAddress);
        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        user.billingAddresses.push(newAddress);
        await user.save();
        res.json(new ApiResponse(200, user, "Billing address added successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const removeShippingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const addressId = req.params.addressId;
        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        user.shippingAddresses = user.shippingAddresses.filter(address => address._id.toString() !== addressId);
        await user.save();
        res.json(new ApiResponse(200, user, "Shipping address removed successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const removeBillingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const addressId = req.params.addressId;
        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        user.billingAddresses = user.billingAddresses.filter(address => address._id.toString() !== addressId);
        await user.save();
        res.json(new ApiResponse(200, user, "Billing address removed successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const updateShippingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const addressId = req.params.addressId;
        const updatedAddress = req.body;
        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        const addressIndex = user.shippingAddresses.findIndex(address => address._id.toString() === addressId);
        if (addressIndex === -1) {
            throw new ApiError(404, "Shipping address not found");
        }
        user.shippingAddresses[addressIndex] = updatedAddress;
        await user.save();
        res.json(new ApiResponse(200, user, "Shipping address updated successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const updateBillingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const addressId = req.params.addressId;
        const updatedAddress = req.body;
        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }
        const addressIndex = user.billingAddresses.findIndex(address => address._id.toString() === addressId);
        if (addressIndex === -1) {
            throw new ApiError(404, "Billing address not found");
        }
        user.billingAddresses[addressIndex] = updatedAddress;
        await user.save();
        res.json(new ApiResponse(200, user, "Billing address updated successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};


export {
    signup,
    loginAdmin,
    logout,
    refreshAccessToken,
    changeCurrentPassword,
    getCurrentAdmin,
    importUsers,
    getAllUsers,
    createSingleUser,
    deleteUser,
    getUser,
    updateUserDetails,
    exportUsersToCSV,
    changeUsersPassword,
    createNewAdmin,
    getUserByCustomerId,
    getUserAddresses,
    sendPasswordResetEmail,
    changePassword,
    getUnappriovedCustomers,
    addNewShippingAddress,
    addNewBillingAddress,
    removeShippingAddress,
    removeBillingAddress,
    updateShippingAddress,
    updateBillingAddress
}