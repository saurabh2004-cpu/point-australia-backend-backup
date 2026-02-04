import bcrypt from "bcrypt";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import { buildRegistrationHtmlTemplate, buildRegistrationHtmlTemplateForAdmin, generateAccessAndRefreshTokens, sendEMail, sendMail } from "../utils/helper.js";
import User from "../models/user.schema.js";



// 1.signup
const userSignup = async (req, res) => {

    console.log("signup request received");

    try {
        const {
            contactName,
            contactEmail,
            contactPhone,
            shippingAddresses,
            billingAddresses,
            password,
            storeName,
            abn,
            suburb,
            country,
            state,
            postcode,
            category // Add this for business type
        } = req.body;

        console.log("req.body", req.body)

        if (
            !contactName ||
            !contactEmail ||
            !shippingAddresses ||
            !billingAddresses
        ) {
            return res.status(400).json({ message: "All required fields must be provided" });
        }

        // Check for unique fields - FIXED: use correct variable names
        const existingUser = await User.findOne({
            $or: [
                { contactEmail: contactEmail },
                { customerEmail: contactEmail },
            ],
        });

        if (existingUser) {
            return res.json(new ApiResponse(400, null, "User already exists with the same email"));
        }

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
            prefix + String(numberPart + 1).padStart(numberMatch?.[0].length || 5, '0');

        console.log(newCustomerId);

        const user = await User.create({
            customerName: storeName,
            contactName,
            contactEmail,
            customerEmail: contactEmail,
            CustomerPhoneNo: contactPhone,
            contactPhone,
            shippingAddresses,
            billingAddresses,
            password,
            abn,
            suburb,
            country,
            state,
            postcode,
            storeName,
            category, // business type
            orderApproval: "pending",
            customerId: newCustomerId,
            defaultShippingRate: 0,
            NetTerms: '0 days',
            comments: "",
            inactive: true,
        });

        if (!user) {
            return res.json(new ApiResponse(400, null, "User creation failed"));
        }

        // const logo = 'https://d2x8w9o0be0lcl.cloudfront.net/logo/logo.png'

        const htmlTemplate = buildRegistrationHtmlTemplate();
        const adminEmailTemplate = buildRegistrationHtmlTemplateForAdmin(user);
        sendMail(
            'Registration Successful',
            user.customerEmail,
            htmlTemplate,
            adminEmailTemplate
        ).catch(err => console.error('Email error:', err));


        res.json(new ApiResponse(200, user, "User registered successfully"))


    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// 2.login
const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        // const existingUser = await User.findOneAndDelete({
        //     customerEmail: email
        // });

        // return res.json(new ApiResponse(200, existingUser, "User deleted successfully"));


        if (!email || !password) {
            return res.status(400).json({ message: "Email and password are required" });
        }

        const user = await User.findOne({ customerEmail: email });

        // if (!user) {
        //     return res.status(400).json({ message: "Invalid email or password" });
        // }

        // const isPasswordValid = await user.isPasswordCorrect(password, user.password)

        // console.log("isvalid", isPasswordValid)

        // if (!isPasswordValid && user.password !== password) {
        //     return res.json(new ApiResponse(400, null, "Invalid email or password"));
        // }

        const { accessToken, refreshToken } = await generateAccessAndRefreshTokens(user._id);

        if (!accessToken || !refreshToken) {
            return res.json(new ApiResponse(400, null, "Error generating tokens"));
        }

        // const cookieOptions = {
        //     httpOnly: true,
        //     sameSite: "lax", // works on HTTP
        //     path: "/",
        //     maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        // };

        const cookieOptions = {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/",
            domain: ".pointaustralia.com.au",
            maxAge: 7 * 24 * 60 * 60 * 1000,
        };


        return res
            // .cookie("accessToken", accessToken, process.env.COOKIE_OPTIONS)
            // .cookie("refreshToken", refreshToken, process.env.COOKIE_OPTIONS)
            .cookie("accessToken", accessToken, cookieOptions)
            .cookie("refreshToken", refreshToken, cookieOptions)
            .json(new ApiResponse(200, user, "User logged in successfully"));

    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// 4. logout
const logout = async (req, res) => {
    try {
        const user = await User.findById(req.user._id);

        if (!user) {
            throw new ApiError(404, "User not found")
        }

        user.refreshToken = null;
        await user.save({ validateBeforeSave: false });

        // const options = {
        //     httpOnly: true,
        //     secure: true,
        //     sameSite: "none"
        // };

        const options = {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/",
            domain: ".pointaustralia.com.au",
            maxAge: 7 * 24 * 60 * 60 * 1000,
        };


        return res
            .status(200)
            // .clearCookie("accessToken", process.env.COOKIE_OPTIONS)
            .clearCookie("accessToken", options)
            .json(new ApiResponse(200, null, "User logged out successfully"));

    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// 3. current
const getCurrentUser = async (req, res) => {
    try {

        if (!req?.user) {
            return res.json(new ApiResponse(400, null, "User not found"))
        }

        return res.json(new ApiResponse(200, req.user, "User fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
};

// 5. refresh access token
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

        const user = await User.findById(decodedToken?._id)

        if (!user) {
            throw new ApiError(401, "invalid refresh token")
        }

        if (incomingRefreshToken !== user?.refreshToken) {
            throw new ApiError(401, "Refresh token is expired or used")
        }

        const options = {
            httpOnly: true,
            secure: true,
            sameSite: "none"
        }

        const { accessToken, newRefreshToken } = await generateAccessAndRefreshTokens(user._id)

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

// 6. change password
const changeCurrentPassword = async (req, res) => {

    const { oldPassword, newPassword } = req.body //confpassword

    const user = await User.findById(req.user?._id)
    const isPasswordCorrect = await user.isPasswordCorrect(oldPassword)

    if (!isPasswordCorrect) {
        return res.json(new ApiResponse(400, null, "Invalid old password"))
    }

    user.password = newPassword
    await user.save({ validateBeforeSave: false })

    return res
        .status(200)
        .json(new ApiResponse(200, user, "password changed successfully"))

}

const updateContactPhoneAndStoreName = async (req, res) => {
    try {
        const { customerPhone, contactPhone, storeName, customerName, contactName } = req.body;

        console.log("req,body user data", req.body)

        const user = await User.findById(req.user._id);
        if (!user) {
            throw new ApiError(404, "User not found");
        }

        // const existingUserWithPhone = await User.findOne({
        //     $or: [
        //         { CustomerPhoneNo: contactPhone },
        //         // { contactPhone: contactPhone }
        //     ],
        //     _id: { $ne: user._id }
        // });

        // if (existingUserWithPhone) {
        //     return res.json(new ApiResponse(400, null, "Phone number already in use by another user"));
        // }


        user.CustomerPhoneNo = customerPhone;
        user.contactPhone = contactPhone;
        user.storeName = storeName;
        user.customerName = customerName;
        user.contactName = contactName;
        await user.save();
        res.json(new ApiResponse(200, user, "Contact phone and store name updated successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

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

const changeEmailAddresses = async (req, res) => {
    const { contactEmail, customerEmail } = req.body;
    try {
        const user = await User.findById(req.user._id);

        if (!user) {
            throw new ApiError(404, "User not found");
        }

        const existingUserWithEmail = await User.findOne({
            $or: [
                { contactEmail: contactEmail },
                { customerEmail: customerEmail }
            ],
            _id: { $ne: user._id }
        });

        if (existingUserWithEmail) {
            return res.json(new ApiResponse(400, null, "Email address already in use by another user"));
        }

        user.contactEmail = contactEmail;
        user.customerEmail = customerEmail;
        await user.save({ validateBeforeSave: false });

        return res
            .status(200)
            .json(new ApiResponse(200, user, "Email address changed successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const getUserByCustomerId = async (req, res) => {
    try {
        const { customerId } = req.params;

        console.log("customerId in getUserByCustomerId", customerId)

        const user = await User.findOne({ customerId: customerId }).populate('netTerms');
        if (!user) {
            return res.json(new ApiResponse(404, "User not found"));
        }
        res.json(new ApiResponse(200, user.netTerms, "User fetched successfully"));
    } catch (err) {
        throw new ApiError(500, err.message);
    }
}


export {
    userSignup,
    login,
    getCurrentUser,
    updateContactPhoneAndStoreName,
    logout,
    refreshAccessToken,
    changeCurrentPassword,
    sendPasswordResetEmail,
    changePassword,
    changeEmailAddresses,
    getUserByCustomerId
}






