import CardTokenSchema from "../models/card.schema.js";
import ApiResponse from "../utils/apiResponse.js";
import ApiError from "../utils/apiError.js";
import axios from "axios";
import CreditCards from "../models/card.schema.js";
import mongoose from "mongoose";


const getCardByCustomerId = async (req, res) => {
    // await CreditCards.deleteMany({});
    // return
    const { id } = req.params;
    try {
        const cards = await CreditCards.findOne({ customer: id });

        console.log("cards", cards);
        if (!cards || cards.length === 0) {
            return res.json(new ApiResponse(404, null, "Card not found"));
        }


        res.json(new ApiResponse(200, cards, "Card fetched successfully"));
    } catch (error) {
        throw new ApiError(500, error.message);
    }
};

const deleteCardById = async (req, res, next) => {
    try {
        const { cardId } = req.params; // get card _id from URL

        const updatedDoc = await CreditCards.findOneAndUpdate(
            { customer: req.user._id },
            { $pull: { cards: { _id: cardId } } },
            { new: true }  // return updated doc
        );

        if (!updatedDoc) {
            return res.status(404).json(new ApiResponse(404, null, "User or card not found"));
        }

        // Check if card actually removed
        const cardStillExists = updatedDoc.cards.some(card => card._id.toString() === cardId);
        if (cardStillExists) {
            return res.status(400).json(new ApiResponse(400, null, "Card deletion failed"));
        }

        return res.json(new ApiResponse(200, updatedDoc, "Card deleted successfully"));

    } catch (error) {
        console.error("Delete card error:", error);
        return res.status(500).json(new ApiResponse(500, null, error.message));
    }
};

