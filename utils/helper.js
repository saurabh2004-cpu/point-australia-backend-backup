import { Resend } from 'resend'
import User from '../models/user.schema.js'
import { cloudfrontClient, s3 } from '../app.js'
import { GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import dotenv from 'dotenv'
import AdminEmails from '../models/adminEmail.schema.js'
import { CreateInvalidationCommand } from '@aws-sdk/client-cloudfront'
import { basename } from 'path'

dotenv.config()

const resend = new Resend(process.env.RESEND_API_KEY);

const generateAccessAndRefreshTokens = async (userId) => {
    try {
        const user = await User.findById(userId)
        const accessToken = user.generateAccessToken()
        const refreshToken = user.generateRefreshToken()

        user.refreshToken = refreshToken
        await user.save({ validateBeforeSave: false })   //without validation save to database because password is not modified
        return { accessToken, refreshToken }

    } catch (error) {
        throw new error(500, "someonething went wrong while generating refresh and access token")
    }


}

const extractQuantityFromPackType = (packTypeString) => {
    if (!packTypeString) return 1;

    // Convert to lowercase for easier matching
    const lowerStr = packTypeString.toLowerCase().trim();

    // Remove common prefixes and clean the string
    const cleanStr = lowerStr.replace(/^(pack of |carton of |box of |case of )/i, '');

    // Extract number using regex
    const numberMatch = cleanStr.match(/(\d+)/);

    if (numberMatch) {
        return parseInt(numberMatch[1], 10);
    }

    // Default cases
    if (lowerStr.includes('each')) return 1;
    if (lowerStr.includes('dozen')) return 12;
    if (lowerStr.includes('pair')) return 2;

    return 1; // Default quantity
};

// Function to parse multiple pack types from comma-separated string
const parsePackTypes = async (typesOfPacksString) => {
    if (!typesOfPacksString) return [];

    const packTypes = [];
    const packStrings = typesOfPacksString.split(',').map(s => s.trim()).filter(s => s);

    for (const packString of packStrings) {
        if (!packString) continue;

        const quantity = extractQuantityFromPackType(packString);
        const cleanName = packString.trim();

        // Check if pack type already exists
        let packTypeDoc = await PacksType.findOne({
            name: { $regex: new RegExp(`^${cleanName}$`, "i") }
        });

        if (!packTypeDoc) {
            // Create new pack type
            packTypeDoc = await PacksType.create({
                name: cleanName,
                quantity: quantity
            });
            console.log(`Created new pack type: ${cleanName} (Quantity: ${quantity})`);
        } else if (packTypeDoc.quantity !== quantity) {
            // Update quantity if different
            packTypeDoc.quantity = quantity;
            await packTypeDoc.save();
            console.log(`Updated pack type quantity: ${cleanName} -> ${quantity}`);
        }

        packTypes.push(packTypeDoc._id);
    }

    return packTypes;
};

const resetPasswordEmailHtml = (resetLink) => {
    return `
    <!DOCTYPE html>
        <html lang="en">
        <head>
        <meta charset="UTF-8">
        <title>Password Reset Request</title>
        </head>
        <body style="margin:0; background-color:#f2f3f8; font-family:'Open Sans', sans-serif;">

        <table width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#f2f3f8" style="font-family:'Open Sans',sans-serif;">
        <tr>
        <td>
        <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:#f2f3f8; max-width:670px; margin:0 auto;">

            <tr><td style="height:80px"></td></tr>

            <!-- Logo -->
            <tr>
             <td style="text-align:center">
                <a href="https://www.pointaustralia.com.au" target="_blank" rel="noreferrer">
                <img src="https://www.pointaustralia.com.au/_next/image?url=%2Flogo%2Fpoint-austrelia-logo.png&w=640&q=75" alt="logo"  height="100">
                </a>
            </td>
            </tr>

            <tr><td style="height:20px"></td></tr>

            <!-- Main Card -->
            <tr>
            <td>
                <table align="center" width="95%" border="0" cellpadding="0" cellspacing="0" 
                style="max-width:670px; background:#fff; border-radius:3px; text-align:center;">
                
                <tr><td style="height:40px"></td></tr>

                <tr>
                    <td style="padding:0 35px;">
                    
                    <h1 style="color:#1e1e2d; font-weight:500; margin:0; font-size:32px; font-family:'Rubik',sans-serif;">
                        Password Recovery
                    </h1>

                    <p style="color:#455056; font-size:15px; line-height:24px; margin:20px 0 0;">
                        Click the link below to change your password for <strong>Point Australia</strong>.<br>
                        If you have any questions, feel free to call us on
                        <a href="tel:07 5678 2010" style="color:#2d2b70; font-weight:600; text-decoration:none;">
                        (07) 5678 2010
                        </a>.
                    </p>

                    <!-- Reset Link Button -->
                    <a 
                        href=${resetLink}
                        target="_blank" rel="noreferrer"
                        style="background:#74adff; color:#fff; text-transform:uppercase; font-size:14px; padding:10px 24px; display:inline-block; border-radius:50px; font-weight:500; text-decoration:none; margin-top:35px;">
                        Reset Password
                    </a>

                    </td>
                </tr>

                <tr><td style="height:40px"></td></tr>

                </table>
            </td>
            </tr>

            <tr><td style="height:20px"></td></tr>

            <!-- Footer -->
            <tr>
            <td style="text-align:center;">
                <p style="font-size:14px; color:rgba(69,80,86,0.74); line-height:18px; margin:0;">
                © <strong>Point Australia</strong>
                </p>
            </td>
            </tr>

            <tr><td style="height:80px"></td></tr>

        </table>
        </td>
        </tr>
        </table>

        </body>
</html>
`;
}

const sendEMail = async (email, subject, resetLink) => {
    try {

        const adminEmails = await AdminEmails.find({
            "email.active": true
        });

        // Extract all active email addresses from the nested structure
        const adminEmailAddresses = adminEmails.flatMap(admin =>
            admin.email
                .filter(emailObj => emailObj.active)
                .map(emailObj => emailObj.email)
        );

        console.log("admin email addresses", adminEmailAddresses);
        console.log("sending email to:", email);

        const result = await resend.emails.send({
            from: 'Point Australia <noreply@pointaustralia.com.au>',
            to: email,
            bcc: adminEmailAddresses,
            subject: subject,
            html: resetPasswordEmailHtml(resetLink),
        });

        console.log("Email sent successfully:", result);
        return "Email sent successfully";

    } catch (error) {
        console.log("Error sending email:", error);
        throw new Error("Something went wrong while sending email");
    }
}

const getProductImagesPaths = async (sku) => {
    try {
        const prefix = `product-images/${sku}_`;

        const command = new ListObjectsV2Command({
            Bucket: process.env.S3_BUCKET_NAME,
            Prefix: prefix,
        });

        const response = await s3.send(command);
        const objects = response.Contents || [];

        const keys = objects.map(obj => obj.Key.replace("product-images/", ""));

        return keys;
    } catch (err) {
        console.error("Error listing images:", err);
        throw err;
    }
}

const getSignedImageUrl = async (key) => {
    const command = new GetObjectCommand({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: `product-images/${key}`,
    });

    return await getSignedUrl(s3, command, { expiresIn: 3800 }); // 1 hour
}

const getExtensionFromMime = (mimetype) => {
    switch (mimetype) {
        case 'image/jpeg': return 'jpg';
        case 'image/png': return 'png';
        case 'image/webp': return 'webp';
        case 'image/gif': return 'gif';
        default: return 'jpg'; // fallback
    }
};


const htmlTemplate = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Payment Reminder</title>
</head>
<body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f4f4f4;">
    <table role="presentation" style="width: 100%; border-collapse: collapse;">
        <tr>
            <td align="center" style="padding: 40px 0;">
                <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
                    
                    <!-- Header -->
                    <tr>
                        <td style="padding: 40px 40px 30px 40px; background: linear-gradient(135deg, #2E2F7F 0%, #4a4b9e 100%);">
                            <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 600; letter-spacing: 1px;">
                                POINT AUSTRALIA
                            </h1>
                        </td>
                    </tr>

                    <!-- Body -->
                    <tr>
                        <td style="padding: 40px;">
                            <h2 style="margin: 0 0 20px 0; color: #333333; font-size: 24px; font-weight: 600;">
                                Payment Reminder
                            </h2>
                            
                            <p style="margin: 0 0 20px 0; color: #555555; font-size: 16px; line-height: 1.6;">
                                We hope this message finds you well. This is a friendly reminder regarding an outstanding payment on your account with Point Australia.
                            </p>


                            <p style="margin: 0 0 20px 0; color: #555555; font-size: 16px; line-height: 1.6;">
                                We understand that oversights can happen, and we kindly request that you process this payment at your earliest convenience. If you have already made this payment, please disregard this notice and accept our thanks.
                            </p>

                            <p style="margin: 0 0 20px 0; color: #555555; font-size: 16px; line-height: 1.6;">
                                <strong>Payment Options:</strong>
                            </p>
                            
                           

                            <p style="margin: 0 0 20px 0; color: #555555; font-size: 16px; line-height: 1.6;">
                                If you have any questions regarding this invoice or need to discuss payment arrangements, please don't hesitate to contact our accounts team.
                            </p>

                            <p style="margin: 30px 0 10px 0; color: #555555; font-size: 16px; line-height: 1.6;">
                                Thank you for your prompt attention to this matter.
                            </p>

                            <p style="margin: 0 0 5px 0; color: #555555; font-size: 16px; line-height: 1.6;">
                                Best regards,
                            </p>
                            <p style="margin: 0; color: #2E2F7F; font-size: 16px; font-weight: 600;">
                                Accounts Team<br/>
                                Point Australia
                            </p>
                        </td>
                    </tr>

                    <!-- Footer -->
                    <tr>
                        <td style="padding: 30px 40px; background-color: #f8f9fa; border-top: 1px solid #dee2e6;">
                            <table role="presentation" style="width: 100%; border-collapse: collapse;">
                                <tr>
                                    <td style="text-align: center;">
                                        <p style="margin: 0 0 10px 0; color: #666666; font-size: 14px;">
                                            <strong>Point Australia</strong>
                                        </p>
                                        <p style="margin: 0 0 5px 0; color: #888888; font-size: 13px;">
                                            Email: accounts@pointaustralia.com | Phone: +61 XXX XXX XXX
                                        </p>
                                        <p style="margin: 0; color: #888888; font-size: 12px;">
                                            This is an automated reminder. Please do not reply directly to this email.
                                        </p>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>
  `;

const buildRegistrationHtmlTemplate = () => {
    return `
            <!DOCTYPE html>
        <html lang="en">
        <head>
        <meta charset="UTF-8">
        <title>Wholesale Access Request Received</title>
        </head>
        <body style="margin:0; background-color:#f2f3f8; font-family:'Open Sans', sans-serif;">

        <table width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#f2f3f8" style="font-family:'Open Sans',sans-serif;">
        <tr>
        <td>
        <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" style="max-width:670px; background-color:#f2f3f8;">
            <tr><td style="height:80px"></td></tr>

            <tr>
            <td style="text-align:center">
                <a href="https://www.pointaustralia.com.au" target="_blank" rel="noreferrer">
                <img src="https://www.pointaustralia.com.au/_next/image?url=%2Flogo%2Fpoint-austrelia-logo.png&w=640&q=75" alt="logo"  height="100">
                </a>
            </td>
            </tr>

            <tr><td style="height:20px"></td></tr>

            <tr>
            <td>
                <table align="center" width="95%" border="0" cellpadding="0" cellspacing="0"
                style="max-width:670px; background:#ffffff; border-radius:3px; text-align:center;">
                <tr><td style="height:40px"></td></tr>

                <tr>
                    <td style="padding:0 35px">
                    <h1 style="font-size:32px; font-weight:500; margin:0; color:#1e1e2d; font-family:'Rubik',sans-serif;">
                        Wholesale Access Request Received
                    </h1>

                    <p style="color:#455056; font-size:15px; line-height:24px; margin:15px 0 0;">
                        <strong>Thank you for registering your interest!</strong><br>
                        We have received your registration form and are reviewing your information.<br>
                        We will get back to you shortly with your login credentials.
                    </p>


                    <a href="https://www.pointaustralia.com.au/contact-us" target="_blank" rel="noreferrer"
                        style="background:#74adff; color:#fff; text-transform:uppercase; font-size:14px;
                        padding:10px 24px; margin-top:35px; display:inline-block; border-radius:50px;
                        font-weight:500; text-decoration:none;">
                        Contact Us
                    </a>

                    <p style="color:#455056; font-size:15px; line-height:24px; margin:15px 0 0;">
                        If you have questions or need additional information, please contact us using the link above.
                    </p>
                    </td>
                </tr>

                <tr><td style="height:40px"></td></tr>
                </table>
            </td>
            </tr>

            <tr><td style="height:20px"></td></tr>

            <tr>
            <td style="text-align:center">
                <p style="font-size:14px; color:rgba(69,80,86,0.74); margin:0;">
                © <strong>Point Australia</strong>
                </p>
            </td>
            </tr>

            <tr>
            <td style="height:80px; text-align:center; color:rgba(69,80,86,0.74); font-size:14px; line-height:20px;">
                This email was sent because you filled in a form requesting access to become a new customer with
                <a href="https://www.pointaustralia.com.au" target="_blank" rel="noreferrer" style="color:#455056">
                Point Australia.
                </a>
            </td>
            </tr>

        </table>
        </td>
        </tr>
        </table>

        </body>
        </html>

    `;
}

const buildRegistrationHtmlTemplateForAdmin = (userDetails) => {
    return `
            <!DOCTYPE html>
        <html lang="en">
        <head>
        <meta charset="UTF-8">
        <title>Wholesale Access Request Received</title>
        </head>
        <body style="margin:0; background-color:#f2f3f8; font-family:'Open Sans', sans-serif;">

        <table width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#f2f3f8" style="font-family:'Open Sans',sans-serif;">
        <tr>
        <td>
        <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" style="max-width:670px; background-color:#f2f3f8;">
            <tr><td style="height:80px"></td></tr>

            <tr>
            <td style="text-align:center">
                <a href="https://www.pointaustralia.com.au" target="_blank" rel="noreferrer">
                <img src="https://www.pointaustralia.com.au/_next/image?url=%2Flogo%2Fpoint-austrelia-logo.png&w=640&q=75" alt="logo"  height="100">
                </a>
            </td>
            </tr>

            <tr><td style="height:20px"></td></tr>

            <tr>
            <td>
                <table align="center" width="95%" border="0" cellpadding="0" cellspacing="0"
                style="max-width:670px; background:#ffffff; border-radius:3px; text-align:center;">
                <tr><td style="height:40px"></td></tr>

                <tr>
                    <td style="padding:0 35px">
                    <h1 style="font-size:32px; font-weight:500; margin:0; color:#1e1e2d; font-family:'Rubik',sans-serif;">
                        Wholesale Access Request Received
                    </h1>

                    <p style="color:#455056; font-size:15px; line-height:24px; margin:15px 0 0;">
                        <strong>Thank you for registering your interest!</strong><br>
                        We have received your registration form and are reviewing your information.<br>
                        We will get back to you shortly with your login credentials.
                    </p>

                    <table width="100%" border="0" cellpadding="0" cellspacing="0" style="margin-top:25px; border:1px solid #e0e0e0; border-radius:5px;">
                        <tr>
                            <td colspan="2" style="background-color:#74adff; color:#ffffff; padding:12px; font-weight:600; font-size:16px; border-radius:5px 5px 0 0;">
                                Registration Details
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d; width:40%;">
                                Customer ID:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.customerId || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                Customer Name:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.customerName || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                Email:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.customerEmail || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                Phone:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.CustomerPhoneNo || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                ABN:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.abn || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                Suburb:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.suburb || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                State:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.state || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                Postcode:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.postcode || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                Store Name:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.storeName || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; background-color:#f9f9f9; font-weight:600; color:#1e1e2d;">
                                Category:
                            </td>
                            <td style="padding:12px; text-align:left; border-bottom:1px solid #e0e0e0; color:#455056;">
                                ${userDetails.category || 'N/A'}
                            </td>
                        </tr>
                        <tr>
                            <td style="padding:12px; text-align:left; background-color:#f9f9f9; font-weight:600; color:#1e1e2d; border-radius:0 0 0 5px;">
                                Account Status:
                            </td>
                            <td style="padding:12px; text-align:left; color:#455056; border-radius:0 0 5px 0;">
                                <span style="display:inline-block; padding:4px 12px; border-radius:12px; font-size:13px; font-weight:600; ${userDetails.inactive ? 'background-color:#fff3cd; color:#856404;' : 'background-color:#d4edda; color:#155724;'}">
                                    ${userDetails.inactive ? 'Pending Approval' : 'Active'}
                                </span>
                            </td>
                        </tr>
                    </table>

                    <a href="https://www.pointaustralia.com.au/contact-us" target="_blank" rel="noreferrer"
                        style="background:#74adff; color:#fff; text-transform:uppercase; font-size:14px;
                        padding:10px 24px; margin-top:35px; display:inline-block; border-radius:50px;
                        font-weight:500; text-decoration:none;">
                        Contact Us
                    </a>

                    <p style="color:#455056; font-size:15px; line-height:24px; margin:15px 0 0;">
                        If you have questions or need additional information, please contact us using the link above.
                    </p>
                    </td>
                </tr>

                <tr><td style="height:40px"></td></tr>
                </table>
            </td>
            </tr>

            <tr><td style="height:20px"></td></tr>

            <tr>
            <td style="text-align:center">
                <p style="font-size:14px; color:rgba(69,80,86,0.74); margin:0;">
                © <strong>Point Australia</strong>
                </p>
            </td>
            </tr>

            <tr>
            <td style="height:80px; text-align:center; color:rgba(69,80,86,0.74); font-size:14px; line-height:20px;">
                This email was sent because you filled in a form requesting access to become a new customer with
                <a href="https://www.pointaustralia.com.au" target="_blank" rel="noreferrer" style="color:#455056">
                Point Australia.
                </a>
            </td>
            </tr>

        </table>
        </td>
        </tr>
        </table>

        </body>
        </html>

    `;
}

const buildHtmlTemplateForProductListing = (items) => {
    const productRowsHtml = (items || []).map((item) => {
        const quantity =
            item.unitsQuantity ||
            item.packQuantity ||
            item.totalQuantity ||
            0;

        const productName =
            item.productName ||
            item.productGroupName ||
            'N/A';

        return `
        <tr>
            <td style="padding:10px; border-bottom:1px solid #e8e8e8; text-align:left; vertical-align:top;">
                <strong>${productName}</strong><br>
                <span style="color:#81878c; font-size:12px;">
                    SKU: ${item.itemSku || 'N/A'}
                </span>
            </td>

            <td style="padding:10px; text-align:center; border-bottom:1px solid #e8e8e8;">
                ${item.packType || 'N/A'}
            </td>

            <td style="padding:10px; text-align:center; border-bottom:1px solid #e8e8e8;">
                ${item.unitsQuantity || ''}
            </td>

            <td style="padding:10px; text-align:right; border-bottom:1px solid #e8e8e8;">
                $${Number(item.amount * item.totalQuantity || 0).toFixed(2)}
            </td>
        </tr>
    `;
    }).join('');

    return productRowsHtml;
}


//email with pdf download button
// const buildBulkSalesOrderCreatedHtmlTemplate = (savedOrders, orderDetails) => {
//     const {
//         documentNumber,
//         customerName,
//         salesChannel,
//         date,
//         trackingNumber,
//         customerPO,
//         shippingAddress,
//         billingAddress,
//         comments,
//         summary
//     } = orderDetails;

//     console.log("orderDetails in email template items:", orderDetails.items);
//     // const productRowsHtml = buildHtmlTemplateForProductListing(orderDetails.items);

//     // Calculate totals from saved orders
//     const orderSubtotal = savedOrders.length > 0 ? savedOrders[0].subTotal : 0;
//     const shippingRate = savedOrders.length > 0 ? savedOrders[0].shippingRate : 0;
//     const taxAmount = savedOrders.length > 0 ? savedOrders[0].taxAmount : 0;
//     const totalAmount = savedOrders.length > 0 ? savedOrders[0].totalAmount : 0;

//     // Calculate discount (if totalAmount doesn't match subTotal + shipping + tax, there's a discount)
//     const calculatedTotal = orderSubtotal + shippingRate + taxAmount;
//     const discountAmount = orderDetails.items.reduce((total, item) => total + item.totalDiscount, 0);
//     console.log("discount amount ", discountAmount)

//     return `
// <!DOCTYPE html>
// <html lang="en">
// <head>
// <meta charset="UTF-8">
// <title>Order Confirmation Email</title>
// </head>
// <body style="margin:0; background-color:#f2f3f8; font-family:'Open Sans', sans-serif;">

// <table width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#f2f3f8" style="font-family:'Open Sans',sans-serif;">
// <tr>
// <td>
//   <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:#f2f3f8; max-width:670px; margin:0 auto;">

//     <tr><td style="height:80px"></td></tr>

//     <tr>
//       <td style="text-align:center">
//         <a href="https://www.pointaustralia.com.au" target="_blank" rel="noreferrer">
//           <img src="https://www.pointaustralia.com.au/_next/image?url=%2Flogo%2Fpoint-austrelia-logo.png&w=640&q=75"  height="100" alt="logo">
//         </a>
//       </td>
//     </tr>

//     <tr><td style="height:20px"></td></tr>

//     <tr>
//       <td>
//         <table align="center" width="95%" border="0" cellpadding="0" cellspacing="0" style="max-width:670px; background:#fff; border-radius:3px; text-align:center;">

//           <tr><td style="height:40px"></td></tr>

//           <tr>
//             <td style="padding:0 35px;">
//               <h1 style="font-family:'Rubik',sans-serif; color:#1e1e2d; font-weight:500; margin:0; font-size:32px;">
//                 Order Received
//               </h1>

//               <p style="color:#455056; font-size:15px; line-height:24px; margin:15px 0 0;">
//                 Dear ${customerName || 'N/A'},<br>
//                 We have received your order and we are working on it. You can find your order details on your account history.<br><br>

//                 Please 
//                 <a href="https://www.pointaustralia.com.au/app/checkout.ssp" target="_blank" rel="noreferrer" style="color:#2d2b70; font-weight:600; text-decoration:none;">
//                   log in
//                 </a>
//                 to your account to view or download a PDF copy of your order.<br><br>

//                 Thank you for your order.
//               </p>
//             </td>
//           </tr>

//           <tr><td style="height:20px;"></td></tr>

//           <!-- ORDER SUMMARY -->
//          <tr>
//   <td style="padding:0 35px;">
//     <h2 style="text-align:center; font-size:18px; font-weight:600; color:#1e1e2d; margin-top:25px; font-family:'Rubik',sans-serif;">
//       Order Summary
//     </h2>

//     <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:15px;">
//       <tr>
//         <td align="center">
//           <table border="0" cellpadding="0" cellspacing="0" style="font-family:'Open Sans',sans-serif; line-height:16px; margin:7px 0;">

//             <tr>
//               <td style="padding:5px 20px 5px 0; text-align:right;">
//                 <span style="color:#81878c; font-size:12px;">Subtotal:</span>
//               </td>
//               <td style="min-width:80px;">
//                 <span style="color:#4d5256; font-size:14px;">$${orderSubtotal.toFixed(2)}</span>
//               </td>
//             </tr>

//             ${discountAmount > 0
//             ? `
//                     <tr>
//                     <td style="padding:5px 20px 5px 0; text-align:right;">
//                         <span style="color:#81878c; font-size:12px;">Total Discount:</span>
//                     </td>
//                     <td style="min-width:80px;">
//                         <span style="color:#4d5256; font-size:14px;">
//                         $${discountAmount.toFixed(2)}
//                         </span>
//                     </td>
//                     </tr>
//                 `
//             : ''
//         }



//             <tr>
//               <td style="padding:5px 20px 5px 0; text-align:right;">
//                 <span style="color:#81878c; font-size:12px;">Shipping:</span>
//               </td>
//               <td>
//                 <span style="color:#4d5256; font-size:14px;">$${shippingRate.toFixed(2)}</span>
//               </td>
//             </tr>

//             <tr>
//               <td style="padding:5px 20px 5px 0; text-align:right;">
//                 <span style="color:#81878c; font-size:12px;">Tax:</span>
//               </td>
//               <td>
//                 <span style="color:#4d5256; font-size:14px;">$${taxAmount.toFixed(2)}</span>
//               </td>
//             </tr>

//             <tr style="border-top:2px solid #e8e8e8;">
//               <td style="padding:10px 20px 5px 0; text-align:right;">
//                 <span style="color:#1e1e2d; font-size:14px; font-weight:600;">TOTAL:</span>
//               </td>
//               <td style="padding-top:10px;">
//                 <span style="color:#1e1e2d; font-size:16px; font-weight:700;">$${totalAmount.toFixed(2)}</span>
//               </td>
//             </tr>

//           </table>
//         </td>
//       </tr>

//     </table>
//   </td>
// </tr>

// <tr>
//   <td style="padding:20px 35px; text-align:center;">
//     <a href="${`${process.env.BASE_URL}/api/v1/sales-order/download-sales-order-pdf/${documentNumber}`}" target="_blank" rel="noreferrer"
//       style="
//         background:#2d2b70;
//         text-decoration:none;
//         font-weight:600;
//         color:#ffffff;
//         font-size:14px;
//         padding:12px 26px;
//         display:inline-block;
//         border-radius:50px;
//       ">
//       Download Order PDF
//     </a>
//   </td>
// </tr>

//           ${comments && comments.trim() !== '' ? `
//           <tr><td style="height:20px;"></td></tr>
//           <tr>
//             <td style="padding:0 35px;">
//               <h3 style="color:#1e1e2d; font-size:14px; margin:0 0 10px 0; font-family:'Rubik',sans-serif; text-align:left;">Comments</h3>
//               <p style="color:#4d5256; font-size:13px; line-height:20px; margin:0; text-align:left; padding:10px; background-color:#f8f9fa; border-radius:5px;">
//                 ${comments}
//               </p>
//             </td>
//           </tr>
//           ` : ''}

//           <tr><td style="height:40px;"></td></tr>

//         </table>
//       </td>
//     </tr>

//     <tr><td style="height:20px;"></td></tr>

//     <!-- LOGIN BUTTON -->
//     <tr>
//       <td style="text-align:center;">
//         <a href="https://www.pointaustralia.com.au/login" target="_blank" rel="noreferrer"
//           style="background:#74adff; text-decoration:none; font-weight:500; margin-top:35px;
//           color:#fff; text-transform:uppercase; font-size:14px; padding:10px 24px;
//           display:inline-block; border-radius:50px;">
//           Login to Your Account
//         </a>
//       </td>
//     </tr>

//     <!-- FOOTER -->
//     <tr>
//       <td style="text-align:center;">
//         <p style="font-size:14px; color:rgba(69,80,86,0.74); line-height:18px; margin:20px 0 0;">
//           © <strong>Point Australia</strong>
//         </p>
//       </td>
//     </tr>

//     <tr><td style="height:80px"></td></tr>

//   </table>
// </td>
// </tr>
// </table>

// </body>
// </html>
//     `;
// };


//email without pdf download button
const buildBulkSalesOrderCreatedHtmlTemplate = (savedOrders, orderDetails) => {
    const {
        documentNumber,
        customerName,
        salesChannel,
        date,
        trackingNumber,
        customerPO,
        shippingAddress,
        billingAddress,
        comments,
        summary
    } = orderDetails;

    console.log("orderDetails in email template items:", orderDetails.items);
    // const productRowsHtml = buildHtmlTemplateForProductListing(orderDetails.items);

    // Calculate totals from saved orders
    const orderSubtotal = savedOrders.length > 0 ? savedOrders[0].subTotal : 0;
    const shippingRate = savedOrders.length > 0 ? savedOrders[0].shippingRate : 0;
    const taxAmount = savedOrders.length > 0 ? savedOrders[0].taxAmount : 0;
    const totalAmount = savedOrders.length > 0 ? savedOrders[0].totalAmount : 0;

    // Calculate discount (if totalAmount doesn't match subTotal + shipping + tax, there's a discount)
    // const calculatedTotal = orderSubtotal + shippingRate + taxAmount;
    const discountAmount = orderDetails.items.reduce((total, item) => total + Number(item.totalDiscount), 0);
    console.log("first item amount :- ", orderDetails.items[0].amount)
    console.log("discount amount ", discountAmount)
    console.log("discount amount type of", typeof discountAmount)

    return `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Order Confirmation Email</title>
</head>
<body style="margin:0; background-color:#f2f3f8; font-family:'Open Sans', sans-serif;">

<table width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#f2f3f8" style="font-family:'Open Sans',sans-serif;">
<tr>
<td>
  <table align="center" width="100%" border="0" cellpadding="0" cellspacing="0" style="background-color:#f2f3f8; max-width:670px; margin:0 auto;">

    <tr><td style="height:80px"></td></tr>

    <tr>
      <td style="text-align:center">
        <a href="https://www.pointaustralia.com.au" target="_blank" rel="noreferrer">
          <img src="https://www.pointaustralia.com.au/_next/image?url=%2Flogo%2Fpoint-austrelia-logo.png&w=640&q=75"  height="100" alt="logo">
        </a>
      </td>
    </tr>

    <tr><td style="height:20px"></td></tr>

    <tr>
      <td>
        <table align="center" width="95%" border="0" cellpadding="0" cellspacing="0" style="max-width:670px; background:#fff; border-radius:3px; text-align:center;">

          <tr><td style="height:40px"></td></tr>

          <tr>
            <td style="padding:0 35px;">
              <h1 style="font-family:'Rubik',sans-serif; color:#1e1e2d; font-weight:500; margin:0; font-size:32px;">
                Order Received
              </h1>

              <p style="color:#455056; font-size:15px; line-height:24px; margin:15px 0 0;">
                Dear ${customerName || 'N/A'},<br>
                We have received your order and we are working on it. You can find your order details on your account history.<br><br>

                Please 
                <a href="https://www.pointaustralia.com.au/app/checkout.ssp" target="_blank" rel="noreferrer" style="color:#2d2b70; font-weight:600; text-decoration:none;">
                  log in
                </a>
                to your account to view or download a PDF copy of your order.<br><br>

                Thank you for your order.
              </p>
            </td>
          </tr>

          <tr><td style="height:20px;"></td></tr>

          <!-- ORDER SUMMARY -->
         <tr>
  <td style="padding:0 35px;">
    <h2 style="text-align:center; font-size:18px; font-weight:600; color:#1e1e2d; margin-top:25px; font-family:'Rubik',sans-serif;">
      Order Summary
    </h2>

    <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:15px;">
      <tr>
        <td align="center">
          <table border="0" cellpadding="0" cellspacing="0" style="font-family:'Open Sans',sans-serif; line-height:16px; margin:7px 0;">

            <tr>
              <td style="padding:5px 20px 5px 0; text-align:right;">
                <span style="color:#81878c; font-size:12px;">Subtotal:</span>
              </td>
              <td style="min-width:80px;">
                <span style="color:#4d5256; font-size:14px;">$${orderSubtotal.toFixed(2)}</span>
              </td>
            </tr>

           ${discountAmount > 0
            ? `
                    <tr>
                    <td style="padding:5px 20px 5px 0; text-align:right;">
                        <span style="color:#81878c; font-size:12px;">Total Discount:</span>
                    </td>
                    <td style="min-width:80px;">
                        <span style="color:#4d5256; font-size:14px;">
                        $${discountAmount.toFixed(2)}
                        </span>
                    </td>
                    </tr>
                `
            : ''
        }




            <tr>
              <td style="padding:5px 20px 5px 0; text-align:right;">
                <span style="color:#81878c; font-size:12px;">Shipping:</span>
              </td>
              <td>
                <span style="color:#4d5256; font-size:14px;">$${shippingRate.toFixed(2)}</span>
              </td>
            </tr>

            <tr>
              <td style="padding:5px 20px 5px 0; text-align:right;">
                <span style="color:#81878c; font-size:12px;">Tax:</span>
              </td>
              <td>
                <span style="color:#4d5256; font-size:14px;">$${taxAmount.toFixed(2)}</span>
              </td>
            </tr>

            <tr style="border-top:2px solid #e8e8e8;">
              <td style="padding:10px 20px 5px 0; text-align:right;">
                <span style="color:#1e1e2d; font-size:14px; font-weight:600;">TOTAL:</span>
              </td>
              <td style="padding-top:10px;">
                <span style="color:#1e1e2d; font-size:16px; font-weight:700;">$${totalAmount.toFixed(2)}</span>
              </td>
            </tr>

          </table>
        </td>
      </tr>

    </table>
  </td>
</tr>


          ${comments && comments.trim() !== '' ? `
          <tr><td style="height:20px;"></td></tr>
          <tr>
            <td style="padding:0 35px;">
              <h3 style="color:#1e1e2d; font-size:14px; margin:0 0 10px 0; font-family:'Rubik',sans-serif; text-align:left;">Comments</h3>
              <p style="color:#4d5256; font-size:13px; line-height:20px; margin:0; text-align:left; padding:10px; background-color:#f8f9fa; border-radius:5px;">
                ${comments}
              </p>
            </td>
          </tr>
          ` : ''}

          <tr><td style="height:40px;"></td></tr>

        </table>
      </td>
    </tr>

    <tr><td style="height:20px;"></td></tr>

    <!-- LOGIN BUTTON -->
    <tr>
      <td style="text-align:center;">
        <a href="https://www.pointaustralia.com.au/login" target="_blank" rel="noreferrer"
          style="background:#74adff; text-decoration:none; font-weight:500; margin-top:35px;
          color:#fff; text-transform:uppercase; font-size:14px; padding:10px 24px;
          display:inline-block; border-radius:50px;">
          Login to Your Account
        </a>
      </td>
    </tr>

    <!-- FOOTER -->
    <tr>
      <td style="text-align:center;">
        <p style="font-size:14px; color:rgba(69,80,86,0.74); line-height:18px; margin:20px 0 0;">
          © <strong>Point Australia</strong>
        </p>
      </td>
    </tr>

    <tr><td style="height:80px"></td></tr>

  </table>
</td>
</tr>
</table>

</body>
</html>
    `;
};


const buildCustomerAccountApprovedHtmlTemplate = (name, email) => `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Account Approved - Welcome!</title>
    <style>
        /* Reset styles */
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: 'Arial', 'Helvetica Neue', Helvetica, sans-serif;
            line-height: 1.6;
            color: #333333;
            background-color: #f6f6f6;
            margin: 0;
            padding: 0;
        }
        
        .email-container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.1);
        }
        
        .header {
            background: linear-gradient(135deg, #28a745 0%, #20c997 100%);
            padding: 40px 20px;
            text-align: center;
            color: white;
        }
        
        .header h1 {
            font-size: 32px;
            margin-bottom: 15px;
            font-weight: bold;
        }
        
        .header p {
            font-size: 18px;
            opacity: 0.95;
            font-weight: 500;
        }
        
        .approval-badge {
            background: rgba(255,255,255,0.2);
            display: inline-block;
            padding: 10px 25px;
            border-radius: 25px;
            margin-top: 15px;
            font-weight: bold;
            font-size: 16px;
            border: 2px solid rgba(255,255,255,0.3);
        }
        
        .content {
            padding: 40px 30px;
        }
        
        .welcome-section {
            text-align: center;
            margin-bottom: 30px;
        }
        
        .welcome-icon {
            font-size: 48px;
            margin-bottom: 20px;
        }
        
        .welcome-text {
            font-size: 20px;
            margin-bottom: 25px;
            color: #333;
            line-height: 1.8;
        }
        
        .highlight {
            color: #28a745;
            font-weight: bold;
        }
        
        .account-info {
            background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
            border-radius: 10px;
            padding: 25px;
            margin: 30px 0;
            border-left: 5px solid #28a745;
        }
        
        .info-title {
            font-size: 18px;
            font-weight: bold;
            color: #28a745;
            margin-bottom: 15px;
            text-align: center;
        }
        
        .info-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 15px;
            margin-top: 20px;
        }
        
        .info-item {
            background: white;
            padding: 15px;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 5px rgba(0,0,0,0.1);
        }
        
        .info-label {
            font-weight: bold;
            color: #555;
            font-size: 14px;
            margin-bottom: 5px;
        }
        
        .info-value {
            color: #333;
            font-size: 16px;
            font-weight: 600;
        }
        
        .features-section {
            background: #e8f5e8;
            border-radius: 10px;
            padding: 30px;
            margin: 30px 0;
        }
        
        .features-title {
            color: #2d5a2d;
            text-align: center;
            margin-bottom: 25px;
            font-size: 20px;
            font-weight: bold;
        }
        
        .features-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 20px;
        }
        
        .feature-card {
            background: white;
            padding: 20px;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            transition: transform 0.3s ease;
        }
        
        .feature-card:hover {
            transform: translateY(-5px);
        }
        
        .feature-icon {
            font-size: 32px;
            margin-bottom: 15px;
            color: #28a745;
        }
        
        .feature-title {
            font-weight: bold;
            color: #333;
            margin-bottom: 10px;
            font-size: 16px;
        }
        
        .feature-desc {
            color: #666;
            font-size: 14px;
            line-height: 1.5;
        }
        
        .cta-section {
            text-align: center;
            margin: 40px 0;
            padding: 30px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            border-radius: 12px;
            color: white;
        }
        
        .cta-title {
            font-size: 24px;
            margin-bottom: 15px;
            font-weight: bold;
        }
        
        .cta-text {
            font-size: 16px;
            margin-bottom: 25px;
            opacity: 0.9;
        }
        
        .cta-button {
            display: inline-block;
            background: white;
            color: #667eea;
            padding: 16px 40px;
            text-decoration: none;
            border-radius: 8px;
            font-weight: bold;
            font-size: 18px;
            transition: all 0.3s ease;
            box-shadow: 0 4px 15px rgba(0,0,0,0.2);
        }
        
        .cta-button:hover {
            transform: translateY(-2px);
            box-shadow: 0 6px 20px rgba(0,0,0,0.3);
        }
        
        .next-steps {
            background: #fff3cd;
            border-radius: 10px;
            padding: 25px;
            margin: 30px 0;
            border-left: 5px solid #ffc107;
        }
        
        .steps-title {
            color: #856404;
            margin-bottom: 20px;
            font-size: 18px;
            font-weight: bold;
            text-align: center;
        }
        
        .steps-list {
            list-style: none;
        }
        
        .steps-list li {
            margin-bottom: 15px;
            padding-left: 35px;
            position: relative;
            font-size: 15px;
        }
        
        .steps-list li:before {
            content: "➤";
            position: absolute;
            left: 0;
            color: #28a745;
            font-weight: bold;
            font-size: 18px;
        }
        
        .support-section {
            text-align: center;
            margin-top: 30px;
            padding-top: 25px;
            border-top: 2px solid #eaeaea;
        }
        
        .support-title {
            color: #333;
            margin-bottom: 20px;
            font-size: 18px;
            font-weight: bold;
        }
        
        .support-contact {
            background: #f8f9fa;
            padding: 20px;
            border-radius: 8px;
            margin: 20px 0;
        }
        
        .contact-item {
            margin-bottom: 10px;
            font-size: 15px;
            color: #555;
        }
        
        .footer {
            background: linear-gradient(135deg, #2c3e50 0%, #34495e 100%);
            color: #ecf0f1;
            padding: 30px 20px;
            text-align: center;
        }
        
        .footer p {
            margin-bottom: 10px;
            font-size: 14px;
        }
        
        .social-links {
            margin: 20px 0;
        }
        
        .social-links a {
            display: inline-block;
            margin: 0 12px;
            color: #ecf0f1;
            text-decoration: none;
            font-size: 14px;
            transition: color 0.3s ease;
        }
        
        .social-links a:hover {
            color: #3498db;
        }
        
        .company-info {
            font-size: 12px;
            color: #bdc3c7;
            margin-top: 20px;
            line-height: 1.6;
        }
        
        @media only screen and (max-width: 600px) {
            .content {
                padding: 30px 20px;
            }
            
            .header {
                padding: 30px 15px;
            }
            
            .header h1 {
                font-size: 26px;
            }
            
            .welcome-text {
                font-size: 18px;
            }
            
            .info-grid {
                grid-template-columns: 1fr;
            }
            
            .features-grid {
                grid-template-columns: 1fr;
            }
            
            .cta-button {
                display: block;
                margin: 0 auto;
            }
        }
    </style>
</head>
<body>
    <div class="email-container">
        <!-- Header Section -->
        <div class="header">
            <h1>🎉 Account Approved!</h1>
            <p>Welcome to Our Business Platform</p>
            <div class="approval-badge">ACCOUNT ACTIVE</div>
        </div>
        
        <!-- Main Content -->
        <div class="content">
            <!-- Welcome Section -->
            <div class="welcome-section">
                <div class="welcome-icon">✅</div>
                <p class="welcome-text">
                    Congratulations <span class="highlight">${name}</span>!<br>
                    Your business account has been successfully approved and is now active.
                </p>
                <p class="welcome-text">
                    You now have full access to our platform and can start placing orders, 
                    managing your account, and exploring all the features available to our valued business partners.
                </p>
            </div>
            
            <!-- Account Information -->
            <div class="account-info">
                <div class="info-title">Your Account Details</div>
                <div class="info-grid">
                    <div class="info-item">
                        <div class="info-label">Full Name</div>
                        <div class="info-value">${name}</div>
                    </div>
                    <div class="info-item">
                        <div class="info-label">Email Address</div>
                        <div class="info-value">${email}</div>
                    </div>
                    <div class="info-item">
                        <div class="info-label">Account Status</div>
                        <div class="info-value" style="color: #28a745;">Active ✅</div>
                    </div>
                    <div class="info-item">
                        <div class="info-label">Approval Date</div>
                        <div class="info-value">${new Date().toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
})}</div>
                    </div>
                </div>
            </div>
            
            <!-- Features Section -->
            <div class="features-section">
                <div class="features-title">🚀 What You Can Do Now</div>
                <div class="features-grid">
                    <div class="feature-card">
                        <div class="feature-icon">📦</div>
                        <div class="feature-title">Place Orders</div>
                        <div class="feature-desc">Access our complete product catalog and place orders anytime</div>
                    </div>
                    <div class="feature-card">
                        <div class="feature-icon">📊</div>
                        <div class="feature-title">Track Orders</div>
                        <div class="feature-desc">Monitor your order status and delivery in real-time</div>
                    </div>
                    <div class="feature-card">
                        <div class="feature-icon">💳</div>
                        <div class="feature-title">Manage Payments</div>
                        <div class="feature-desc">Set up payment methods and view transaction history</div>
                    </div>
                    <div class="feature-card">
                        <div class="feature-icon">👥</div>
                        <div class="feature-title">Account Management</div>
                        <div class="feature-desc">Update your profile and business information</div>
                    </div>
                </div>
            </div>
            
            <!-- Next Steps -->
            <div class="next-steps">
                <div class="steps-title">📝 Quick Start Guide</div>
                <ul class="steps-list">
                    <li>Complete your business profile with all required details</li>
                    <li>Explore our product catalog and featured items</li>
                    <li>Set up your preferred payment and shipping methods</li>
                    <li>Download our mobile app for on-the-go access</li>
                    <li>Bookmark your account dashboard for quick access</li>
                </ul>
            </div>
            
            <!-- CTA Section -->
            <div class="cta-section">
                <div class="cta-title">Ready to Get Started?</div>
                <div class="cta-text">Access your account now and explore all the features available to you</div>
                <a href="#" class="cta-button">Access My Account</a>
            </div>
            
            <!-- Support Section -->
            <div class="support-section">
                <div class="support-title">💼 Need Assistance?</div>
                <div class="support-contact">
                    <div class="contact-item">
                        <strong>Customer Support:</strong> support@yourcompany.com
                    </div>
                    <div class="contact-item">
                        <strong>Sales Team:</strong> sales@yourcompany.com
                    </div>
                    <div class="contact-item">
                        <strong>Phone:</strong> +1 (555) 123-4567
                    </div>
                    <div class="contact-item">
                        <strong>Business Hours:</strong> Mon-Fri 8AM-6PM EST
                    </div>
                </div>
                <p style="color: #666; font-size: 14px; margin-top: 15px;">
                    Our dedicated account management team is here to ensure your success with our platform.
                </p>
            </div>
        </div>
        
        <!-- Footer -->
        <div class="footer">
            <p>Welcome to the family! We're excited to partner with you.</p>
            
            <div class="social-links">
                <a href="#">LinkedIn</a>
                <a href="#">Twitter</a>
                <a href="#">Facebook</a>
                <a href="#">Instagram</a>
            </div>
            
            <p class="company-info">
                © ${new Date().getFullYear()} Your Company Name. All rights reserved.<br>
                123 Business Avenue, Suite 500, City, State 12345<br>
                <a href="#" style="color: #bdc3c7; text-decoration: underline;">Privacy Policy</a> | 
                <a href="#" style="color: #bdc3c7; text-decoration: underline;">Terms of Service</a> |
                <a href="#" style="color: #bdc3c7; text-decoration: underline;">Unsubscribe</a>
            </p>
        </div>
    </div>
</body>
</html>
`;

const buildHtmlTemplateForOtp = (otp) => { return `<h1>OTP: ${otp}</h1>` }

const buildHtmlTemplateContactUs = (contactUsData) => {
    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>New Contact Us Submission</title>
    </head>
    <body style="margin: 0; padding: 0; font-family: Arial, sans-serif; background-color: #f4f4f4;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f4f4; padding: 20px;">
            <tr>
                <td align="center">
                    <table width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
                        <!-- Header -->
                        <tr>
                            <td style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center;">
                                <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: bold;">
                                    New Contact Submission
                                </h1>
                            </td>
                        </tr>
                        
                        <!-- Content -->
                        <tr>
                            <td style="padding: 40px 30px;">
                                <p style="margin: 0 0 20px; color: #666; font-size: 16px;">
                                    You have received a new contact form submission with the following details:
                                </p>
                                
                                <!-- Contact Details -->
                                <table width="100%" cellpadding="0" cellspacing="0" style="margin-top: 20px;">
                                    <tr>
                                        <td style="padding: 15px; background-color: #f8f9fa; border-left: 4px solid #667eea;">
                                            <table width="100%" cellpadding="8" cellspacing="0">
                                                <tr>
                                                    <td style="width: 140px; color: #333; font-weight: bold; font-size: 14px; vertical-align: top;">
                                                        Full Name:
                                                    </td>
                                                    <td style="color: #555; font-size: 14px;">
                                                        ${contactUsData.FullName}
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td style="padding-top: 12px; color: #333; font-weight: bold; font-size: 14px; vertical-align: top;">
                                                        Company:
                                                    </td>
                                                    <td style="padding-top: 12px; color: #555; font-size: 14px;">
                                                        ${contactUsData.Company}
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td style="padding-top: 12px; color: #333; font-weight: bold; font-size: 14px; vertical-align: top;">
                                                        Email:
                                                    </td>
                                                    <td style="padding-top: 12px; color: #555; font-size: 14px;">
                                                        <a href="mailto:${contactUsData.Email}" style="color: #667eea; text-decoration: none;">
                                                            ${contactUsData.Email}
                                                        </a>
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td style="padding-top: 12px; color: #333; font-weight: bold; font-size: 14px; vertical-align: top;">
                                                        Phone Number:
                                                    </td>
                                                    <td style="padding-top: 12px; color: #555; font-size: 14px;">
                                                        <a href="tel:${contactUsData.PhoneNumber}" style="color: #667eea; text-decoration: none;">
                                                            ${contactUsData.PhoneNumber}
                                                        </a>
                                                    </td>
                                                </tr>
                                                <tr>
                                                    <td style="padding-top: 12px; color: #333; font-weight: bold; font-size: 14px; vertical-align: top;">
                                                        Address:
                                                    </td>
                                                    <td style="padding-top: 12px; color: #555; font-size: 14px;">
                                                        ${contactUsData.Address}
                                                    </td>
                                                </tr>
                                            </table>
                                        </td>
                                    </tr>
                                </table>
                                
                                <!-- Message Section -->
                                <table width="100%" cellpadding="0" cellspacing="0" style="margin-top: 25px;">
                                    <tr>
                                        <td style="padding: 20px; background-color: #f8f9fa; border-left: 4px solid #764ba2; border-radius: 4px;">
                                            <h3 style="margin: 0 0 12px; color: #333; font-size: 16px; font-weight: bold;">
                                                Message:
                                            </h3>
                                            <p style="margin: 0; color: #555; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">
                                                ${contactUsData.Message}
                                            </p>
                                        </td>
                                    </tr>
                                </table>
                                
                                <!-- Submission Time -->
                                <p style="margin: 25px 0 0; color: #999; font-size: 13px; text-align: center;">
                                    Submitted on ${new Date(contactUsData.createdAt || Date.now()).toLocaleString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    })}
                                </p>
                            </td>
                        </tr>
                        
                        <!-- Footer -->
                        <tr>
                            <td style="background-color: #f8f9fa; padding: 20px; text-align: center; border-top: 1px solid #e0e0e0;">
                                <p style="margin: 0; color: #999; font-size: 12px;">
                                    This is an automated message from your contact form.
                                </p>
                            </td>
                        </tr>
                    </table>
                </td>
            </tr>
        </table>
    </body>
    </html>
    `;
};

const buildHtmlTemplateForResendEmailToAll = (
    Password,
    customerEmail,
    customerName
) => {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Point Australia - Login Details</title>
</head>

<body style="margin:0; background-color:#f2f3f8; font-family:'Open Sans', sans-serif;">

<table width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#f2f3f8">
  <tr>
    <td>
      <table align="center" width="100%" style="max-width:670px; margin:0 auto;">

        <tr><td style="height:80px"></td></tr>

        <!-- Logo -->
        <tr>
          <td style="text-align:center">
            <a href="https://www.pointaustralia.com.au" target="_blank">
              <img
                src="https://www.pointaustralia.com.au/_next/image?url=%2Flogo%2Fpoint-austrelia-logo.png&w=640&q=75"
                height="100"
                alt="Point Australia"
              />
            </a>
          </td>
        </tr>

        <tr><td style="height:20px"></td></tr>

        <!-- Main Card -->
        <tr>
          <td>
            <table
              align="center"
              width="95%"
              style="background:#ffffff; border-radius:3px; text-align:center;"
            >

              <tr><td style="height:40px"></td></tr>

              <tr>
                <td style="padding:0 35px;">

                  <h1 style="color:#1e1e2d; font-weight:500; margin:0; font-size:32px;">
                    Account Login Details
                  </h1>

                  <p style="color:#455056; font-size:15px; line-height:24px; margin:20px 0 0;">
                    Dear Customer ${customerName},
                  </p>

                  <p style="color:#455056; font-size:15px; line-height:24px; margin:15px 0 0;">
                    Please see your login details below for <strong>Point Australia</strong>.
                    Kindly visit our website
                    <a href="https://www.pointaustralia.com.au" target="_blank" style="color:#2d2b70; font-weight:600;">
                      www.pointaustralia.com.au
                    </a>
                    and log in using the following credentials:
                  </p>

                  

                  <p style="color:#000000; font-size:16px; margin:10px 0; padding-left: 20px; text-align:left;">
                    <strong>Email:</strong> ${customerEmail}
                  </p>

                    <p style="color:#000000; font-size:16px; margin:10px 0; padding-left: 20px; text-align:left;">
                    <strong>Password:</strong> ${Password}
                    </p>
    

                  <p style="color:#455056; font-size:15px; line-height:24px; margin-top:25px;">
                    For security reasons, we strongly recommend that you reset your password
                    after logging in. You can reset your password from the
                    <strong> My Account </strong> section or by clicking the
                    <strong> "Forgot Password" </strong> link on the login page.
                  </p>

                  <p style="color:#455056; font-size:15px; line-height:24px; margin-top:15px;">
                    If you need further assistance regarding password reset, please contact us at
                    <a href="tel:0756782010" style="color:#2d2b70; font-weight:600;">
                      (07) 5678 2010
                    </a>.
                  </p>

                </td>
              </tr>

              <tr><td style="height:40px"></td></tr>

            </table>
          </td>
        </tr>

        <tr><td style="height:20px"></td></tr>

        <!-- Footer -->
        <tr>
          <td style="text-align:center;">
            <p style="font-size:14px; color:rgba(69,80,86,0.74);">
              © <strong>Point Australia</strong>
            </p>
          </td>
        </tr>

        <tr><td style="height:80px"></td></tr>

      </table>
    </td>
  </tr>
</table>

</body>
</html>
`;
};


