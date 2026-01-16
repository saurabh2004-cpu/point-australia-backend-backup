import MinimumOrderValue from "../models/minimumOrderValue.schema.js";



const upsertMinimumOrderValue = async (req, res) => {

    try {
        const { minimumOrderValue, freeShippingAmount } = req.body;

        if (minimumOrderValue == null) {
            return res.status(400).json({ message: "minimumOrderValue is required" });
        }

        const data = await MinimumOrderValue.findOneAndUpdate(
            {},
            {
                minimumOrderValue,
                freeShippingAmount
            },
            {
                new: true,
                upsert: true, // creates if not exists
            }
        );


        return res.status(200).json(data);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const getMinimumOrderValue = async (req, res) => {
    // await MinimumOrderValue.deleteMany({});
    try {
        const data = await MinimumOrderValue.findOne();

        return res.status(200).json(data);
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

const deleteMinimumOrderValue = async (req, res) => {
    try {
        await MinimumOrderValue.deleteMany({}); // 👈 ensures empty collection

        return res.status(200).json({ message: "Minimum order value deleted" });
    } catch (error) {
        return res.status(500).json({ message: error.message });
    }
};

export { upsertMinimumOrderValue, getMinimumOrderValue, deleteMinimumOrderValue };