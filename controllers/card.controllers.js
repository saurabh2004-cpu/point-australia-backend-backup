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
                CardDetails: {
                    Name: 'Raj Makanjee',
                    Number: '4639251018195123',
                    ExpiryMonth: '09',
                    ExpiryYear: ' 2028',
                    CVN: '118'
                }
            },
            Payment: {
                TotalAmount: 100 // 1 AUD = 100 cents
            },
            TransactionType: "Purchase",
            CreateTokenCustomer: true
        };

        const auth = Buffer.from(
            `${process.env.EWAY_API_KEY}:${process.env.EWAY_API_PASSWORD}`
        ).toString("base64");

        const response = await axios.post('https://api.ewaypayments.com/Transaction', payload, {
            headers: {
                Authorization: `Basic ${auth}`,
                "Content-Type": "application/json"
            }
        });

        console.log("response eway direct connection", response)

        // const { data } = await axios.post(
        //     // "https://api.sandbox.ewaypayments.com/CreateAccessCodeShared.json",
        //     // "https://api.ewaypayments.com/CreateAccessCodeShared.json",
        //     "https://api.ewaypayments.com/Transaction",
        //     payload,
        //     {
        //         auth: {
        //             username: process.env.EWAY_API_KEY,
        //             password: process.env.EWAY_API_PASSWORD,
        //         },
        //     }
        // );

        // console.log("EWAY Session Created ✅:", data);

        res.json(new ApiResponse(200, 'data', "EWAY session created successfully"));
    } catch (error) {
        console.error("❌ EWAY session error:", error.response?.data || error);
        res.status(500).json({ error: "EWAY session creation failed" });
    }
};

const ewayResult = async (req, res) => {
    const { AccessCode, id } = req.params;

    try {
        const { data } = await axios.get(
            `https://api.ewaypayments.com/AccessCode/${AccessCode}`,
            {
                auth: {
                    username: process.env.EWAY_API_KEY,
                    password: process.env.EWAY_API_PASSWORD,
                },
            }
        );

        console.log("✔ EWAY Result:", data);

        if (!data.TransactionStatus) {
            return res.status(400).json({ error: data.ResponseMessage });
        }

        // Extract card info (masked)
        const tokenCustomerId =
            data.TokenCustomerID || data.Customer?.TokenCustomerID;
        const cardDetails = data.Customer?.CardDetails || {};

        const maskedCard = {
            tokenCustomerId,
            cardBrand: cardDetails.CardBrand || null,
            cardHolderName: cardDetails.Name || null,
            last4Digits: cardDetails.Number?.slice(-4) || null,
            expiryMonth: cardDetails.ExpiryMonth || null,
            expiryYear: cardDetails.ExpiryYear || null,
            verified: data.ResponseMessage === "A2000",
        };

        console.log("masked data response", maskedCard)

        res.json(new ApiResponse(200, maskedCard, "Card Token Saved Successfully"));
    } catch (error) {
        console.error("❌ Error retrieving token:", error.response?.data || error);
        res.status(500).json({ error: "Could not retrieve EWAY transaction result" });
    }
};

const addNewCard = async (req, res) => {

    const [FirstName, LastName, Email, Phone, Name, cardNumber, ExpiryMonth, ExpiryYear, CVN, TotalAmount, InvoiceReference,] = req.body

    try {
        const res = await axios.post('https://api.ewaypayments.com/Transaction', {
            "Customer": {
                "FirstName": FirstName,
                "LastName": LastName,
                "Email": Email,
                "Phone": Phone,
                "CardDetails": {
                    "Name": Name,
                    "Number": cardNumber,
                    "ExpiryMonth": ExpiryMonth,
                    "ExpiryYear": ExpiryYear,
                    "CVN": CVN
                }
            },
            "Payment": {
                "TotalAmount": TotalAmount,
                "InvoiceReference": InvoiceReference
            },
            "TransactionType": "Purchase",
            "Method": "Authorise"
        })

        console.log("response", res)
    } catch (error) {
        throw new ApiError(500, error.message);
    }
}



export {
    getCardByCustomerId,
    deleteCardBYCustomerId,
    createSession,
    ewayResult,
    addNewCard
}