// Fixed sendMail function in helper.js
const sendMail = async (subject, email, htmlTemplate, AdminHtmlTemplate) => {

    try {
        const adminEmails = await AdminEmails.find({
            "email.active": true
        });

        // Extract all active email addresses from the nested structure
        const adminEmailAddresses = adminEmails.flatMap(admin =>
            admin.email
                .filter(emailObj => emailObj.active)
                .map(emailObj => emailObj.email)
        );

        console.log("sending email to:", email);

        const result = await resend.emails.send({
            from: 'Point Australia <noreply@pointaustralia.com.au>',
            to: email,
            bcc: adminEmailAddresses,
            subject: subject,
            html: htmlTemplate,
        });

        // for admins
        if (AdminHtmlTemplate) {
            await resend.emails.send({
                from: 'Point Australia <noreply@pointaustralia.com.au>',
                to: adminEmailAddresses,
                subject: "New Customer Registration Successful",
                html: AdminHtmlTemplate,
            });
        }

        console.log("email sent successfully ", result);
        console.log("email sent successfully to", email);
        console.log("emails also sent to ", adminEmailAddresses);

        return { success: true, result };

    } catch (err) {
        console.log("error in sending email", err);
        throw new Error(`Email sending failed: ${err.message}`);
    }
};

const sendMailOtp = async (subject, email, htmlTemplate) => {

    try {

        const result = await resend.emails.send({
            from: 'Point Australia <noreply@pointaustralia.com.au>',
            to: email,
            subject: subject,
            html: htmlTemplate,
        });

        if (!result) {
            throw new Error(`Email sending failed: ${err.message}`);
        }

        console.log("email sennt successfully", result)

        return { success: true, result };

    } catch (err) {
        console.log("error in sending email", err);
        throw new Error(`Email sending failed: ${err.message}`);
    }
};

