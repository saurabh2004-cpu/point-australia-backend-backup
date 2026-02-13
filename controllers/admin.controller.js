import Admin from "../models/admin.schema.js";
import bcrypt from "bcrypt";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import User from "../models/user.schema.js";
import fs from "fs";
import csv from "csv-parser";
import { buildHtmlTemplateForOtp, buildHtmlTemplateForResendEmailToAll, generateAccessAndRefreshTokens, sendEMail, sendMail, sendMailOtp, sendRsetPasswordEMailToAllCustomers } from "../utils/helper.js";
import PricingGroupsDiscount from "../models/pricingGroupsDiscounts.schema.js";
import PricingGroups from "../models/pricingGroups.schema.js";
import SalesRep from "../models/salesRep.schema.js";
import NetTermsList from "../models/netTermsList.schema.js";
import XLSX from 'xlsx';
import mongoose from "mongoose";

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
// new changes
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
        domain: process.env.NODE_ENV === 'production' ? '.pointaustralia.com.au' : undefined,
        maxAge: 6 * 60 * 60 * 1000 // 6 hours
    }

    return res
        .status(200)
        .cookie("adminAccessToken", accessToken, options)
        .cookie("adminRefreshToken", refreshToken, options)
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
        // const options = {
        //     httpOnly: true,
        //     secure: true,
        // }

        const options = {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production', // true in production, false in development
            sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
            domain: process.env.NODE_ENV === 'production' ? '.pointaustralia.com.au' : undefined,
            maxAge: 6 * 60 * 60 * 1000 // 6 hours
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

    if ([email, role].some((field) => field?.trim() === "")) {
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

const getAllUsers = async (req, res) => {

    // await User.updateMany(
    //     {},
    //     [
    //         {
    //             $set: {
    //                 password: "$customerId"
    //             }
    //         }
    //     ]
    // );

    const excelFilePath = 'C:\\Users\\saura\\OneDrive\\Desktop\\Customer-Password-File.xlsx';

    // Run the update function
    // await updatePasswordsFromExcel(excelFilePath);
    // return res.json(new ApiResponse(200, null, "Password update initiated"));


    try {
        const users = await User.find(
            { inactive: false }
        ).populate('netTerms').sort({ createdAt: -1 });

        if (!users || users.length === 0) {
            return res.json(new ApiResponse(404, [], "No active users found"));
        }

        res.json(new ApiResponse(200, users, "Active users fetched successfully"));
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
            markupDiscount,
            abn,
            isBillingSameAsShipping
        } = req.body;

        // Validate required fields from schema
        if (
            !customerId ||
            !customerName ||
            !contactName ||
            // !customerEmail ||
            !CustomerPhoneNo
            // !category ||
            // !defaultShippingRate
            // !orderApproval ||
            // !comments ||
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
                { customerId },
            ],
        });

        if (existingUser) {
            return res.json(new ApiResponse(400, null, "User already exists with same E-mail or customer ID"));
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
            role: "CUSTOMER",
            markupDiscount,
            country: "Australia",
            state: billingAddresses[0].billingState || "N/A",
            postcode: billingAddresses[0].billingZip || "NA",
            abn,
        });

        if (!user) {
            return res.json(new ApiResponse(400, null, "Failed to create user"));
        }

        // If markupDiscount is provided, update any pricing group discounts that include this user
        if (markupDiscount) {
            try {
                // Validate the markupDiscount format
                const percentageValue = parseFloat(markupDiscount.toString().replace(/[+-]/g, ''));
                if (!isNaN(percentageValue) && percentageValue > 0 && percentageValue <= 100) {

                    // Find all pricing group discounts that include this customer
                    const pricingGroupDiscounts = await PricingGroupsDiscount.find({
                        'customers.user': user._id
                    });

                    if (pricingGroupDiscounts.length > 0) {
                        // Update the percentage for this customer in all pricing group discounts
                        const updatePromises = pricingGroupDiscounts.map(async (discount) => {
                            // Update the specific customer's percentage in the array
                            const updatedCustomers = discount.customers.map(customer => {
                                if (customer.user.toString() === user._id.toString()) {
                                    return {
                                        ...customer.toObject(),
                                        percentage: markupDiscount
                                    };
                                }
                                return customer;
                            });

                            // Update the pricing group discount
                            return PricingGroupsDiscount.findByIdAndUpdate(
                                discount._id,
                                {
                                    customers: updatedCustomers
                                },
                                { new: true }
                            );
                        });

                        await Promise.all(updatePromises);
                        console.log(`Updated ${pricingGroupDiscounts.length} pricing group discounts for customer ${customerId} with percentage: ${markupDiscount}`);
                    } else {
                        console.log(`Customer ${customerId} is not part of any pricing group discounts`);
                    }
                } else {
                    console.log(`Invalid markupDiscount value: ${markupDiscount}`);
                }
            } catch (updateError) {
                console.error('Error updating pricing group discounts:', updateError);
                // Don't throw error here, just log it and continue with user creation
            }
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
    console.log("get customer requesttt ", req.params.id)
    const Id = req.params.id
    try {

        let user = null
        if (mongoose.Types.ObjectId.isValid(Id)) {
            user = await User.findById(Id);
        }

        if (!user) {
            user = await User.findOne({
                customerId: Id
            })
        }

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
        const { id } = req.params;
        const updateData = req.body;

        console.log("Update data received:", updateData);

        // Find the existing user first
        const existingUser = await User.findById(id);
        if (!existingUser) {
            return res.json(new ApiResponse(404, null, "User not found"));
        }

        const existingOtherUser = await User.findOne({
            _id: { $ne: id }, // exclude current user
            $or: [
                { customerId: updateData.customerId },
                { email: updateData.customerEmail }
            ]
        });

        if (existingOtherUser) {
            return res.json(
                new ApiResponse(400, null, "Email or Customer ID already in use by another user")
            );
        }

        // Handle markupDiscount updates if provided
        if (updateData.markupDiscount && Array.isArray(updateData.markupDiscount)) {
            try {
                // Update each pricing group discount in the array
                const updatePromises = updateData.markupDiscount.map(async (discount) => {
                    if (discount.pricingGroup && discount.percentage !== undefined) {
                        // Find the pricing group discount document
                        const pricingGroupDiscount = await PricingGroupsDiscount.findOne({
                            'pricingGroup': discount.pricingGroup,
                            'customers.user': id
                        });

                        if (pricingGroupDiscount) {
                            // Update the percentage for this customer
                            const updatedCustomers = pricingGroupDiscount.customers.map(customer => {
                                if (customer.user.toString() === id) {
                                    return {
                                        ...customer.toObject(),
                                        percentage: discount.percentage
                                    };
                                }
                                return customer;
                            });

                            // Update the pricing group discount
                            await PricingGroupsDiscount.findByIdAndUpdate(
                                pricingGroupDiscount._id,
                                {
                                    customers: updatedCustomers
                                },
                                { new: true }
                            );

                            console.log(`Updated pricing group discount for customer ${existingUser.customerId} in group ${discount.pricingGroup} with percentage: ${discount.percentage}`);
                        } else {
                            console.log(`No pricing group discount found for customer ${existingUser.customerId} in group ${discount.pricingGroup}`);
                        }
                    }
                });

                await Promise.all(updatePromises);
                console.log(`Updated all pricing group discounts for customer ${existingUser.customerId}`);
            } catch (updateError) {
                console.error('Error updating pricing group discounts:', updateError);
                // Continue with user update even if pricing group update fails
            }
        }

        // Update the user (excluding markupDiscount from user update since it's handled separately)
        const userUpdateData = { ...updateData };
        delete userUpdateData.markupDiscount; // Remove markupDiscount as it's handled separately

        const updatedUser = await User.findByIdAndUpdate(
            id,
            {
                ...userUpdateData,
                netTerms: userUpdateData.netTerms || existingUser.netTerms,
                country: updateData.shippingAddresses[0].country || existingUser.country,
                state: updateData.shippingAddresses[0].shippingState || existingUser.state,
                postcode: updateData.shippingAddresses[0].shippingZip || existingUser.postcode
            },
            { new: true, runValidators: true }
        ).populate('markupDiscount.pricingGroup');

        if (!updatedUser) {
            return res.json(new ApiResponse(400, null, "Failed to update user"));
        }

        // Remove sensitive information before sending response
        const userResponse = updatedUser.toObject();
        delete userResponse.password;
        delete userResponse.refreshToken;

        return res.json(new ApiResponse(200, userResponse, "User updated successfully"));
    } catch (err) {
        console.error("Error in updateUserDetails:", err);
        throw new ApiError(500, err.message);
    }
};



const changeUserStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        const user = await User.findByIdAndUpdate(id, { inactive: status }, { new: true });
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        console.log("user.inactive", user.inactive)

        res.json(new ApiResponse(200, user, "User status updated successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};


// const importUsers = async (req, res) => {
//     const file = req.file;

//     if (!file) {
//         throw new ApiError(400, "No file uploaded");
//     }

//     try {
//         const users = [];
//         const processedCustomerIds = new Set();
//         const importStats = {
//             totalProcessed: 0,
//             successful: 0,
//             failed: 0,
//             errors: []
//         };

//         // Read the file content
//         const fileContent = fs.readFileSync(file.path, 'utf8');
//         const lines = fileContent.split('\n').filter(line => line.trim() !== '');

//         // Check if we have at least 1 line (header)
//         if (lines.length < 1) {
//             throw new ApiError(400, "CSV file is empty");
//         }

//         // Get headers from the first line (index 0)
//         const headerLine = lines[0];
//         const headers = [];
//         let currentHeader = '';
//         let inQuotes = false;

//         // Parse CSV header line manually to handle quoted fields
//         for (let i = 0; i < headerLine.length; i++) {
//             const char = headerLine[i];

//             if (char === '"') {
//                 inQuotes = !inQuotes;
//             } else if (char === ',' && !inQuotes) {
//                 headers.push(currentHeader.trim());
//                 currentHeader = '';
//             } else {
//                 currentHeader += char;
//             }
//         }
//         headers.push(currentHeader.trim());

//         console.log('CSV Headers:', headers);

//         // Process data rows starting from line 2 (index 1) - skip header
//         for (let i = 1; i < lines.length; i++) {
//             try {
//                 const line = lines[i];
//                 if (!line.trim()) continue;

//                 // Parse CSV line manually
//                 const columns = [];
//                 let currentColumn = '';
//                 let inQuotes = false;

//                 for (let j = 0; j < line.length; j++) {
//                     const char = line[j];

//                     if (char === '"') {
//                         inQuotes = !inQuotes;
//                     } else if (char === ',' && !inQuotes) {
//                         columns.push(currentColumn.trim());
//                         currentColumn = '';
//                     } else {
//                         currentColumn += char;
//                     }
//                 }
//                 columns.push(currentColumn.trim());

//                 // Ensure columns length matches headers length
//                 while (columns.length < headers.length) {
//                     columns.push('');
//                 }

//                 // Create user object from columns and headers
//                 const userData = {};
//                 headers.forEach((header, index) => {
//                     userData[header] = columns[index] || '';
//                 });

//                 // Use 'Unique Customer ID' as the customer ID
//                 const customerId = userData['Unique Customer ID'];

//                 if (!customerId || customerId.trim() === '') {
//                     console.log(`Skipping row ${i}: No customer ID found`);
//                     continue;
//                 }

//                 // Only process each customer ID once to avoid duplicates
//                 if (!processedCustomerIds.has(customerId)) {
//                     processedCustomerIds.add(customerId);
//                     users.push(userData);
//                 } else {
//                     console.log(`Skipping duplicate customer ID: ${customerId}`);
//                 }
//             } catch (error) {
//                 console.error(`Error parsing line ${i}:`, error.message);
//                 continue;
//             }
//         }

//         console.log(`CSV file successfully processed. Found ${users.length} unique customers.`);

//         // Process each user
//         for (let i = 0; i < users.length; i++) {
//             importStats.totalProcessed++;
//             try {
//                 const userData = users[i];

//                 const customerId = userData['Unique Customer ID'];
//                 console.log(`\n=== Processing customer: ${customerId} ${userData['Customer Name']} ===`);

//                 // Validate required fields
//                 const validationErrors = [];

//                 // FIXED: Correct column name for phone
//                 const phone = userData['Customer Phone'] || '';
//                 const email = userData['Customer Email'] || userData['Contact Email'] || '';
//                 const customerName = userData['Customer Name'] || '';

//                 console.log(`Phone from CSV: "${phone}", Email: "${email}", Name: "${customerName}"`);

//                 if (!phone || phone.trim() === '') {
//                     validationErrors.push('Phone is required');
//                 }

//                 if (!email || email.trim() === '') {
//                     validationErrors.push('Email is required');
//                 }

//                 if (!customerName || customerName.trim() === '') {
//                     validationErrors.push('Customer Name is required');
//                 }

//                 if (validationErrors.length > 0) {
//                     console.log(`❌ Validation failed for ${customerId}:`, validationErrors);
//                     importStats.failed++;
//                     importStats.errors.push({
//                         customerId,
//                         errors: validationErrors
//                     });
//                     continue;
//                 }

//                 // Process net terms
//                 let netTermsValue = null;
//                 if (userData['Net Terms'] && userData['Net Terms'].trim() !== '') {
//                     const netTermsStr = userData['Net Terms'].replace(/\(.*?\)/g, "").trim();

//                     console.log("net terms name", netTermsStr);

//                     if (netTermsStr) {
//                         const netTermsDoc = await NetTermsList.findOne({
//                             $or: [
//                                 { netTermName: netTermsStr },
//                             ]
//                         }).exec();

//                         if (netTermsDoc) {
//                             netTermsValue = netTermsDoc._id;
//                             console.log(`✓ Found net terms: ${netTermsDoc.netTermName}`);
//                         } else {
//                             console.log(`⚠️ Net terms not found for: ${netTermsStr}`);
//                         }
//                     }
//                 }

//                 // Create shipping address object
//                 const shippingAddress = {
//                     shippingAddressOne: userData['Shipping Address 1'] || 'Not Provided',
//                     shippingAddressTwo: userData['Shipping Address 2'] || '',
//                     shippingAddressThree: userData['Shipping Address 3'] || '',
//                     shippingCity: userData['Shipping City'] || 'Not Provided',
//                     shippingState: userData['Shipping State/Province'] || 'Not Provided',
//                     shippingZip: userData['Shipping Zip'] || 'Not Provided',
//                     isDefaultShippingAddress: true
//                 };

//                 // Create billing address object
//                 const billingAddress = {
//                     billingAddressOne: userData['Billing Address 1'] || userData['Shipping Address 1'] || 'Not Provided',
//                     billingAddressTwo: userData['Billing Address 2'] || userData['Shipping Address 2'] || '',
//                     billingAddressThree: userData['Billing Address 3'] || userData['Shipping Address 3'] || '',
//                     billingCity: userData['Billing City'] || userData['Shipping City'] || 'Not Provided',
//                     billingState: userData['Billing State/Province'] || userData['Shipping State/Province'] || 'Not Provided',
//                     billingZip: userData['Billing Zip'] || userData['Shipping Zip'] || 'Not Provided',
//                     isDefaultBillingAddress: true
//                 };

//                 // Dynamically process ALL pricing group levels from the CSV
//                 const markupDiscounts = [];
//                 const pricingGroupRegex = /^Pricing Group Level (\d+)$/;
//                 const discountRegex = /^Pricing Group Discount Level (\d+)$/;

//                 // First, collect all pricing group levels and their corresponding discounts
//                 const pricingGroupMap = new Map();

//                 // Loop through all headers to find pricing groups and discounts
//                 for (const header of headers) {
//                     // Check for Pricing Group Level
//                     const pricingGroupMatch = header.match(pricingGroupRegex);
//                     if (pricingGroupMatch) {
//                         const level = parseInt(pricingGroupMatch[1]);
//                         const pricingGroupName = userData[header] || '';

//                         if (pricingGroupName && pricingGroupName.trim() !== '') {
//                             pricingGroupMap.set(level, {
//                                 name: pricingGroupName.trim(),
//                                 discount: '' // Will be filled when we find the corresponding discount
//                             });
//                         }
//                     }
//                 }

//                 // Now find corresponding discounts
//                 for (const header of headers) {
//                     // Check for Pricing Group Discount Level
//                     const discountMatch = header.match(discountRegex);
//                     if (discountMatch) {
//                         const level = parseInt(discountMatch[1]);

//                         // Check if we have a pricing group for this level
//                         if (pricingGroupMap.has(level)) {
//                             const discountValue = userData[header] || '0';
//                             pricingGroupMap.get(level).discount = discountValue;
//                         }
//                     }
//                 }

//                 // Convert the map to array of markup discounts
//                 for (const [level, data] of pricingGroupMap) {
//                     if (data.name && data.discount !== '') {
//                         let percentageValue = data.discount || '0';

//                         // Remove % sign if present
//                         percentageValue = percentageValue.replace('%', '');

//                         // Ensure it starts with + or -
//                         if (!percentageValue.startsWith('+') && !percentageValue.startsWith('-')) {
//                             percentageValue = percentageValue.startsWith('-') ? percentageValue : `+${percentageValue}`;
//                         }

//                         markupDiscounts.push({
//                             pricingGroupName: data.name,
//                             percentage: percentageValue
//                         });

//                         console.log(`Added pricing group level ${level}: ${data.name} - ${percentageValue}`);
//                     }
//                 }

//                 // Alternative approach: Simple loop through possible levels (1-50)
//                 // This is a fallback if the regex approach doesn't work
//                 if (markupDiscounts.length === 0) {
//                     console.log('Using fallback approach for pricing groups...');
//                     for (let level = 1; level <= 50; level++) {
//                         const pricingGroupKey = `Pricing Group Level ${level}`;
//                         const discountKey = `Pricing Group Discount Level ${level}`;

//                         const pricingGroupName = userData[pricingGroupKey] || '';
//                         const discountValue = userData[discountKey] || '';

//                         if (pricingGroupName && pricingGroupName.trim() !== '') {
//                             let percentageValue = discountValue || '0';
//                             percentageValue = percentageValue.replace('%', '');

//                             if (!percentageValue.startsWith('+') && !percentageValue.startsWith('-')) {
//                                 percentageValue = percentageValue.startsWith('-') ? percentageValue : `+${percentageValue}`;
//                             }

//                             markupDiscounts.push({
//                                 pricingGroupName: pricingGroupName.trim(),
//                                 percentage: percentageValue
//                             });

//                             console.log(`Added pricing group level ${level} (fallback): ${pricingGroupName} - ${percentageValue}`);
//                         }
//                     }
//                 }

//                 console.log(`Total pricing groups found for ${customerId}: ${markupDiscounts.length}`);

//                 // Clean and validate phone numbers
//                 const cleanPhone = phone.replace(/\D/g, '');
//                 const contactPhone = userData['Contact Phone'] || phone;
//                 const cleanContactPhone = contactPhone.replace(/\D/g, '');

//                 console.log(`Cleaned phone: ${cleanPhone}, Contact phone: ${contactPhone}`);

//                 if (!cleanPhone || cleanPhone.length < 5) {
//                     console.log(`❌ Invalid phone number for ${customerId}: ${phone}`);
//                     importStats.failed++;
//                     importStats.errors.push({
//                         customerId,
//                         errors: ['Invalid phone number format']
//                     });
//                     continue;
//                 }

//                 // Check if user already exists by customerId or email
//                 const existingUser = await User.findOne({
//                     $or: [
//                         { customerId: customerId },
//                         { customerEmail: email.toLowerCase() }
//                     ]
//                 });

//                 if (existingUser) {
//                     console.log(`Updating existing user: ${customerId}`);

//                     try {
//                         // Update existing user
//                         existingUser.internalId = userData['Internal ID'] || existingUser.internalId;
//                         existingUser.customerId = customerId;
//                         existingUser.customerName = userData['Customer Name'] || existingUser.customerName;
//                         existingUser.contactName = userData['Contact name'] || existingUser.contactName;
//                         existingUser.contactEmail = email || existingUser.contactEmail;
//                         existingUser.customerEmail = email.toLowerCase() || existingUser.customerEmail;
//                         existingUser.CustomerPhoneNo = cleanPhone;

//                         // Clean contact phone
//                         if (cleanContactPhone && cleanContactPhone.length >= 5) {
//                             existingUser.contactPhone = parseInt(cleanContactPhone);
//                         } else {
//                             existingUser.contactPhone = null;
//                         }

//                         existingUser.category = userData['Category'] || existingUser.category;
//                         existingUser.netTerms = netTermsValue || existingUser.netTerms;

//                         // Update addresses
//                         existingUser.shippingAddresses = [shippingAddress];
//                         existingUser.billingAddresses = [billingAddress];

//                         existingUser.primaryBrand = userData['Primary Brand'] || existingUser.primaryBrand;

//                         // Process default shipping rate
//                         let defaultShippingRate = null;
//                         if (userData['Default Shipping Rate']) {
//                             const shippingRate = userData['Default Shipping Rate'];
//                             if (shippingRate.toLowerCase() === 'free') {
//                                 defaultShippingRate = '0';
//                             } else {
//                                 const rateMatch = shippingRate.match(/(\d+\.?\d*)/);
//                                 defaultShippingRate = rateMatch ? rateMatch[1] : null;
//                             }
//                         }
//                         existingUser.defaultShippingRate = defaultShippingRate || existingUser.defaultShippingRate;

//                         existingUser.orderApproval = userData['Order Approval'] || existingUser.orderApproval || 'N/A';
//                         existingUser.comments = userData['Comments'] || existingUser.comments || 'No comments';
//                         existingUser.inactive = userData['Inactive'] === 'Yes' || userData['Inactive'] === 'true' || userData['Inactive'] === '1';

//                         const updatedUser = await existingUser.save({ validateBeforeSave: false });
//                         console.log(`✓ User with ID ${customerId} updated.`);

//                         // Process pricing group discounts for existing user
//                         if (markupDiscounts.length > 0) {
//                             await processPricingGroupDiscounts(customerId, existingUser._id, markupDiscounts);
//                         } else {
//                             console.log(`No pricing groups to process for ${customerId}`);
//                         }

//                         importStats.successful++;
//                     } catch (updateError) {
//                         console.error(`❌ Error updating user ${customerId}:`, updateError.message);
//                         importStats.failed++;
//                         importStats.errors.push({
//                             customerId,
//                             errors: [updateError.message]
//                         });
//                     }
//                     continue;
//                 }

//                 console.log(`Creating new user: ${customerId}`);

//                 // Process default shipping rate for new user
//                 let defaultShippingRate = null;
//                 if (userData['Default Shipping Rate']) {
//                     const shippingRate = userData['Default Shipping Rate'];
//                     if (shippingRate.toLowerCase() === 'free') {
//                         defaultShippingRate = '0';
//                     } else {
//                         const rateMatch = shippingRate.match(/(\d+\.?\d*)/);
//                         defaultShippingRate = rateMatch ? rateMatch[1] : null;
//                     }
//                 }

//                 // Create new user
//                 const newUser = new User({
//                     internalId: userData['Internal ID'] || '',
//                     customerId: customerId,
//                     customerName: userData['Customer Name'] || '',
//                     contactName: userData['Contact name'] || userData['Customer Name'] || '',
//                     contactEmail: email || '',
//                     customerEmail: email.toLowerCase() || '',
//                     CustomerPhoneNo: cleanPhone,
//                     contactPhone: (cleanContactPhone && cleanContactPhone.length >= 5) ? parseInt(cleanContactPhone) : null,
//                     category: userData['Category'] || '',
//                     netTerms: netTermsValue,
//                     shippingAddresses: [shippingAddress],
//                     billingAddresses: [billingAddress],
//                     primaryBrand: userData['Primary Brand'] || '',
//                     defaultShippingRate: defaultShippingRate,
//                     orderApproval: userData['Order Approval'] || 'N/A',
//                     comments: userData['Comments'] || 'No comments',
//                     inactive: userData['Inactive'] === 'Yes' || userData['Inactive'] === 'true' || userData['Inactive'] === '1',
//                     password: 'pass123',
//                     masterPassword: 'master123',
//                     refreshToken: "",
//                     role: "CUSTOMER",
//                     markupDiscount: [] // Initialize empty array
//                 });

//                 const savedUser = await newUser.save();
//                 console.log(`✓ Successfully created user: ${userData['Customer Name']}`);

//                 // Process pricing group discounts for new user
//                 if (markupDiscounts.length > 0) {
//                     await processPricingGroupDiscounts(customerId, savedUser._id, markupDiscounts);
//                 } else {
//                     console.log(`No pricing groups to process for ${customerId}`);
//                 }

//                 importStats.successful++;

//             } catch (err) {
//                 console.error(`❌ Error processing user ${users[i]?.['Unique Customer ID']}:`, err.message);
//                 console.error(err.stack);
//                 importStats.failed++;
//                 importStats.errors.push({
//                     customerId: users[i]?.['Unique Customer ID'],
//                     errors: [err.message]
//                 });
//                 continue;
//             }
//         }

//         // Clean up uploaded file
//         fs.unlinkSync(file.path);

//         res.json(new ApiResponse(200, {
//             importedCount: importStats.successful,
//             importStats: importStats
//         }, `Users import completed. Successful: ${importStats.successful}, Failed: ${importStats.failed}`));

//     } catch (error) {
//         // Clean up uploaded file in case of error
//         if (file && fs.existsSync(file.path)) {
//             fs.unlinkSync(file.path);
//         }
//         console.error("Error in importUsers:", error.message);
//         throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
//     }
// };

const importUsers = async (req, res) => {
    const file = req.file;

    if (!file) {
        throw new ApiError(400, "No file uploaded");
    }

    try {
        const users = [];
        const processedCustomerIds = new Set();
        const importStats = {
            totalProcessed: 0,
            successful: 0,
            failed: 0,
            errors: []
        };

        // Read the file content
        const fileContent = fs.readFileSync(file.path, 'utf8');
        const lines = fileContent.split('\n').filter(line => line.trim() !== '');

        // Check if we have at least 1 line (header)
        if (lines.length < 1) {
            throw new ApiError(400, "CSV file is empty");
        }

        // Get headers from the first line (index 0)
        const headerLine = lines[0];
        const headers = [];
        let currentHeader = '';
        let inQuotes = false;

        // Parse CSV header line manually to handle quoted fields
        for (let i = 0; i < headerLine.length; i++) {
            const char = headerLine[i];

            if (char === '"') {
                inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
                headers.push(currentHeader.trim());
                currentHeader = '';
            } else {
                currentHeader += char;
            }
        }
        headers.push(currentHeader.trim());

        console.log('CSV Headers:', headers);

        // Check if Sales Rep column exists
        const hasSalesRepColumn = headers.includes('Sales Rep');
        console.log(`Sales Rep column exists: ${hasSalesRepColumn}`);

        // Process data rows starting from line 2 (index 1) - skip header
        for (let i = 1; i < lines.length; i++) {
            try {
                const line = lines[i];
                if (!line.trim()) continue;

                // Parse CSV line manually
                const columns = [];
                let currentColumn = '';
                let inQuotes = false;

                for (let j = 0; j < line.length; j++) {
                    const char = line[j];

                    if (char === '"') {
                        inQuotes = !inQuotes;
                    } else if (char === ',' && !inQuotes) {
                        columns.push(currentColumn.trim());
                        currentColumn = '';
                    } else {
                        currentColumn += char;
                    }
                }
                columns.push(currentColumn.trim());

                // Ensure columns length matches headers length
                while (columns.length < headers.length) {
                    columns.push('');
                }

                // Create user object from columns and headers
                const userData = {};
                headers.forEach((header, index) => {
                    userData[header] = columns[index] || '';
                });

                // Use 'Unique Customer ID' as the customer ID
                const customerId = userData['Unique Customer ID'];

                if (!customerId || customerId.trim() === '') {
                    console.log(`Skipping row ${i}: No customer ID found`);
                    continue;
                }

                // Only process each customer ID once to avoid duplicates
                if (!processedCustomerIds.has(customerId)) {
                    processedCustomerIds.add(customerId);
                    users.push(userData);
                } else {
                    console.log(`Skipping duplicate customer ID: ${customerId}`);
                }
            } catch (error) {
                console.error(`Error parsing line ${i}:`, error.message);
                continue;
            }
        }

        console.log(`CSV file successfully processed. Found ${users.length} unique customers.`);

        // Helper function to find or create sales rep
        const findOrCreateSalesRep = async (salesRepEmail) => {
            if (!salesRepEmail || salesRepEmail.trim() === '') {
                return null;
            }

            try {
                // Trim and lowercase email
                const email = salesRepEmail.trim().toLowerCase();

                // Try to find existing sales rep
                const salesRep = await SalesRep.findOne({ email: salesRepEmail });


                if (!salesRep) {
                    console.log(`Sales rep not found for email: ${email}. Customer will be created without sales rep assignment.`);
                    return null;
                }

                console.log(`Found sales rep: ${salesRep.name} (${salesRep.email})`);
                return salesRep;
            } catch (error) {
                console.error(`Error finding sales rep for email ${salesRepEmail}:`, error.message);
                return null;
            }
        };

        // Process each user
        for (let i = 0; i < users.length; i++) {
            importStats.totalProcessed++;
            try {
                const userData = users[i];

                const customerId = userData['Unique Customer ID'];
                console.log(`\n=== Processing customer: ${customerId} ${userData['Customer Name']} ===`);

                // Validate required fields
                const validationErrors = [];

                // FIXED: Correct column name for phone
                const phone = userData['Customer Phone'] || '';
                const email = userData['Customer Email'] || userData['Contact Email'] || '';
                const customerName = userData['Customer Name'] || '';

                console.log(`Phone from CSV: "${phone}", Email: "${email}", Name: "${customerName}"`);

                // if (!phone || phone.trim() === '') {
                //     validationErrors.push('Phone is required');
                // }

                if (!email || email.trim() === '') {
                    validationErrors.push('Email is required');
                }

                if (!customerName || customerName.trim() === '') {
                    validationErrors.push('Customer Name is required');
                }

                if (validationErrors.length > 0) {
                    console.log(`❌ Validation failed for ${customerId}:`, validationErrors);
                    importStats.failed++;
                    importStats.errors.push({
                        customerId,
                        errors: validationErrors
                    });
                    continue;
                }

                // Process net terms
                let netTermsValue = null;
                if (userData['Net Terms'] && userData['Net Terms'].trim() !== '') {
                    const netTermsStr = userData['Net Terms'].replace(/\(.*?\)/g, "").trim();

                    console.log("net terms name", netTermsStr);

                    if (netTermsStr) {
                        const netTermsDoc = await NetTermsList.findOne({
                            $or: [
                                { netTermName: netTermsStr },
                            ]
                        }).exec();

                        if (netTermsDoc) {
                            netTermsValue = netTermsDoc._id;
                            console.log(`✓ Found net terms: ${netTermsDoc.netTermName}, with net terms value: ${netTermsValue}`);
                        } else {
                            console.log(`⚠️ Net terms not found for: ${netTermsStr}`);
                        }
                    }
                }

                // Create shipping address object
                const shippingAddress = {
                    shippingAddressOne: userData['Shipping Address 1'] || 'Not Provided',
                    shippingAddressTwo: userData['Shipping Address 2'] || '',
                    shippingAddressThree: userData['Shipping Address 3'] || '',
                    shippingCity: userData['Shipping City'] || 'Not Provided',
                    shippingState: userData['Shipping State/Province'] || 'Not Provided',
                    shippingZip: userData['Shipping Zip'] || 'Not Provided',
                    isDefaultShippingAddress: true
                };

                // Create billing address object
                const billingAddress = {
                    billingAddressOne: userData['Billing Address 1'] || userData['Shipping Address 1'] || 'Not Provided',
                    billingAddressTwo: userData['Billing Address 2'] || userData['Shipping Address 2'] || '',
                    billingAddressThree: userData['Billing Address 3'] || userData['Shipping Address 3'] || '',
                    billingCity: userData['Billing City'] || userData['Shipping City'] || 'Not Provided',
                    billingState: userData['Billing State/Province'] || userData['Shipping State/Province'] || 'Not Provided',
                    billingZip: userData['Billing Zip'] || userData['Shipping Zip'] || 'Not Provided',
                    isDefaultBillingAddress: true
                };

                // Dynamically process ALL pricing group levels from the CSV
                const markupDiscounts = [];
                const pricingGroupRegex = /^Pricing Group Level (\d+)$/;
                const discountRegex = /^Pricing Group Discount Level (\d+)$/;

                // First, collect all pricing group levels and their corresponding discounts
                const pricingGroupMap = new Map();

                // Loop through all headers to find pricing groups and discounts
                for (const header of headers) {
                    // Check for Pricing Group Level
                    const pricingGroupMatch = header.match(pricingGroupRegex);
                    if (pricingGroupMatch) {
                        const level = parseInt(pricingGroupMatch[1]);
                        const pricingGroupName = userData[header] || '';

                        if (pricingGroupName && pricingGroupName.trim() !== '') {
                            pricingGroupMap.set(level, {
                                name: pricingGroupName.trim(),
                                discount: '' // Will be filled when we find the corresponding discount
                            });
                        }
                    }
                }

                // Now find corresponding discounts
                for (const header of headers) {
                    // Check for Pricing Group Discount Level
                    const discountMatch = header.match(discountRegex);
                    if (discountMatch) {
                        const level = parseInt(discountMatch[1]);

                        // Check if we have a pricing group for this level
                        if (pricingGroupMap.has(level)) {
                            const discountValue = userData[header] || '0';
                            pricingGroupMap.get(level).discount = discountValue;
                        }
                    }
                }

                // Convert the map to array of markup discounts
                for (const [level, data] of pricingGroupMap) {
                    if (data.name && data.discount !== '') {
                        let percentageValue = data.discount || '0';

                        // Remove % sign if present
                        percentageValue = percentageValue.replace('%', '');

                        // Ensure it starts with + or -
                        if (!percentageValue.startsWith('+') && !percentageValue.startsWith('-')) {
                            percentageValue = percentageValue.startsWith('-') ? percentageValue : `+${percentageValue}`;
                        }

                        markupDiscounts.push({
                            pricingGroupName: data.name,
                            percentage: percentageValue
                        });

                        console.log(`Added pricing group level ${level}: ${data.name} - ${percentageValue}`);
                    }
                }

                // Alternative approach: Simple loop through possible levels (1-50)
                // This is a fallback if the regex approach doesn't work
                if (markupDiscounts.length === 0) {
                    console.log('Using fallback approach for pricing groups...');
                    for (let level = 1; level <= 50; level++) {
                        const pricingGroupKey = `Pricing Group Level ${level}`;
                        const discountKey = `Pricing Group Discount Level ${level}`;

                        const pricingGroupName = userData[pricingGroupKey] || '';
                        const discountValue = userData[discountKey] || '';

                        if (pricingGroupName && pricingGroupName.trim() !== '') {
                            let percentageValue = discountValue || '0';
                            percentageValue = percentageValue.replace('%', '');

                            if (!percentageValue.startsWith('+') && !percentageValue.startsWith('-')) {
                                percentageValue = percentageValue.startsWith('-') ? percentageValue : `+${percentageValue}`;
                            }

                            markupDiscounts.push({
                                pricingGroupName: pricingGroupName.trim(),
                                percentage: percentageValue
                            });

                            console.log(`Added pricing group level ${level} (fallback): ${pricingGroupName} - ${percentageValue}`);
                        }
                    }
                }

                console.log(`Total pricing groups found for ${customerId}: ${markupDiscounts.length}`);

                // Clean and validate phone numbers
                const cleanPhone = phone.replace(/\D/g, '');
                const contactPhone = userData['Contact Phone'] || phone;
                const cleanContactPhone = contactPhone.replace(/\D/g, '');

                console.log(`Cleaned phone: ${cleanPhone}, Contact phone: ${contactPhone}`);

                if (!cleanPhone || cleanPhone.length < 5) {
                    console.log(`❌ Invalid phone number for ${customerId}: ${phone}`);
                    importStats.failed++;
                    importStats.errors.push({
                        customerId,
                        errors: ['Invalid phone number format']
                    });
                    continue;
                }

                // Process sales rep if column exists
                let salesRepData = null;
                if (hasSalesRepColumn) {
                    const salesRepEmail = userData['Sales Rep'] || '';
                    console.log(`Sales rep email from CSV: "${salesRepEmail}"`);

                    if (salesRepEmail && salesRepEmail.trim() !== '') {
                        salesRepData = await findOrCreateSalesRep(salesRepEmail);
                        if (salesRepData) {
                            console.log(`Sales rep assigned: ${salesRepData.name}`);
                        } else {
                            console.log(`No valid sales rep found for email: ${salesRepEmail}. Customer will be created without sales rep assignment.`);
                        }
                    } else {
                        console.log(`No sales rep email provided for customer ${customerId}`);
                    }
                }



                // Check if user already exists by customerId or email
                const existingUser = await User.findOne({
                    $or: [
                        { customerId: customerId },
                        { customerEmail: email.toLowerCase() }
                    ]
                }).populate('netTerms');

                if (existingUser) {
                    console.log(`Updating existing user: ${customerId}`);

                    try {
                        // Update existing user
                        existingUser.internalId = userData['Internal ID'] || existingUser.internalId;
                        existingUser.customerId = customerId;
                        existingUser.customerName = userData['Customer Name'] || existingUser.customerName;
                        existingUser.contactName = userData['Contact name'] || existingUser.contactName;
                        existingUser.contactEmail = email || existingUser.contactEmail;
                        existingUser.customerEmail = email.toLowerCase() || existingUser.customerEmail;
                        existingUser.CustomerPhoneNo = cleanPhone;

                        // Clean contact phone
                        if (cleanContactPhone && cleanContactPhone.length >= 5) {
                            existingUser.contactPhone = parseInt(cleanContactPhone);
                        } else {
                            existingUser.contactPhone = null;
                        }

                        existingUser.category = userData['Category'] || existingUser.category;
                        existingUser.netTerms = netTermsValue ? netTermsValue : existingUser.netTerm;

                        // Update addresses
                        existingUser.shippingAddresses = [shippingAddress];
                        existingUser.billingAddresses = [billingAddress];

                        existingUser.primaryBrand = userData['Primary Brand'] || existingUser.primaryBrand;



                        // Process default shipping rate
                        let defaultShippingRate = null;
                        if (userData['Default Shipping Rate']) {
                            const shippingRate = userData['Default Shipping Rate'];
                            if (shippingRate.toLowerCase() === 'free') {
                                defaultShippingRate = '0';
                            } else {
                                const rateMatch = shippingRate.match(/(\d+\.?\d*)/);
                                defaultShippingRate = rateMatch ? rateMatch[1] : null;
                            }
                        }
                        existingUser.defaultShippingRate = defaultShippingRate || existingUser.defaultShippingRate;

                        existingUser.orderApproval = userData['Order Approval'] || existingUser.orderApproval || 'N/A';
                        existingUser.comments = userData['Comments'] || existingUser.comments || 'No comments';
                        existingUser.inactive = userData['Inactive'] === 'Yes' || userData['Inactive'] === 'true' || userData['Inactive'] === '1';

                        // Save the updated user
                        const updatedUser = await existingUser.save({ validateBeforeSave: false });
                        console.log(`✓ User with ID ${customerId} updated.`);
                        // console.log("net term value", netTermsValue)
                        // console.log("updated customer net terms :", updatedUser)


                        // Update sales rep assignment if sales rep exists
                        if (salesRepData) {
                            try {
                                // Check if customer is already assigned to this sales rep
                                const isAlreadyAssigned = salesRepData.customers.includes(updatedUser._id);

                                if (!isAlreadyAssigned) {
                                    // Add customer to sales rep's customers array
                                    await SalesRep.findByIdAndUpdate(
                                        salesRepData._id,
                                        { $addToSet: { customers: updatedUser._id } },
                                        { new: true }
                                    );
                                    console.log(`✓ Customer ${customerId} assigned to sales rep ${salesRepData.name}`);
                                } else {
                                    console.log(`Customer ${customerId} is already assigned to sales rep ${salesRepData.name}`);
                                }
                            } catch (salesRepError) {
                                console.error(`Error assigning customer to sales rep:`, salesRepError.message);
                                // Don't fail the import if sales rep assignment fails
                            }
                        }

                        // Process pricing group discounts for existing user
                        if (markupDiscounts.length > 0) {
                            await processPricingGroupDiscounts(customerId, existingUser._id, markupDiscounts);
                        } else {
                            console.log(`No pricing groups to process for ${customerId}`);
                        }

                        importStats.successful++;
                    } catch (updateError) {
                        console.error(`❌ Error updating user ${customerId}:`, updateError.message);
                        importStats.failed++;
                        importStats.errors.push({
                            customerId,
                            errors: [updateError.message]
                        });
                    }
                    continue;
                }


                console.log(`Creating new user: ${customerId}`);

                // Process default shipping rate for new user
                let defaultShippingRate = null;
                if (userData['Default Shipping Rate']) {
                    const shippingRate = userData['Default Shipping Rate'];
                    if (shippingRate.toLowerCase() === 'free') {
                        defaultShippingRate = '0';
                    } else {
                        const rateMatch = shippingRate.match(/(\d+\.?\d*)/);
                        defaultShippingRate = rateMatch ? rateMatch[1] : null;
                    }
                }

                // Create new user
                const newUser = new User({
                    internalId: userData['Internal ID'] || '',
                    customerId: customerId,
                    customerName: userData['Customer Name'] || '',
                    contactName: userData['Contact name'] || userData['Customer Name'] || '',
                    contactEmail: email || '',
                    customerEmail: email.toLowerCase() || '',
                    CustomerPhoneNo: cleanPhone,
                    contactPhone: (cleanContactPhone && cleanContactPhone.length >= 5) ? parseInt(cleanContactPhone) : null,
                    category: userData['Category'] || '',
                    netTerms: netTermsValue,
                    shippingAddresses: [shippingAddress],
                    billingAddresses: [billingAddress],
                    primaryBrand: userData['Primary Brand'] || '',
                    defaultShippingRate: defaultShippingRate,
                    orderApproval: userData['Order Approval'] || 'N/A',
                    comments: userData['Comments'] || 'No comments',
                    inactive: userData['Inactive'] === 'Yes' || userData['Inactive'] === 'true' || userData['Inactive'] === '1',
                    password: 'pass123',
                    masterPassword: 'master123',
                    refreshToken: "",
                    role: "CUSTOMER",
                    markupDiscount: [] // Initialize empty array
                });

                const savedUser = await newUser.save();
                console.log(`✓ Successfully created user: ${userData['Customer Name']}`);

                // Assign to sales rep if sales rep exists
                if (salesRepData) {
                    try {
                        // Add customer to sales rep's customers array
                        await SalesRep.findByIdAndUpdate(
                            salesRepData._id,
                            { $addToSet: { customers: savedUser._id } },
                            { new: true }
                        );
                        console.log(`✓ Customer ${customerId} assigned to sales rep ${salesRepData.name}`);
                    } catch (salesRepError) {
                        console.error(`Error assigning customer to sales rep:`, salesRepError.message);
                        // Don't fail the import if sales rep assignment fails
                    }
                }

                // Process pricing group discounts for new user
                if (markupDiscounts.length > 0) {
                    await processPricingGroupDiscounts(customerId, savedUser._id, markupDiscounts);
                } else {
                    console.log(`No pricing groups to process for ${customerId}`);
                }

                importStats.successful++;

            } catch (err) {
                console.error(`❌ Error processing user ${users[i]?.['Unique Customer ID']}:`, err.message);
                console.error(err.stack);
                importStats.failed++;
                importStats.errors.push({
                    customerId: users[i]?.['Unique Customer ID'],
                    errors: [err.message]
                });
                continue;
            }
        }

        // Clean up uploaded file
        fs.unlinkSync(file.path);

        res.json(new ApiResponse(200, {
            importedCount: importStats.successful,
            importStats: importStats
        }, `Users import completed. Successful: ${importStats.successful}, Failed: ${importStats.failed}`));

    } catch (error) {
        // Clean up uploaded file in case of error
        if (file && fs.existsSync(file.path)) {
            fs.unlinkSync(file.path);
        }
        console.error("Error in importUsers:", error.message);
        throw new ApiError(error.statusCode || 500, error.message || "Internal server error");
    }
};

const processPricingGroupDiscounts = async (customerId, userId, markupDiscounts) => {
    try {
        console.log(`\n=== Starting processPricingGroupDiscounts for ${customerId} ===`);
        console.log(`Markup discounts to process:`, JSON.stringify(markupDiscounts, null, 2));

        for (const discount of markupDiscounts) {
            const { pricingGroupName, percentage } = discount;

            console.log(`\nProcessing discount: ${pricingGroupName} - ${percentage}`);

            // First, check if PricingGroups model exists
            try {
                // Find or create the pricing group
                let pricingGroupDoc = await PricingGroups.findOne({
                    name: { $regex: new RegExp(`^${pricingGroupName.trim()}$`, "i") }
                });

                if (!pricingGroupDoc) {
                    // Create new pricing group if it doesn't exist
                    const slug = pricingGroupName
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/(^-|-$)/g, '');

                    pricingGroupDoc = await PricingGroups.create({
                        name: pricingGroupName.trim(),
                        slug: slug
                    });
                    console.log(`✓ Created new pricing group: ${pricingGroupName} (ID: ${pricingGroupDoc._id})`);
                } else {
                    console.log(`✓ Found existing pricing group: ${pricingGroupName} (ID: ${pricingGroupDoc._id})`);
                }

                // Now update PricingGroupsDiscount collection
                // First check if this customer is already in any pricing group discount
                let pricingGroupDiscount = await PricingGroupsDiscount.findOne({
                    pricingGroup: pricingGroupDoc._id,
                    'customers.user': userId
                });

                if (pricingGroupDiscount) {
                    // Update existing customer percentage
                    const customerIndex = pricingGroupDiscount.customers.findIndex(
                        customer => customer.user.toString() === userId.toString()
                    );

                    if (customerIndex > -1) {
                        pricingGroupDiscount.customers[customerIndex].percentage = percentage;
                        await pricingGroupDiscount.save();
                        console.log(`✓ Updated discount for customer ${customerId}, pricing group ${pricingGroupName}`);
                    }
                } else {
                    // Check if pricing group discount document exists for this pricing group
                    let existingPricingGroupDiscount = await PricingGroupsDiscount.findOne({
                        pricingGroup: pricingGroupDoc._id
                    });

                    if (existingPricingGroupDiscount) {
                        // Add customer to existing pricing group discount
                        existingPricingGroupDiscount.customers.push({
                            user: userId,
                            percentage: percentage
                        });
                        await existingPricingGroupDiscount.save();
                        console.log(`✓ Added customer to existing pricing group discount: ${pricingGroupName}`);
                    } else {
                        // Create new pricing group discount document
                        await PricingGroupsDiscount.create({
                            pricingGroup: pricingGroupDoc._id,
                            customers: [{
                                user: userId,
                                percentage: percentage
                            }]
                        });
                        console.log(`✓ Created new pricing group discount: ${pricingGroupName}`);
                    }
                }

                // Update User collection markupDiscount array
                const user = await User.findById(userId);
                if (user) {
                    console.log(`Current user markupDiscount:`, JSON.stringify(user.markupDiscount, null, 2));

                    const existingMarkupIndex = user.markupDiscount.findIndex(
                        item => item.pricingGroup && item.pricingGroup.toString() === pricingGroupDoc._id.toString()
                    );

                    let updatedMarkupDiscount;

                    if (existingMarkupIndex > -1) {
                        // Update existing entry
                        updatedMarkupDiscount = [...user.markupDiscount];
                        updatedMarkupDiscount[existingMarkupIndex] = {
                            pricingGroup: pricingGroupDoc._id,
                            percentage: percentage
                        };
                        console.log(`Updated existing markup discount at index ${existingMarkupIndex}`);
                    } else {
                        // Add new entry
                        updatedMarkupDiscount = [
                            ...user.markupDiscount,
                            {
                                pricingGroup: pricingGroupDoc._id,
                                percentage: percentage
                            }
                        ];
                        console.log(`Added new markup discount entry`);
                    }

                    // Save the updated user
                    await User.findByIdAndUpdate(
                        userId,
                        {
                            $set: { markupDiscount: updatedMarkupDiscount }
                        },
                        { new: true }
                    );
                    console.log(`✓ Updated user markupDiscount for ${customerId} - ${pricingGroupName}`);
                }
            } catch (pgError) {
                console.error(`❌ Error with pricing group ${pricingGroupName}:`, pgError.message);
                continue;
            }
        }

        console.log(`\n✓ Completed processing pricing group discounts for ${customerId}`);
    } catch (error) {
        console.error(`\n❌ Error processing pricing group discounts for ${customerId}:`, error.message);
        console.error(error.stack);
    }
};

// const exportUsersToCSV = async (req, res) => {
//     console.log("export users request received");
//     try {
//         // Fetch all users from the database with populated pricing groups
//         const users = await User.find({ inactive: false })
//             .populate('markupDiscount.pricingGroup')
//             .sort({ internalId: 1 });

//         if (!users || users.length === 0) {
//             return res.status(404).json(new ApiResponse(404, null, "No users found to export"));
//         }

//         // Find the maximum number of pricing groups across all users
//         let maxPricingGroups = 0;
//         users.forEach(user => {
//             if (user.markupDiscount && user.markupDiscount.length > maxPricingGroups) {
//                 maxPricingGroups = user.markupDiscount.length;
//             }
//         });

//         // Prepare CSV header - single row per user
//         let csvContent = '';

//         // Create header row
//         let headerRow = [
//             'Internal ID',
//             'Unique Customer ID',
//             'Customer Name',
//             'Customer Email',
//             'Customer Phone',
//             'Category',
//             'Net Terms',
//             'Shipping Address 1',
//             'Shipping Address 2',
//             'Shipping Address 3',
//             'Shipping City',
//             'Shipping State/Province',
//             'Shipping Zip',
//             'Billing Address 1',
//             'Billing Address 2',
//             'Billing Address 3',
//             'Billing City',
//             'Billing State/Province',
//             'Billing Zip',
//             'Contact name',
//             'Contact Email',
//             'Contact Phone',
//             'Primary Brand',
//             'Default Shipping Rate',
//             'Order Approval',
//             'Comments',
//             'Inactive',
//             'Sales Rep',
//         ];

//         // Add dynamic pricing group columns
//         for (let i = 1; i <= maxPricingGroups; i++) {
//             headerRow.push(`Pricing Group Level ${i}`);
//             headerRow.push(`Pricing Group Discount Level ${i}`);
//         }

//         csvContent += headerRow.join(',') + '\n';

//         // Add user data - one row per user
//         for (const userDoc of users) {
//             const user = userDoc.toObject();

//             const netTerms = await NetTermsList.findById(user.netTerms);
//             if (netTerms) {
//                 user.netTerms = `${netTerms.netTermName} (${netTerms.daysCount} days)`;
//             } else {
//                 user.netTerms = '';
//             }

//             // Use first shipping and billing addresses
//             const shippingAddr = user.shippingAddresses.find(address => address.isDefaultShippingAddress) || {};
//             const billingAddr = user.billingAddresses.find(address => address.isDefaultBillingAddress) || {};


//             const salesRep = await SalesRep.findOne({
//                 customers: { $in: [user._id] }
//             });

//             // Base row data
//             const baseRow = [
//                 user.internalId || '',
//                 user.customerId || '',
//                 user.customerName || '',
//                 user.customerEmail || '',
//                 user.CustomerPhoneNo || '',
//                 user.category || '',
//                 user.netTerms || '',
//                 // Shipping Address fields
//                 shippingAddr.shippingAddressOne || '',
//                 shippingAddr.shippingAddressTwo || '',
//                 shippingAddr.shippingAddressThree || '',
//                 shippingAddr.shippingCity || '',
//                 shippingAddr.shippingState || '',
//                 shippingAddr.shippingZip || '',
//                 // Billing Address fields
//                 billingAddr.billingAddressOne || '',
//                 billingAddr.billingAddressTwo || '',
//                 billingAddr.billingAddressThree || '',
//                 billingAddr.billingCity || '',
//                 billingAddr.billingState || '',
//                 billingAddr.billingZip || '',
//                 // Contact fields
//                 user.contactName || '',
//                 user.contactEmail || '',
//                 user.contactPhone || '',
//                 user.primaryBrand || '',
//                 // Format default shipping rate
//                 user.defaultShippingRate === '0' ? 'Free' :
//                     (user.defaultShippingRate ? `Flat Rate $${user.defaultShippingRate}` : ''),
//                 user.orderApproval || '',
//                 user.comments || '',
//                 user.inactive ? 'Yes' : 'No',
//                 salesRep ? salesRep.email : '',
//             ];

//             // Prepare pricing groups data
//             const pricingGroupsData = [];
//             if (user.markupDiscount && user.markupDiscount.length > 0) {
//                 user.markupDiscount.forEach((discount, index) => {
//                     if (discount.pricingGroup && discount.percentage) {
//                         // Add percentage symbol and format the value
//                         let formattedPercentage = discount.percentage.toString();

//                         // Remove existing percentage symbol if present
//                         formattedPercentage = formattedPercentage.replace('%', '');

//                         // Add percentage symbol at the end
//                         if (formattedPercentage !== '') {
//                             formattedPercentage = `${formattedPercentage}%`;
//                         }

//                         pricingGroupsData.push({
//                             pricingGroup: discount.pricingGroup.name || '',
//                             priceLevel: formattedPercentage
//                         });
//                     }
//                 });
//             }

//             // Combine base row with pricing groups data
//             const row = [...baseRow];

//             // Add pricing groups to the row
//             for (let i = 0; i < maxPricingGroups; i++) {
//                 if (pricingGroupsData[i]) {
//                     row.push(pricingGroupsData[i].pricingGroup);
//                     row.push(pricingGroupsData[i].priceLevel);
//                 } else {
//                     row.push('', ''); // Empty columns for missing pricing groups
//                 }
//             }

//             // Escape fields for CSV
//             const escapedRow = row.map(field => {
//                 if (typeof field === 'string') {
//                     // Handle multi-line fields and special characters
//                     const cleanedField = field;
//                     if (cleanedField.includes(',') || cleanedField.includes('"') || cleanedField.includes('\n')) {
//                         return `"${cleanedField.replace(/"/g, '""')}"`;
//                     }
//                     return cleanedField;
//                 }
//                 return field;
//             });

//             csvContent += escapedRow.join(',') + '\n';
//         }

//         // Set response headers for file download
//         res.setHeader('Content-Type', 'text/csv');
//         res.setHeader('Content-Disposition', `attachment; filename=customers_export_${Date.now()}.csv`);

//         // Send the CSV content
//         res.send(csvContent);

//     } catch (error) {
//         console.error("Error exporting users to CSV:", error.message);
//         throw new ApiError(500, "Error exporting users to CSV");
//     }
// };

const exportUsersToCSV = async (req, res) => {
    console.log("export users request received");
    try {
        // Set a longer timeout for this response
        req.setTimeout(300000); // 5 minutes

        const users = await User.find({ inactive: false })
            .populate('markupDiscount.pricingGroup')
            .sort({ internalId: 1 })
            .lean(); // Use lean() for better performance

        if (!users || users.length === 0) {
            return res.status(404).json(new ApiResponse(404, null, "No users found to export"));
        }

        // BATCH FETCH: Get all unique netTerms IDs and fetch them at once
        const netTermsIds = [...new Set(users.map(u => u.netTerms).filter(Boolean))];
        const netTermsMap = {};
        if (netTermsIds.length > 0) {
            const netTermsList = await NetTermsList.find({ _id: { $in: netTermsIds } });
            netTermsList.forEach(nt => {
                netTermsMap[nt._id.toString()] = `${nt.netTermName} (${nt.daysCount} days)`;
            });
        }

        // BATCH FETCH: Get all sales reps at once
        const userIds = users.map(u => u._id);
        const salesReps = await SalesRep.find({ customers: { $in: userIds } });
        const salesRepMap = {};
        salesReps.forEach(sr => {
            sr.customers.forEach(customerId => {
                salesRepMap[customerId.toString()] = sr.email;
            });
        });

        // Find max pricing groups
        let maxPricingGroups = 0;
        users.forEach(user => {
            if (user.markupDiscount && user.markupDiscount.length > maxPricingGroups) {
                maxPricingGroups = user.markupDiscount.length;
            }
        });

        let csvContent = '';

        // Create header row
        let headerRow = [
            'Internal ID', 'Unique Customer ID', 'Customer Name', 'Customer Email',
            'Customer Phone', 'Category', 'Net Terms', 'Shipping Address 1',
            'Shipping Address 2', 'Shipping Address 3', 'Shipping City',
            'Shipping State/Province', 'Shipping Zip', 'Billing Address 1',
            'Billing Address 2', 'Billing Address 3', 'Billing City',
            'Billing State/Province', 'Billing Zip', 'Contact name',
            'Contact Email', 'Contact Phone', 'Primary Brand',
            'Default Shipping Rate', 'Order Approval', 'Comments',
            'Inactive', 'Sales Rep',
        ];

        for (let i = 1; i <= maxPricingGroups; i++) {
            headerRow.push(`Pricing Group Level ${i}`);
            headerRow.push(`Pricing Group Discount Level ${i}`);
        }

        csvContent += headerRow.join(',') + '\n';

        // Process users
        for (const user of users) {
            // Use the pre-fetched data
            const netTermsDisplay = user.netTerms ? (netTermsMap[user.netTerms.toString()] || '') : '';

            const shippingAddr = user.shippingAddresses?.find(a => a.isDefaultShippingAddress) || {};
            const billingAddr = user.billingAddresses?.find(a => a.isDefaultBillingAddress) || {};
            const salesRepEmail = salesRepMap[user._id.toString()] || '';

            const baseRow = [
                user.internalId || '',
                user.customerId || '',
                user.customerName || '',
                user.customerEmail || '',
                user.CustomerPhoneNo || '',
                user.category || '',
                netTermsDisplay,
                shippingAddr.shippingAddressOne || '',
                shippingAddr.shippingAddressTwo || '',
                shippingAddr.shippingAddressThree || '',
                shippingAddr.shippingCity || '',
                shippingAddr.shippingState || '',
                shippingAddr.shippingZip || '',
                billingAddr.billingAddressOne || '',
                billingAddr.billingAddressTwo || '',
                billingAddr.billingAddressThree || '',
                billingAddr.billingCity || '',
                billingAddr.billingState || '',
                billingAddr.billingZip || '',
                user.contactName || '',
                user.contactEmail || '',
                user.contactPhone || '',
                user.primaryBrand || '',
                user.defaultShippingRate === '0' ? 'Free' :
                    (user.defaultShippingRate ? `Flat Rate $${user.defaultShippingRate}` : ''),
                user.orderApproval || '',
                user.comments || '',
                user.inactive ? 'Yes' : 'No',
                salesRepEmail,
            ];

            // Pricing groups
            const pricingGroupsData = [];
            if (user.markupDiscount && user.markupDiscount.length > 0) {
                user.markupDiscount.forEach((discount) => {
                    if (discount.pricingGroup && discount.percentage) {
                        let formattedPercentage = discount.percentage.toString().replace('%', '');
                        if (formattedPercentage !== '') {
                            formattedPercentage = `${formattedPercentage}%`;
                        }
                        pricingGroupsData.push({
                            pricingGroup: discount.pricingGroup.name || '',
                            priceLevel: formattedPercentage
                        });
                    }
                });
            }

            const row = [...baseRow];
            for (let i = 0; i < maxPricingGroups; i++) {
                if (pricingGroupsData[i]) {
                    row.push(pricingGroupsData[i].pricingGroup);
                    row.push(pricingGroupsData[i].priceLevel);
                } else {
                    row.push('', '');
                }
            }

            const escapedRow = row.map(field => {
                if (typeof field === 'string') {
                    const cleanedField = field;
                    if (cleanedField.includes(',') || cleanedField.includes('"') || cleanedField.includes('\n')) {
                        return `"${cleanedField.replace(/"/g, '""')}"`;
                    }
                    return cleanedField;
                }
                return field;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=customers_export_${Date.now()}.csv`);
        res.send(csvContent);

    } catch (error) {
        console.error("Error exporting users to CSV:", error.message);
        throw new ApiError(500, "Error exporting users to CSV");
    }
};

const exportUnapprovedCustomersToCSV = async (req, res) => {
    try {
        // Fetch all unapproved users (inactive: true) from the database with populated pricing groups
        const users = await User.find({ inactive: true })
            .populate('markupDiscount.pricingGroup')
            .populate('netTerms') // Populate net terms to get the name
            .sort({ internalId: 1 });

        if (!users || users.length === 0) {
            return res.status(404).json(new ApiResponse(404, null, "No unapproved customers found to export"));
        }

        // Find the maximum number of pricing groups across all users
        let maxPricingGroups = 0;
        users.forEach(user => {
            if (user.markupDiscount && user.markupDiscount.length > maxPricingGroups) {
                maxPricingGroups = user.markupDiscount.length;
            }
        });

        // Prepare CSV content with same structure as exportUsersToCSV
        let csvContent = '';

        // Create header row - exactly the same as exportUsersToCSV
        let headerRow = [
            'Internal ID',
            'Unique Customer ID',
            'Customer Name',
            'Customer Email',
            'Customer Phone',
            'Category',
            'Net Terms',
            'Shipping Address 1',
            'Shipping Address 2',
            'Shipping Address 3',
            'Shipping City',
            'Shipping State/Province',
            'Shipping Zip',
            'Billing Address 1',
            'Billing Address 2',
            'Billing Address 3',
            'Billing City',
            'Billing State/Province',
            'Billing Zip',
            'Contact name',
            'Contact Email',
            'Contact Phone',
            'Primary Brand',
            'Default Shipping Rate',
            'Order Approval',
            'Comments',
            'Inactive'
        ];

        // Add dynamic pricing group columns
        for (let i = 1; i <= maxPricingGroups; i++) {
            headerRow.push(`Pricing Group Level ${i}`);
            headerRow.push(`Pricing Group Discount Level ${i}`);
        }

        csvContent += headerRow.join(',') + '\n';

        // Add user data - one row per user (same as exportUsersToCSV)
        for (const userDoc of users) {
            const user = userDoc.toObject();

            // Format net terms like in exportUsersToCSV
            let netTermsStr = '';
            if (user.netTerms) {
                if (typeof user.netTerms === 'object' && user.netTerms.netTermName && user.netTerms.daysCount) {
                    // Already populated from the query
                    netTermsStr = `${user.netTerms.netTermName} (${user.netTerms.daysCount} days)`;
                } else if (user.netTerms._id) {
                    // Fallback: try to find the net terms
                    const netTerms = await NetTermsList.findById(user.netTerms);
                    if (netTerms) {
                        netTermsStr = `${netTerms.netTermName} (${netTerms.daysCount} days)`;
                    }
                }
            }

            // Use first shipping and billing addresses
            // Find default addresses first, then fall back to first address
            const shippingAddr = user.shippingAddresses.find(address => address.isDefaultShippingAddress)
                || user.shippingAddresses[0]
                || {};
            const billingAddr = user.billingAddresses.find(address => address.isDefaultBillingAddress)
                || user.billingAddresses[0]
                || {};

            // Base row data - same structure as exportUsersToCSV
            const baseRow = [
                user.internalId || '',
                user.customerId || '',
                user.customerName || '',
                user.customerEmail || '',
                user.CustomerPhoneNo || '',
                user.category || '',
                netTermsStr, // Formatted net terms
                // Shipping Address fields
                shippingAddr.shippingAddressOne || '',
                shippingAddr.shippingAddressTwo || '',
                shippingAddr.shippingAddressThree || '',
                shippingAddr.shippingCity || '',
                shippingAddr.shippingState || '',
                shippingAddr.shippingZip || '',
                // Billing Address fields
                billingAddr.billingAddressOne || '',
                billingAddr.billingAddressTwo || '',
                billingAddr.billingAddressThree || '',
                billingAddr.billingCity || '',
                billingAddr.billingState || '',
                billingAddr.billingZip || '',
                // Contact fields
                user.contactName || '',
                user.contactEmail || '',
                user.contactPhone || '',
                user.primaryBrand || '',
                // Format default shipping rate exactly like exportUsersToCSV
                user.defaultShippingRate === '0' ? 'Free' :
                    (user.defaultShippingRate ? `Flat Rate $${user.defaultShippingRate}` : ''),
                user.orderApproval || '',
                user.comments || '',
                user.inactive ? 'Yes' : 'No' // This will be "Yes" for all since we're filtering by inactive: true
            ];

            // Prepare pricing groups data - same logic as exportUsersToCSV
            const pricingGroupsData = [];
            if (user.markupDiscount && user.markupDiscount.length > 0) {
                user.markupDiscount.forEach((discount, index) => {
                    if (discount.pricingGroup && discount.percentage) {
                        // Add percentage symbol and format the value
                        let formattedPercentage = discount.percentage.toString();

                        // Remove existing percentage symbol if present
                        formattedPercentage = formattedPercentage.replace('%', '');

                        // Add percentage symbol at the end
                        if (formattedPercentage !== '') {
                            formattedPercentage = `${formattedPercentage}%`;
                        }

                        pricingGroupsData.push({
                            pricingGroup: discount.pricingGroup.name || '',
                            priceLevel: formattedPercentage
                        });
                    }
                });
            }

            // Combine base row with pricing groups data
            const row = [...baseRow];

            // Add pricing groups to the row
            for (let i = 0; i < maxPricingGroups; i++) {
                if (pricingGroupsData[i]) {
                    row.push(pricingGroupsData[i].pricingGroup);
                    row.push(pricingGroupsData[i].priceLevel);
                } else {
                    row.push('', ''); // Empty columns for missing pricing groups
                }
            }

            // Escape fields for CSV - same logic as exportUsersToCSV
            const escapedRow = row.map(field => {
                if (typeof field === 'string') {
                    // Handle multi-line fields and special characters
                    const cleanedField = field;
                    if (cleanedField.includes(',') || cleanedField.includes('"') || cleanedField.includes('\n')) {
                        return `"${cleanedField.replace(/"/g, '""')}"`;
                    }
                    return cleanedField;
                }
                return field;
            });

            csvContent += escapedRow.join(',') + '\n';
        }

        // Set response headers for file download
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', `attachment; filename=unapproved_customers_export_${Date.now()}.csv`);

        // Send the CSV content
        res.send(csvContent);

    } catch (error) {
        console.error("Error exporting unapproved customers to CSV:", error.message);
        throw new ApiError(500, "Error exporting unapproved customers to CSV");
    }
};

