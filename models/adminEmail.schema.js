import mongoose from "mongoose";

const AdminEmailsSchema = new mongoose.Schema({
    email: [
        {
            email: {
                type: String
            },
            active:{
                type: Boolean
            }
        }

    ]
});

const AdminEmails = mongoose.model("AdminEmail", AdminEmailsSchema);

export default AdminEmails;