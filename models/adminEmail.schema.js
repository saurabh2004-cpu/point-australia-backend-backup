import mongoose from "mongoose";

const AdminEmailsSchema = new mongoose.Schema({
    email: [
        {
            type: String
        }
    ]
});

const AdminEmails = mongoose.model("AdminEmail", AdminEmailsSchema);

export default AdminEmails;