const changeUsersPassword = async (req, res) => {

    const userId = req.params.id
    const { newPassword, sendEmail } = req.body

    try {
        const user = await User.findById(userId)

        if (!user) throw new ApiError(404, "User not found")

        user.password = newPassword
        await user.save()

        if (sendEmail) {
            sendMail(
                "Password Reset",
                user.customerEmail,
                buildHtmlTemplateForResendEmailToAll(newPassword, user.customerEmail, user.customerName)
            )
        }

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
        const user = await User.findOne({ customerId: req.params.customerId });

        if (!user) {
            return res.json(new ApiResponse(404, null, "User not found"));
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

        const resetLink = `${process.env.NEXT_FRONTEND_URL}/reset-password?accessToken=${accessToken}`;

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
        const users = await User.find({ inactive: true }).sort({ updatedAt: -1 });

        if (!users) {
            throw new ApiError(404, "Users not found")
        }

        res.json(new ApiResponse(200, users, "Users fetched successfully"))
    } catch (error) {
        throw new ApiError(500, error.message)
    }
}

const approveCustomer = async (req, res) => {
    try {
        const { id } = req.params;

        const updatedUser = await User.findByIdAndUpdate(
            id,
            { inactive: false },
            { new: true }
        );

        if (!updatedUser) {
            return res.json(new ApiResponse(404, null, "User not found"));
        }


        // await sendMail(
        //     'Account Approved',
        //     updatedUser.customerEmail,
        //     buildCustomerAccountApprovedHtmlTemplate(updatedUser.customerName, updatedUser.customerEmail)
        // );

        res.json(new ApiResponse(200, updatedUser, "User approved successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

// Add new shipping address
const addNewShippingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const newAddress = req.body;
        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        // Add the new shipping address
        user.shippingAddresses.push({
            shippingAddressOne: newAddress.shippingAddressOne,
            shippingAddressTwo: newAddress.shippingAddressTwo || '',
            shippingAddressThree: newAddress.shippingAddressThree || '',
            shippingCity: newAddress.shippingCity,
            shippingState: newAddress.shippingState,
            shippingZip: newAddress.shippingZip,
            phone: newAddress.CustomerPhoneNo || '',
            isDefaultShippingAddress: user.shippingAddresses.length === 0 // Set as default if it's the first address
        });

        await user.save();
        res.json(new ApiResponse(200, user, "Shipping address added successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

// Add new billing address
const addNewBillingAddress = async (req, res) => {
    try {
        const userId = req.params.id;
        const newAddress = req.body;

        const user = await User.findById(userId);
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        // Add the new billing address
        user.billingAddresses.push({
            billingAddressOne: newAddress.billingAddressOne,
            billingAddressTwo: newAddress.billingAddressTwo || '',
            billingAddressThree: newAddress.billingAddressThree || '',
            billingCity: newAddress.billingCity,
            billingState: newAddress.billingState,
            billingZip: newAddress.billingZip,
            phone: newAddress.CustomerPhoneNo || '',
            isDefaultBillingAddress: user.billingAddresses.length === 0 // Set as default if it's the first address
        });

        // Update phone number if provided
        // if (newAddress.CustomerPhoneNo) {
        //     user.CustomerPhoneNo = newAddress.CustomerPhoneNo;
        // }

        await user.save();
        res.json(new ApiResponse(200, user, "Billing address added successfully"));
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

        console.log("updating shipping address")

        if (!user) {
            throw new ApiError(404, "User not found");
        }
        const addressIndex = user.shippingAddresses.findIndex(address => address._id.toString() === addressId);
        if (addressIndex === -1) {
            throw new ApiError(404, "Shipping address not found");
        }

        // Update the specific shipping address fields
        user.shippingAddresses[addressIndex].shippingAddressOne = updatedAddress.shippingAddressOne;
        user.shippingAddresses[addressIndex].shippingAddressTwo = updatedAddress.shippingAddressTwo || '';
        user.shippingAddresses[addressIndex].shippingAddressThree = updatedAddress.shippingAddressThree || '';
        user.shippingAddresses[addressIndex].shippingCity = updatedAddress.shippingCity;
        user.shippingAddresses[addressIndex].shippingState = updatedAddress.shippingState;
        user.shippingAddresses[addressIndex].shippingZip = updatedAddress.shippingZip;
        user.shippingAddresses[addressIndex].phone = updatedAddress.CustomerPhoneNo || '';

        // Update phone number if provided
        // if (updatedAddress.CustomerPhoneNo) {
        //     user.CustomerPhoneNo = updatedAddress.CustomerPhoneNo;
        // }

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

        // Update the specific billing address fields
        user.billingAddresses[addressIndex].billingAddressOne = updatedAddress.billingAddressOne;
        user.billingAddresses[addressIndex].billingAddressTwo = updatedAddress.billingAddressTwo || '';
        user.billingAddresses[addressIndex].billingAddressThree = updatedAddress.billingAddressThree || '';
        user.billingAddresses[addressIndex].billingCity = updatedAddress.billingCity;
        user.billingAddresses[addressIndex].billingState = updatedAddress.billingState;
        user.billingAddresses[addressIndex].billingZip = updatedAddress.billingZip;
        user.billingAddresses[addressIndex].phone = updatedAddress.CustomerPhoneNo || '';

        // Update phone number if provided
        // if (updatedAddress.CustomerPhoneNo) {
        //     user.CustomerPhoneNo = updatedAddress.CustomerPhoneNo;
        // }

        await user.save();
        res.json(new ApiResponse(200, user, "Billing address updated successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

// Remove functions remain the same as they don't use the address data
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

const changeDefaultShippingAddress = async (req, res) => {
    try {
        const userId = req.user._id;
        const addressId = req.params.addressId;
        const user = await User.findById(userId);

        if (!user) {
            throw new ApiError(404, "User not found");
        }

        const currentDefaultShippingAddressIndex = user.shippingAddresses.findIndex(address => address.isDefaultShippingAddress);

        const newDefaultShippingAddressIndex = user.shippingAddresses.findIndex(address => address._id.toString() === addressId);

        if (currentDefaultShippingAddressIndex !== -1) {
            user.shippingAddresses[currentDefaultShippingAddressIndex].isDefaultShippingAddress = false;
        }

        if (newDefaultShippingAddressIndex !== -1) {
            user.shippingAddresses[newDefaultShippingAddressIndex].isDefaultShippingAddress = true;
        }

        await user.save();
        res.json(new ApiResponse(200, user, "Default shipping address changed successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const changeDefaultBillingAddress = async (req, res) => {
    try {
        const userId = req.user._id;
        const addressId = req.params.addressId;
        const user = await User.findById(userId);

        if (!user) {
            throw new ApiError(404, "User not found");
        }

        const currentDefaultBillingAddressIndex = user.billingAddresses.findIndex(address => address.isDefaultBillingAddress);

        const newDefaultBillingAddressIndex = user.billingAddresses.findIndex(address => address._id.toString() === addressId);

        if (currentDefaultBillingAddressIndex !== -1) {
            user.billingAddresses[currentDefaultBillingAddressIndex].isDefaultBillingAddress = false;
        }

        if (newDefaultBillingAddressIndex !== -1) {
            user.billingAddresses[newDefaultBillingAddressIndex].isDefaultBillingAddress = true;
        }

        await user.save();
        res.json(new ApiResponse(200, user, "Default billing address changed successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const getAllAdmins = async (req, res) => {
    try {
        const admins = await Admin.find({}).sort({ createdAt: -1 });

        if (!admins) {
            return res.json(new ApiResponse(404, [], "Admins not found"));
        }

        res.json(new ApiResponse(200, admins, "Admins fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const deleteAdmin = async (req, res) => {
    try {
        const admin = await Admin.findByIdAndDelete(req.params.id);

        if (!admin) {
            return res.json(new ApiResponse(404, null, "Admin not found"));
        }

        res.json(new ApiResponse(200, null, "Admin deleted successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const getAdminById = async (req, res) => {
    try {
        const admin = await Admin.findById(req.params.id);

        if (!admin) {
            return res.json(new ApiResponse(404, null, "Admin not found"));
        }

        res.json(new ApiResponse(200, admin, "Admin fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const UpdateAdmin = async (req, res) => {
    try {
        const admin = await Admin.findById(req.params.id);

        if (!admin) {
            return res.json(new ApiResponse(404, null, "Admin not found"));
        }

        const updatedAdmin = await Admin.findByIdAndUpdate(req.params.id, req.body, { new: true });

        res.json(new ApiResponse(200, updatedAdmin, "Admin updated successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const sendEmailOpt = async (req, res) => {
    const { email } = req.body;

    try {
        const admin = await Admin.findOne({ email });

        if (!admin) {
            return res.json(new ApiResponse(404, null, "Admin not found"));
        }

        if (admin.status !== "ACTIVE") {
            return res.json(new ApiResponse(400, null, "Admin account is not active"));
        }

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        const htmlTemplate = buildHtmlTemplateForOtp(otp);

        const response = await sendMailOtp("OTP", email, htmlTemplate);

        if (!response) {
            return res.json(new ApiResponse(500, null, "Failed to send OTP"));
        }

        admin.otp = otp;
        await admin.save();

        res.json(new ApiResponse(200, null, "OTP sent successfully"));

    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const verifyOtp = async (req, res) => {
    const { email, otp } = req.body;

    try {
        const admin = await Admin.findOne({ email });

        if (!admin) {
            return res.json(new ApiResponse(404, null, "Admin not found"));
        }

        if (admin.otp !== otp) {
            return res.json(new ApiResponse(400, null, "Invalid OTP"));
        }
        const accessToken = admin.generateAccessToken();
        const refreshToken = admin.generateRefreshToken();

        admin.refreshToken = refreshToken;
        admin.otp = null;
        await admin.save();


        const options = {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
            // domain: 'admin.pointaustralia.com.au',
            maxAge: 6 * 60 * 60 * 1000
        }



        return res
            .status(200)
            .cookie("adminAccessToken", accessToken, options)
            .cookie("adminRefreshToken", refreshToken, options)
            .json(
                new ApiResponse(
                    200, {
                    user: admin, accessToken, refreshToken
                },
                    "User LoggedIn Successfully"
                )
            )
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}

const getLatestCustomerId = async (req, res) => {
    try {
        const customer = await User.findOne()
            .sort({ createdAt: -1 })
            .select('customerId createdAt')
            .lean();

        let customerId = 'CUS50000';

        // Get the highest customerId, not latest created
        const latestUser = await User.findOne({
            customerId: { $regex: /^CUS\d+$/ }
        })
            .sort({ customerId: -1 })
            .select('customerId')
            .lean();

        if (latestUser?.customerId) {
            customerId = latestUser.customerId;
        }

        const prefixMatch = customerId.match(/[A-Za-z]+/);
        const numberMatch = customerId.match(/\d+/);

        const prefix = prefixMatch ? prefixMatch[0] : 'CUS';
        let numberPart = numberMatch ? parseInt(numberMatch[0], 10) : 50000;

        // Force minimum
        if (numberPart < 50000) {
            numberPart = 50000;
        }

        const newCustomerId =
            prefix + String(numberPart).padStart(numberMatch?.[0].length || 5, '0');


        if (!customer) {
            return res.json(new ApiResponse(200, null, "No sales orders found"));
        }

        res.json(new ApiResponse(200, {
            customerId: newCustomerId,
            createdAt: customer.createdAt
        }, "Latest customer id retrieved successfully"));

    } catch (error) {
        throw new ApiError(500, 'Failed to retrieve latest document number');
    }
};

const sendResetEMailToAllCustomers = async (req, res) => {

    try {
        const customers = await User.find({});

        if (!customers || customers.length === 0) return res.json(new ApiResponse(404, null, "Customers not found"))

        for (const customer of customers) {

            const accessToken = customer.generateAccessToken();
            const refreshToken = customer.generateRefreshToken();

            customer.refreshToken = refreshToken;
            customer.password = customer.customerId;
            await customer.save();

            const resetLink = `${process.env.NEXT_FRONTEND_URL}/reset-password?accessToken=${accessToken}`;
            const htmlTemplate = buildHtmlTemplateForResendEmailToAll(resetLink, customer.customerEmail, customer.customerId);

            await sendRsetPasswordEMailToAllCustomers(customer.customerEmail, "Password Reset", htmlTemplate)

        }

        res.json(new ApiResponse(200, null, "Email sent successfully"));

    } catch (error) {
        console.log("Error sending email:", error);
    }

}


// custom functions to get users created on 5 Jan 2026 and update their passwords
const getUsersCreatedOn5Jan2026 = async () => {
    const startDate = new Date("2026-01-05T00:00:00.000Z");
    const endDate = new Date("2026-01-06T23:59:59.999Z");

    const users = await User.find({
        createdAt: {
            $gte: startDate,
            $lte: endDate
        }
    });

    console.log("Users created on 5 Jan 2026:", users.length);
    console.log("customer one customerId :", users.slice(0, 10));

    res.json(new ApiResponse(200, users, "Users fetched successfully"));
};

// update password from excel sheet
async function updatePasswordsFromExcel(filePath) {
    const notFoundUsers = [];
    try {
        console.log(`Reading Excel file from: ${filePath}`);

        // Read the Excel file
        const workbook = XLSX.readFile(filePath);

        // Check available sheet names
        console.log('Available sheets:', workbook.SheetNames);

        // Based on your data, the sheet name is "Password Change 2"
        const sheetName = workbook.SheetNames.find(name =>
            name.toLowerCase().includes('password') ||
            name.toLowerCase().includes('change')
        ) || workbook.SheetNames[0];

        console.log(`Processing sheet: ${sheetName}`);

        const worksheet = workbook.Sheets[sheetName];

        // Convert to JSON
        const data = XLSX.utils.sheet_to_json(worksheet);

        console.log(`Found ${data.length} rows in the Excel file`);

        if (data.length === 0) {
            console.log('No data found in the Excel file');
            return;
        }

        // Show first few rows to verify structure
        console.log('\nSample data (first 3 rows):');
        console.log(data.slice(0, 3));

        let updatedCount = 0;
        let notFoundCount = 0;
        let errorCount = 0;

        // Process each row
        for (let i = 0; i < data.length; i++) {
            const row = data[i];

            // Try different possible column names
            const customerEmail = row['Customer Email']
            const customerId = row['Password']

            if (!customerEmail || !customerId) {
                console.log(`Row ${i + 1} - Skipping: Missing email or ID`);
                console.log('Row data:', row);
                continue;
            }

            const cleanEmail = customerEmail.toString().trim().toLowerCase();
            const cleanCustomerId = customerId.toString().trim();

            console.log(`\nProcessing row ${i + 1}: ${cleanEmail} -> ${cleanCustomerId}`);

            try {
                // Find user by customerEmail
                const user = await User.findOne({
                    customerEmail: cleanEmail
                });

                if (!user) {
                    console.log(`✗ User not found: ${cleanEmail}`);
                    notFoundUsers.push(cleanEmail);
                    notFoundCount++;

                    // Try alternative search by contactEmail
                    const altUser = await User.findOne({
                        contactEmail: cleanEmail
                    });

                    if (altUser) {
                        console.log(`✓ Found by contactEmail: ${cleanEmail}`);
                        altUser.password = cleanCustomerId;
                        await altUser.save();
                        updatedCount++;
                        console.log(`✓ Password updated via contactEmail`);
                    }
                    continue;
                }

                // Update password (will be hashed by pre-save hook)
                user.password = cleanCustomerId;

                // Save to database
                await user.save();
                updatedCount++;
                console.log(`✓ Password updated successfully`);

            } catch (error) {
                errorCount++;
                console.error(`Error updating ${cleanEmail}:`, error.message);

                // Log specific error if it's a duplicate or validation error
                if (error.code === 11000) {
                    console.error('Duplicate key error');
                }
            }
        }

        console.log('\n' + '='.repeat(50));
        console.log('UPDATE SUMMARY');
        console.log('='.repeat(50));
        console.log(`Total rows in Excel: ${data.length}`);
        console.log(`Users updated: ${updatedCount}`);
        console.log(`Users not found: ${notFoundCount}`);
        if (notFoundUsers.length > 0) {
            console.log('List of not found users:');
            notFoundUsers.forEach(email => console.log(`- ${email}`));
        }
        console.log(`Errors: ${errorCount}`);
        console.log('='.repeat(50));
        console.log('Update complete!');

    } catch (error) {
        console.error('Error reading or processing Excel file:', error.message);
        console.error('Stack trace:', error.stack);
    }
};

const deletMarkupDiscount = async (req, res) => {
    const { customerId, pricingGroupId } = req.params;

    console.log("delete markup discount", customerId, pricingGroupId);

    const session = await mongoose.startSession();
    try {
        session.startTransaction();

        const customer = await User.findById(customerId).session(session);
        if (!customer) {
            throw new ApiError(404, "Customer not found");
        }

        const pricingGroupDiscounts = await PricingGroupsDiscount.find({
            'customers.user': customerId,
            pricingGroup: pricingGroupId
        }).session(session);

        customer.markupDiscount = customer.markupDiscount.filter(discount => discount.pricingGroup.toString() !== pricingGroupId);

        await customer.save({ session });

        const updatedPricingGroupDiscounts = pricingGroupDiscounts.map(discount => {
            discount.customers = discount.customers.filter(customer => customer.user.toString() !== customerId);
            return discount;
        });

        await Promise.all(updatedPricingGroupDiscounts.map(discount => discount.save({ session })));

        await session.commitTransaction();
        session.endSession();

        res.json(new ApiResponse(200, updatedPricingGroupDiscounts, "Markup discount deleted successfully"));
    } catch (error) {
        session.abortTransaction();
        throw error;
    } finally {
        session.endSession();
    }
}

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
    updateBillingAddress,
    approveCustomer,
    getAllAdmins,
    getAdminById,
    UpdateAdmin,
    deleteAdmin,
    exportUnapprovedCustomersToCSV,
    sendEmailOpt,
    verifyOtp,
    getLatestCustomerId,
    changeDefaultShippingAddress,
    changeDefaultBillingAddress,
    changeUserStatus,
    sendResetEMailToAllCustomers,
    getUsersCreatedOn5Jan2026,
    deletMarkupDiscount

}