const addNewCard = async (req, res) => {
    const { FirstName, LastName, Email, Phone, Name, cardNumber, ExpiryMonth, ExpiryYear, CVN, TotalAmount, InvoiceReference, CardType } = req.body
    const apiKey = process.env.EWAY_API_KEY;
    const apiPassword = process.env.EWAY_API_PASSWORD;
    const credentials = Buffer.from(`${apiKey}:${apiPassword}`).toString('base64');

    const existingCard = await CreditCards.aggregate([
        {
            $match: {
                customer: new mongoose.Types.ObjectId(req.user._id)
            }
        },
        {
            $unwind: "$cards"
        },
        {
            $match: {
                "cards.cardNumber": { $regex: `${cardNumber.slice(-4)}$` }
            }
        }
    ]);

    if (existingCard.length > 0) {
        return res.json(new ApiResponse(400, null, "Card already exists"));
    }

    try {
        const ewayResponse = await axios.post(
            'https://api.ewaypayments.com/Transaction',
            {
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
                    "InvoiceReference": InvoiceReference,
                    "CurrencyCode": "AUD"
                },
                "TransactionType": "Purchase",
                "Method": "Authorise"
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Basic ${credentials}` // Use the encoded credentials
                }
            }
        );

        console.log("response of eway", ewayResponse.data);
        const ewayData = ewayResponse.data;

        if (ewayData.ResponseMessage !== "A2000" && ewayData.ResponseCode !== "00" && ewayData.TransactionStatus !== true) {
            return res.json(new ApiResponse(400, null, "Invalid card details"));
        }

        const cardDetails = ewayResponse.data.Customer;
        const existingCustomersCards = await CreditCards.findOne({ customer: req.user._id });

        if (existingCustomersCards) {
            existingCustomersCards.cards.push({
                firstName: cardDetails.FirstName,
                lastName: cardDetails.LastName,
                fullName: cardDetails.CardDetails.Name,
                cardNumber: cardNumber,
                expiryMonth: cardDetails.CardDetails.ExpiryMonth,
                expiryYear: cardDetails.CardDetails.ExpiryYear,
                cardType: CardType
            })
            await existingCustomersCards.save();
        } else {
            const newCard = await CreditCards.create({
                customer: req.user._id,
                cards: {
                    firstName: cardDetails.FirstName,
                    lastName: cardDetails.LastName,
                    fullName: cardDetails.CardDetails.Name,
                    cardNumber: cardDetails.CardDetails.Number,
                    expiryMonth: cardDetails.CardDetails.ExpiryMonth,
                    expiryYear: cardDetails.CardDetails.ExpiryYear,
                    cardType: CardType
                }
            })

            if (!newCard) {
                throw new ApiError(400, "something went wrong while saving card details")
            }
        }


        res.json(new ApiResponse(200, ewayResponse.data, "Card added successfully"));

    } catch (error) {
        console.error("eWAY API Error:", error.response?.data || error.message);
        throw new ApiError(500, error.message);
    }
}

const editCardDetails = async (req, res) => {
    const { FirstName, LastName, Email, Phone, Name, cardNumber, ExpiryMonth, ExpiryYear, CVN, TotalAmount, InvoiceReference, CardType } = req.body
    const apiKey = process.env.EWAY_API_KEY;
    const apiPassword = process.env.EWAY_API_PASSWORD;
    const credentials = Buffer.from(`${apiKey}:${apiPassword}`).toString('base64');

    const existingCard = await CreditCards.aggregate([
        {
            $match: {
                customer: new mongoose.Types.ObjectId(req.user._id)
            }
        },
        {
            $unwind: "$cards"
        },
        {
            $match: {
                "cards.cardNumber": { $regex: `${cardNumber.slice(-4)}$` }
            }
        }
    ]);

    if (!existingCard.length > 0 && existingCard.length === 0) {
        return res.json(new ApiResponse(400, null, "Card already exists"));
    }


    try {
        const ewayResponse = await axios.post(
            'https://api.ewaypayments.com/Transaction',
            {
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
                    "InvoiceReference": InvoiceReference,
                    "CurrencyCode": "AUD"
                },
                "TransactionType": "Purchase",
                "Method": "Authorise"
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Basic ${credentials}` // Use the encoded credentials
                }
            }
        );

        console.log("response of eway", ewayResponse.data);
        console.log("current user", req.user._id);

        if (!ewayResponse.data.TransactionStatus && !ewayResponse.data.ResponseMessage === "A2000") {
            throw new ApiError(400, "something went wrong while adding card")
        }

        const cardDetails = ewayResponse.data.Customer;
        existingCard[0].cards.push({
            firstName: cardDetails.FirstName,
            lastName: cardDetails.LastName,
            fullName: cardDetails.CardDetails.Name,
            cardNumber: cardDetails.CardDetails.Number,
            expiryMonth: cardDetails.CardDetails.ExpiryMonth,
            expiryYear: cardDetails.CardDetails.ExpiryYear,
            cardType: CardType
        })


        res.json(new ApiResponse(200, ewayResponse.data, "Card added successfully"));

    } catch (error) {
        console.error("eWAY API Error:", error.response?.data || error.message);
        throw new ApiError(500, error.message);
    }
}

const getCardById = async (req, res) => {
    const { cardId } = req.params;

    try {
        const creditCardDoc = await CreditCards.findOne(
            {
                customer: req.user._id,
                "cards._id": cardId
            },
            {
                "cards.$": 1 // This returns only the matching card from the array
            }
        );

        if (!creditCardDoc || !creditCardDoc.cards || creditCardDoc.cards.length === 0) {
            return res.json(new ApiResponse(404, null, "Card not found"));
        }

        const card = creditCardDoc.cards[0];
        console.log("get card by id", card);

        res.json(new ApiResponse(200, card, "Card fetched successfully"));
    } catch (error) {
        console.error("Error fetching card:", error);
        throw new ApiError(500, error.message);
    }
}






export {
    getCardByCustomerId,
    deleteCardById,
    addNewCard,
    editCardDetails,
    getCardById
    // createSession,
    // ewayResult,
}