///DELET FROM CLAUDE FRONT
async function invalidateImageFromCloudFront(key) {

    if (!key.startsWith('/')) {
        key = '/' + key;
    }

    const command = new CreateInvalidationCommand({
        DistributionId: process.env.CLAUDE_FRONT_DISTRIBUTION_ID || 'E31HSYNT2QBGOT',
        InvalidationBatch: {
            CallerReference: Date.now().toString(),
            Paths: {
                Quantity: 1,
                Items: [key],
            },
        },
    });

    const response = await cloudfrontClient.send(command);
    return response;
}

const formatAddress = (address, addressType = 'shipping') => {
    // Case 1: If address is null/undefined/empty
    if (!address) return '';

    // Case 2: If address is already a string, return as-is
    if (typeof address === 'string') return address.trim();

    // Case 3: If address is not an object, convert to string
    if (typeof address !== 'object') return String(address).trim();

    // Determine field names based on address type
    const isShipping = addressType.toLowerCase() === 'shipping';

    // Case 4: Object with addressLineOne format (from CSV import)
    const addressLineField = isShipping ? 'shippingAddressLineOne' : 'billingAddressLineOne';
    if (address[addressLineField]) {
        return address[addressLineField].trim();
    }

    // Case 5: Object with separate fields
    const addressParts = [];

    // Define field names based on address type
    const fieldOne = isShipping ? 'shippingAddressOne' : 'billingAddressOne';
    const fieldTwo = isShipping ? 'shippingAddressTwo' : 'billingAddressTwo';
    const fieldThree = isShipping ? 'shippingAddressThree' : 'billingAddressThree';
    const fieldCity = isShipping ? 'shippingCity' : 'billingCity';
    const fieldState = isShipping ? 'shippingState' : 'billingState';
    const fieldZip = isShipping ? 'shippingZip' : 'billingZip';

    // Add non-empty fields to address parts
    if (address[fieldOne] && address[fieldOne].trim()) {
        addressParts.push(address[fieldOne].trim());
    }
    if (address[fieldTwo] && address[fieldTwo].trim()) {
        addressParts.push(address[fieldTwo].trim());
    }
    if (address[fieldThree] && address[fieldThree].trim()) {
        addressParts.push(address[fieldThree].trim());
    }

    // Add city, state, zip if they exist
    const cityStateZipParts = [];
    if (address[fieldCity] && address[fieldCity].trim()) {
        cityStateZipParts.push(address[fieldCity].trim());
    }
    if (address[fieldState] && address[fieldState].trim()) {
        cityStateZipParts.push(address[fieldState].trim());
    }
    if (address[fieldZip] && address[fieldZip].trim()) {
        cityStateZipParts.push(address[fieldZip].trim());
    }

    // Combine address lines with city/state/zip
    if (cityStateZipParts.length > 0) {
        addressParts.push(cityStateZipParts.join(', '));
    }

    // Return formatted address or empty string
    return addressParts.length > 0 ? addressParts.join(', ') : '';
};

const sendRsetPasswordEMailToAllCustomers = async (email, subject, htmlTemplate) => {
    try {

        const result = await resend.emails.send({
            from: 'Point Australia <noreply@pointaustralia.com.au>',
            to: email,
            subject: subject,
            html: htmlTemplate,
        });

        console.log("Email sent successfully:", result);
        return "Email sent successfully";

    } catch (error) {
        console.log("Error sending email:", error);
        throw new Error("Something went wrong while sending email");
    }
}




export {
    generateAccessAndRefreshTokens,
    extractQuantityFromPackType,
    parsePackTypes,
    sendEMail,
    getProductImagesPaths,
    getSignedImageUrl,
    getExtensionFromMime,
    sendMail,
    buildRegistrationHtmlTemplate,
    buildBulkSalesOrderCreatedHtmlTemplate,
    buildCustomerAccountApprovedHtmlTemplate,
    buildHtmlTemplateForOtp,
    sendMailOtp,
    invalidateImageFromCloudFront,
    buildHtmlTemplateContactUs,
    formatAddress,
    buildHtmlTemplateForResendEmailToAll,
    sendRsetPasswordEMailToAllCustomers,
    buildRegistrationHtmlTemplateForAdmin
}
