import { Resend } from 'resend'
import User from '../models/user.schema.js'
import { s3 } from '../app.js'
import { GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import dotenv from 'dotenv'

dotenv.config()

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


const emailHtml = (resetLink) => {
    return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Password Reset</title>
        <style>
            * {
                margin: 0;
                padding: 0;
                box-sizing: border-box;
            }
            
            body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;
                line-height: 1.6;
                color: #333;
                background-color: #f8f9fa;
                padding: 20px;
            }
            
            .email-container {
                max-width: 600px;
                margin: 0 auto;
                background-color: #ffffff;
                border-radius: 12px;
                box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
                overflow: hidden;
            }
            
            .header {
                background: linear-gradient(135deg, #2E2F7F, #4A4CA8);
                color: white;
                padding: 30px;
                text-align: center;
            }
            
            .header h1 {
                font-size: 24px;
                font-weight: 600;
                margin-bottom: 5px;
            }
            
            .header p {
                font-size: 14px;
                opacity: 0.9;
            }
            
            .content {
                padding: 40px 30px;
                text-align: center;
            }
            
            .message {
                font-size: 16px;
                color: #555;
                margin-bottom: 30px;
                line-height: 1.5;
            }
            
            .reset-button {
                display: inline-block;
                background-color: #2E2F7F;
                color: white !important;
                text-decoration: none;
                padding: 15px 35px;
                border-radius: 8px;
                font-size: 16px;
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                transition: all 0.3s ease;
                box-shadow: 0 4px 15px rgba(46, 47, 127, 0.3);
                border: none;
                cursor: pointer;
            }
            
            .reset-button:hover {
                background-color: #252669;
                transform: translateY(-2px);
                box-shadow: 0 6px 20px rgba(46, 47, 127, 0.4);
            }
            
            .reset-button:active {
                transform: translateY(0);
                box-shadow: 0 2px 10px rgba(46, 47, 127, 0.3);
            }
            
            .footer {
                background-color: #f8f9fa;
                padding: 25px 30px;
                text-align: center;
                border-top: 1px solid #e9ecef;
            }
            
            .footer p {
                font-size: 12px;
                color: #6c757d;
                margin-bottom: 5px;
            }
            
            .security-note {
                background-color: #fff3cd;
                border: 1px solid #ffeaa7;
                border-radius: 6px;
                padding: 15px;
                margin: 25px 0;
                font-size: 13px;
                color: #856404;
            }
            
            @media (max-width: 600px) {
                .email-container {
                    margin: 10px;
                    border-radius: 8px;
                }
                
                .header, .content, .footer {
                    padding: 20px;
                }
                
                .reset-button {
                    padding: 12px 25px;
                    font-size: 14px;
                }
            }
        </style>
    </head>
    <body>
        <div class="email-container">
            <div class="header">
                <h1>🔐 Password Reset</h1>
                <p>Secure password reset request</p>
            </div>
            
            <div class="content">
                <p class="message">
                    We received a request to reset your password.<br>
                    Click the button below to create a new password.
                </p>
                
                <a href="${resetLink}" class="reset-button">
                    Reset Password
                </a>
                
                <div class="security-note">
                    <strong>⚠️ Security Notice:</strong> This link expires in 1 hour for your security.
                </div>
            </div>
            
            <div class="footer">
                <p>If you didn't request this password reset, please ignore this email.</p>
                <p>Your password will remain unchanged.</p>
            </div>
        </div>
    </body>
    </html>`;
}

const sendEMail = async (email, subject, resetLink) => {
    try {
        const resend = new Resend(process.env.RESEND_API_KEY);

        const result = await resend.emails.send({
            from: 'Security <onboarding@resend.dev>',
            to: email,
            subject: subject,
            html: emailHtml(resetLink),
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

        console.log("Keys:", keys);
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

const resend = new Resend(process.env.RESEND_API_KEY || 're_CcZzBCbT_GpNifNA4ue4N3d4k3G1SKDQ5');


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

//function to send email
const sendMail = async (subject, email) => {
    console.log("sending email to ", email);

    await resend.emails.send({
        from: 'Acme <onboarding@resend.dev>',
        to: email,
        subject: subject,
        html: htmlTemplate,
    }).then((res) => {
        console.log("email sent successfully to", email);
    }).catch((err) => {
        console.log("error in sending email", err);
    });
}

export {
    generateAccessAndRefreshTokens,
    extractQuantityFromPackType,
    parsePackTypes,
    sendEMail,
    getProductImagesPaths,
    getSignedImageUrl,
    getExtensionFromMime,
    sendMail
}
