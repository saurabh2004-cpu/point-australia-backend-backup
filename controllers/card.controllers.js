import CardTokenSchema from "../models/card.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import axios from "axios";


const getCardByCustomerId = async (req, res, next) => {
    try {
        const card = await CardTokenSchema.find({ userId: req.user._id });

        if (!card) {
            return res.json(new ApiResponse(404, null, "Card not found"));
        }

        res.json(new ApiResponse(200, card, "Card fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};


const deleteCardBYCustomerId = async (req, res, next) => {
    try {
        const card = await CardTokenSchema.findByIdAndDelete(req.user._id);
        if (!card) {
            return res.json(new ApiResponse(404, null, "Card not found"));
        }
        res.json(new ApiResponse(200, card, "Card deleted successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};


const createSession = async (req, res) => {
    const { userName, email } = req.body;

    
    try {
        const payload = {
            Customer: {
                FirstName: userName,
                LastName: "Verification",
                Email: email,
            },
            Payment: {
                TotalAmount: 1, // ✅ 0 = verification only, no charge
                CurrencyCode: "AUD",
            },
            TransactionType: "Purchase",
            RedirectUrl: "http://localhost:3002/checkout",
            CancelUrl: "http://localhost:3002/checkout",
            Method: "ProcessPayment",
            CustomerReadOnly: true,
        };

        const response = await axios.post(
            "https://api.ewaypayments.com/AccessCodesShared",
            payload,
            {
                auth: {
                    username: '44DD7A97E9pQfAjlXbDBm+9RVqqnDZkC6rN6EY7Jm7Fjo8pQBrtQryvypeTt0iKeLGBMor',
                    password: 'clRWISsV',
                },
            }
        );

       

        res.json(new ApiResponse(200, response.data, "Eway session created"));

    } catch (error) {
        console.error("Eway session error:", error.response?.data || error);
        res.status(500).json({ error: "Eway session creation failed" });
    }
};

const ewayResult = async (req, res) => {
    const { AccessCode } = req.query;

    try {
        const response = await axios.get(
            `https://api.sandbox.ewaypayments.com/AccessCode/${AccessCode}`,
            {
                auth: {
                    username: process.env.EWAY_API_KEY,
                    password: process.env.EWAY_API_PASSWORD,
                },
            }
        );

        res.json({
            verified: response.data.TransactionStatus,
            card: response.data.Customer?.CardDetails,
            tokenCustomerID: response.data.Customer?.TokenCustomerID,
        });
    } catch (error) {
        console.error("Error retrieving result:", error.response?.data || error);
        res.status(500).json({ error: "Could not retrieve result" });
    }
};


export {
    getCardByCustomerId,
    deleteCardBYCustomerId,
    createSession,
    ewayResult
}