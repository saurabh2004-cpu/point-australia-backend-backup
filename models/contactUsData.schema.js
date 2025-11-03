import mongoose from 'mongoose';

const contactUsDataSchema = new mongoose.Schema(
    {
        FullName: {
            type: String,
            required: true,
        },
        Company: {
            type: String,
            required: true,
        },
        Email: {
            type: String,
            required: true,
        },
        PhoneNumber: {
            type: String,
            required: true,
        },
        Address: {
            type: String,
            required: true,
        },
        Message: {
            type: String,
            required: true,
        },
    },
    { timestamps: true }
);

const ContactUsData = mongoose.model('ContactUsData', contactUsDataSchema);
export default ContactUsData;
