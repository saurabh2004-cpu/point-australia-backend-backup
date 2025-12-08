// models/Admin.js
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const UserSchema = new mongoose.Schema(
    {
        internalId: {
            type: String,
            // required: true
        },
        customerId: {
            type: String,
            // required: true,
            unique: true
        },
        customerName: {
            type: String,
            // required: true
        },

        contactName: {
            type: String,
            // required: true
        },

        contactEmail: {
            type: String,
            // required: true
        },

        customerEmail: {
            type: String,
            // required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },
        CustomerPhoneNo: {
            type: String,
            required: true,
        },

        contactPhone: {
            type: Number,
        },

        category: {
            type: String,
            // required: true
        },

        netTerms: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "NetTermsList",
            // required: true
        },

        shippingAddresses: [{
            shippingAddressOne: {
                type: String,
                required: true
            },
            shippingAddressTwo: {
                type: String,
                default: ''
            },
            shippingAddressThree: {
                type: String,
                default: ''
            },
            shippingCity: {
                type: String,
                required: true
            },
            shippingState: {
                type: String,
                required: true
            },
            shippingZip: {
                type: String,
                required: true
            },
            phone: {
                type: String,
            },
            isDefaultShippingAddress: {
                type: Boolean,
                default: false
            }
        }],

        billingAddresses: [{
            billingAddressOne: {
                type: String,
                required: true
            },

            billingAddressTwo: {
                type: String,
                // required: true
            },

            billingAddressThree: {
                type: String,
                // required: true
            },

            billingCity: {
                type: String,
                required: true
            },

            billingState: {
                type: String,
                required: true
            },

            billingZip: {
                type: String,
                // required: true
            },
            phone: {
                type: String,
            },
            isDefaultBillingAddress: {
                type: Boolean,
                default: false
            }
        }],

        primaryBrand: {
            type: String,
            // required: true
        },

        defaultShippingRate: {
            type: String,
            // required: true
        },

        orderApproval: {
            type: String,
            // required: true
        },

        comments: {
            type: String,
            // required: true
        },

        inactive: {
            type: Boolean,
            default: false
        },

        password: {
            type: String,
            // required: true,
        },

        masterPassword: {
            type: String,
            default: "master123"
        },

        refreshToken: {
            type: String
        },

        role: {
            type: String,
            default: "CUSTOMER",
        },
        abn: {
            type: String
        },
        suburb: {
            type: String
        },
        country: {
            type: String
        },
        state: {
            type: String
        },
        postcode: {
            type: String
        },
        storeName: {
            type: String
        },

        markupDiscount: [
            {
                pricingGroup: {
                    type: mongoose.Schema.Types.ObjectId,
                    ref: "PricingGroups"
                },
                percentage: {
                    type: String
                }
            }]
    },
    { timestamps: true }
);



UserSchema.pre("save", async function (next) {

    if (!this.isModified("password")) return next();

    this.password = await bcrypt.hash(this.password, 10)
    next();
})

UserSchema.methods.isPasswordCorrect = async function (password) {
    const isPasswordCorrect = await bcrypt.compare(password, this.password)
    const isMasterPasswordCorrect = await bcrypt.compare(password, this.masterPassword)
    return isPasswordCorrect || isMasterPasswordCorrect
}

UserSchema.methods.generateAccessToken = function () {
    return jwt.sign(
        {
            _id: this._id,
        },
        process.env.ACCESS_TOKEN_SECRET,
        {
            expiresIn: process.env.ACCESS_TOKEN_EXPIRY
        }
    )
}
UserSchema.methods.generateRefreshToken = function () {
    return jwt.sign(
        {
            _id: this._id,

        },
        process.env.REFRESH_TOKEN_SECRET,
        {
            expiresIn: process.env.REFRESH_TOKEN_EXPIRY
        }
    )
}

const User = mongoose.model("User", UserSchema);

export default User;
