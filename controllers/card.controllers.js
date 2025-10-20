import CardTokenSchema from "../models/card.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import axios from "axios";


const getCardByCustomerId = async (req, res) => {
    // await CardTokenSchema.deleteMany({});
    // return
    const { id } = req.params;
    try {
        const card = await CardTokenSchema.find({ userId: id });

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
        const card = await CardTokenSchema.findByIdAndDelete(req.params.id);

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
                TotalAmount: 1, // $1.00 AUD for verification
                CurrencyCode: "AUD",
            },
            TransactionType: "Authorise",
            Method: "ProcessPayment",
            SaveCustomer: true,
            RedirectUrl: "http://localhost:3002/checkout",
            CancelUrl: "http://localhost:3002/checkout",
            CustomerReadOnly: false,
            TokenCustomerID: null,
        };

        const { data } = await axios.post(
            "https://api.sandbox.ewaypayments.com/CreateAccessCodeShared.json",
            payload,
            {
                auth: {
                    username: process.env.EWAY_API_KEY,
                    password: process.env.EWAY_API_PASSWORD,
                },
            }
        );

        console.log("EWAY Session Created ✅:", data);

        res.json(new ApiResponse(200, data, "EWAY session created successfully"));
    } catch (error) {
        console.error("❌ EWAY session error:", error.response?.data || error);
        res.status(500).json({ error: "EWAY session creation failed" });
    }
};

const ewayResult = async (req, res) => {
    const { AccessCode, id } = req.params;

    try {
        const { data } = await axios.get(
            `https://api.sandbox.ewaypayments.com/AccessCode/${AccessCode}`,
            {
                auth: {
                    username: process.env.EWAY_API_KEY,
                    password: process.env.EWAY_API_PASSWORD,
                },
            }
        );

        // ✅ Extract and simplify key details
        const result = {
            TransactionID: data.TransactionID,
            TransactionStatus: data.TransactionStatus,
            ResponseMessage: data.ResponseMessage,
            TokenCustomerID: data.TokenCustomerID || data.Customer?.TokenCustomerID || null,
            CardBrand: data.Customer?.CardDetails?.CardBrand || null,
            CardHolderName: data.Customer?.CardDetails?.Name || null,
            Last4Digits: data.Customer?.CardDetails?.Number?.slice(-4) || null,
            ExpiryMonth: data.Customer?.CardDetails?.ExpiryMonth || null,
            ExpiryYear: data.Customer?.CardDetails?.ExpiryYear || null,
            Verified: data.TransactionStatus === true && data.ResponseMessage === "A2000",
        };

        if (result.TransactionStatus !== true) {
            throw new Error(result.ResponseMessage);
        }

        const existingCard = await CardTokenSchema.findOne({ userId: id });
        if (existingCard) {
            return res.json(new ApiResponse(200, existingCard, "EWAY result retrieved successfully"));
        }

        try {
            const card = await CardTokenSchema.create({
                userId: id,
                tokenCustomerId: result.TokenCustomerID,
                cardBrand: result.CardBrand,
                lastFourDigits: result.Last4Digits,
                expiryMonth: result.ExpiryMonth,
                expiryYear: result.ExpiryYear,
                cardHolderName: result.CardHolderName
            })

            if (!card) {
                throw new Error("Could not create card token");
            }

            return res.json(new ApiResponse(200, card, "EWAY result retrieved successfully"));
        } catch (error) {
            throw new ApiError(500, error.message);
        }

    } catch (error) {
        console.error("❌ Error retrieving EWAY result:", error.response?.data || error);
        res.status(500).json({ error: "Could not retrieve EWAY result" });
    }
};


export {
    getCardByCustomerId,
    deleteCardBYCustomerId,
    createSession,
    ewayResult
}