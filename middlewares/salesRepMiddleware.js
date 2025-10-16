import jwt from "jsonwebtoken"
import ApiError from "../utils/apiError.js";
import ApiResponse from "../utils/apiResponse.js";
import SalesRep from "../models/salesRep.schema.js";

const verifySalesRep = async (req, res, next) => {

    try {
        const token = req.headers.authorization?.split(" ")[1] || req.cookies?.salesRepAccessToken;

        if (!token) {
            return res.json(new ApiResponse(400, null, "unauthoruized request"));
        }

        const decodedToken = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET)

        console.log("decodedToken from sales rep Middleware", decodedToken);

        const salesRep = await SalesRep.findById(decodedToken?._id).select("-password")

        console.log("sales rep Middleware", salesRep);

        if (!salesRep ) {
            throw new error(401, "Unauthorized request or user is not a sales rep")
        }

        req.salesRep = salesRep;
        next()
    } catch (error) {
        console.error("Error in admin middleware:");
        return res.status(401).json({ message: "Unauthorized request or user is not a sales rep" });
    }

}


export default verifySalesRep;