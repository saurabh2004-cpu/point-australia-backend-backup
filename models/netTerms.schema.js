import mongoose from "mongoose";


const netTermsSchema = new mongoose.Schema({
    salesOrderId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    customerId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true
    },
    netTerms: {
        type: String,
        // required: true
    },
    dueDate: {
        type: Date,
        required: true
    }
});

const NetTerms = mongoose.model("NetTerms", netTermsSchema);

export default NetTerms;