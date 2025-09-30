import { Resend } from 'resend'
import User from '../models/user.schema.js'
import { s3 } from '../app.js'
import { GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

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

export {
    generateAccessAndRefreshTokens,
    extractQuantityFromPackType,
    parsePackTypes,
    sendEMail,
    getProductImagesPaths,
    getSignedImageUrl,
    getExtensionFromMime
}
