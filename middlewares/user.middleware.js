import jwt from "jsonwebtoken"
import User from "../models/user.schema.js";
import ApiError from "../utils/apiError.js";
import ApiResponse from "../utils/apiResponse.js";

const verifyJwt = async (req, res, next) => {

    try {
        const token = req.headers.authorization?.split(" ")[1] || req.cookies?.accessToken;

        if (!token) {
            return res.json(new ApiResponse(400, null, "unauthoruized request"));
        }

        const decodedToken = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET)


        const user = await User.findById(decodedToken?._id)
        .select("-password -refreshToken")
        .populate('netTerms');


        if (!user) {
            return res.json(new ApiResponse(400, null, "unauthoruized request"));
        }

        req.user = user;
        next()
    } catch (error) {
        throw new Error(401, error.message || "Invalid Access Token")

    }

}


export default verifyJwt;