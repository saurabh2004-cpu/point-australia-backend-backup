import mongoose from 'mongoose';

const metaDataSchema = new mongoose.Schema({
    page: {
        type: String,
        required: true,
        unique: true,
        // enum: [
        //     'home',
        //     'brand',
        //     'cart',
        //     'checkout',
        //     'contact-us',
        //     'login',
        //     'my-account-review',
        //     'point-accessories',
        //     'product-details',
        //     "product-listing",
        //     'reset-password',
        //     'salesRep',
        //     'search',
        //     'sign-up',
        //     'thank-you',
        //     'wishlist'
        // ]
    },
    title: {
        type: String,
        required: true,
        maxlength: 60
    },
    description: {
        type: String,
        required: true,
        maxlength: 160
    },
    keywords: {
        type: String,
        maxlength: 255
    },

}, {
    timestamps: true
});

const MetaData = mongoose.model('MetaData', metaDataSchema);
export default MetaData;