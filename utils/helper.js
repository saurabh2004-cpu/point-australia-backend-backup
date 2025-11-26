import { Resend } from 'resend'
import User from '../models/user.schema.js'
import { s3 } from '../app.js'
import { GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import dotenv from 'dotenv'
import AdminEmails from '../models/adminEmail.schema.js'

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

        const result = await resend.emails.send({
            from: 'PointAustralia <onboarding@thesocio.in>',
            to: email,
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


const buildRegistrationHtmlTemplate = (name, email) => {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Welcome to Our Platform</title>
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
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
        }
        
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            padding: 30px 20px;
            text-align: center;
            color: white;
        }
        
        .header h1 {
            font-size: 28px;
            margin-bottom: 10px;
            font-weight: bold;
        }
        
        .header p {
            font-size: 16px;
            opacity: 0.9;
        }
        
        .content {
            padding: 40px 30px;
        }
        
        .welcome-text {
            font-size: 18px;
            margin-bottom: 25px;
            color: #333;
            line-height: 1.8;
        }
        
        .highlight {
            color: #667eea;
            font-weight: bold;
        }
        
        .user-info {
            background-color: #f8f9fa;
            border-left: 4px solid #667eea;
            padding: 20px;
            margin: 25px 0;
            border-radius: 4px;
        }
        
        .info-item {
            margin-bottom: 8px;
            font-size: 15px;
        }
        
        .info-label {
            font-weight: bold;
            color: #555;
        }
        
        .next-steps {
            background-color: #e8f4fd;
            border-radius: 8px;
            padding: 25px;
            margin: 30px 0;
        }
        
        .next-steps h3 {
            color: #2c5aa0;
            margin-bottom: 15px;
            font-size: 18px;
        }
        
        .steps-list {
            list-style: none;
        }
        
        .steps-list li {
            margin-bottom: 12px;
            padding-left: 25px;
            position: relative;
        }
        
        .steps-list li:before {
            content: "✓";
            position: absolute;
            left: 0;
            color: #28a745;
            font-weight: bold;
        }
        
        .cta-button {
            display: inline-block;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 14px 35px;
            text-decoration: none;
            border-radius: 5px;
            font-weight: bold;
            font-size: 16px;
            margin: 20px 0;
            text-align: center;
        }
        
        .support-section {
            text-align: center;
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid #eaeaea;
        }
        
        .support-text {
            color: #666;
            font-size: 14px;
            margin-bottom: 15px;
        }
        
        .footer {
            background-color: #2c3e50;
            color: #ecf0f1;
            padding: 25px 20px;
            text-align: center;
        }
        
        .footer p {
            margin-bottom: 10px;
            font-size: 13px;
        }
        
        .social-links {
            margin: 15px 0;
        }
        
        .social-links a {
            display: inline-block;
            margin: 0 10px;
            color: #ecf0f1;
            text-decoration: none;
            font-size: 13px;
        }
        
        .company-info {
            font-size: 12px;
            color: #bdc3c7;
            margin-top: 15px;
        }
        
        @media only screen and (max-width: 600px) {
            .content {
                padding: 30px 20px;
            }
            
            .header h1 {
                font-size: 24px;
            }
            
            .welcome-text {
                font-size: 16px;
            }
            
            .cta-button {
                display: block;
                margin-left: auto;
                margin-right: auto;
            }
        }
    </style>
</head>
<body>
    <div class="email-container">
        <!-- Header Section -->
        <div class="header">
            <h1>Welcome Aboard! 🎉</h1>
            <p>Your account has been successfully created</p>
        </div>
        
        <!-- Main Content -->
        <div class="content">
            <p class="welcome-text">
                Hello <span class="highlight">${name}</span>,
            </p>
            
            <p class="welcome-text">
                Thank you for registering with us! We're excited to have you join our community. 
                Your account has been successfully created and you're now ready to explore all the features we offer.
            </p>
            
            <!-- User Information -->
            <div class="user-info">
                <div class="info-item">
                    <span class="info-label">Full Name:</span> ${name}
                </div>
                <div class="info-item">
                    <span class="info-label">Email Address:</span> ${email}
                </div>
                <div class="info-item">
                    <span class="info-label">Registration Date:</span> ${new Date().toLocaleDateString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    })}
                </div>
            </div>
            
            <!-- Next Steps -->
            <div class="next-steps">
                <h3>🚀 Get Started</h3>
                <ul class="steps-list">
                    <li>Complete your profile setup</li>
                    <li>Explore our platform features</li>
                    <li>Connect with other members</li>
                    <li>Check out our getting started guide</li>
                </ul>
            </div>
            
            <!-- CTA Button -->
            <div style="text-align: center;">
                <a href="#" class="cta-button">Access Your Account</a>
            </div>
            
            <!-- Support Section -->
            <div class="support-section">
                <p class="support-text">
                    Need help? Our support team is here for you
                </p>
                <p style="color: #666; font-size: 14px;">
                    Email: support@yourcompany.com<br>
                    Phone: +1 (555) 123-4567
                </p>
            </div>
        </div>
        
        <!-- Footer -->
        <div class="footer">
            <p>Follow us on social media</p>
            <div class="social-links">
                <a href="#">Twitter</a>
                <a href="#">Facebook</a>
                <a href="#">LinkedIn</a>
                <a href="#">Instagram</a>
            </div>
            <p class="company-info">
                © ${new Date().getFullYear()} Your Company Name. All rights reserved.<br>
                123 Business Street, City, State 12345<br>
                <a href="#" style="color: #bdc3c7; text-decoration: underline;">Unsubscribe</a> | 
                <a href="#" style="color: #bdc3c7; text-decoration: underline;">Privacy Policy</a>
            </p>
        </div>
    </div>
</body>
</html>
    `;
}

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

    // Calculate totals
    const orderSubtotal = savedOrders.reduce((sum, order) => sum + (order.amount || 0), 0);
    const totalTax = savedOrders.reduce((sum, order) => {
        if (order.taxable && order.taxPercentages > 0) {
            return sum + (order.amount * (order.taxPercentages / 100));
        }
        return sum;
    }, 0);
    const orderTotal = orderSubtotal + totalTax;

    // Group orders by type for better organization
    const individualOrders = savedOrders.filter(order => order.type === 'individual');
    const groupOrders = savedOrders.filter(order => order.type === 'group');

    // Format address function
    const formatAddress = (address) => {
        if (typeof address === 'string') return address;
        if (address && typeof address === 'object') {
            const lines = [
                address.shippingAddressLineOne || address.billingAddressLineOne,
                address.shippingAddressLineTwo || address.billingAddressLineTwo,
                address.shippingAddressLineThree || address.billingAddressLineThree,
                `${address.shippingCity || address.billingCity || ''} ${address.shippingState || address.billingState || ''} ${address.shippingZip || address.billingZip || ''}`.trim(),
                address.shippingCountry || address.billingCountry
            ].filter(line => line && line.trim() !== '');

            return lines.join('<br>');
        }
        return 'Not specified';
    };

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Bulk Sales Orders Confirmation</title>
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
            max-width: 800px;
            margin: 0 auto;
            background-color: #ffffff;
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
        }
        
        .header {
            background: linear-gradient(135deg, #2c5aa0 0%, #1e3d72 100%);
            padding: 30px 20px;
            text-align: center;
            color: white;
        }
        
        .header h1 {
            font-size: 28px;
            margin-bottom: 10px;
            font-weight: bold;
        }
        
        .header p {
            font-size: 16px;
            opacity: 0.9;
        }
        
        .order-number {
            background: rgba(255,255,255,0.1);
            display: inline-block;
            padding: 8px 20px;
            border-radius: 20px;
            margin-top: 10px;
            font-weight: bold;
        }
        
        .bulk-badge {
            background: #28a745;
            color: white;
            padding: 4px 12px;
            border-radius: 12px;
            font-size: 12px;
            font-weight: bold;
            margin-left: 10px;
        }
        
        .content {
            padding: 40px 30px;
        }
        
        .section {
            margin-bottom: 30px;
        }
        
        .section-title {
            color: #2c5aa0;
            border-bottom: 2px solid #2c5aa0;
            padding-bottom: 8px;
            margin-bottom: 15px;
            font-size: 18px;
            font-weight: bold;
            display: flex;
            align-items: center;
            justify-content: space-between;
        }
        
        .order-summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-bottom: 25px;
        }
        
        .summary-card {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 6px;
            text-align: center;
            border: 1px solid #e0e0e0;
        }
        
        .summary-number {
            font-size: 24px;
            font-weight: bold;
            color: #2c5aa0;
            margin-bottom: 5px;
        }
        
        .summary-label {
            font-size: 14px;
            color: #666;
        }
        
        .info-card {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 6px;
            border-left: 4px solid #2c5aa0;
            margin-bottom: 10px;
        }
        
        .info-label {
            font-weight: bold;
            color: #555;
            font-size: 14px;
            margin-bottom: 5px;
        }
        
        .info-value {
            color: #333;
            font-size: 15px;
        }
        
        /* Items Table */
        .items-table {
            width: 100%;
            border-collapse: collapse;
            margin: 20px 0;
            background: white;
            font-size: 14px;
        }
        
        .items-table th {
            background: #2c5aa0;
            color: white;
            padding: 12px 10px;
            text-align: left;
            font-weight: bold;
        }
        
        .items-table td {
            padding: 10px 10px;
            border-bottom: 1px solid #e0e0e0;
        }
        
        .items-table tr:hover {
            background: #f8f9fa;
        }
        
        .text-right {
            text-align: right;
        }
        
        .text-center {
            text-align: center;
        }
        
        .type-badge {
            padding: 2px 8px;
            border-radius: 10px;
            font-size: 11px;
            font-weight: bold;
        }
        
        .type-individual {
            background: #e3f2fd;
            color: #1976d2;
        }
        
        .type-group {
            background: #f3e5f5;
            color: #7b1fa2;
        }
        
        /* Totals Section */
        .totals-section {
            background: #f8f9fa;
            padding: 20px;
            border-radius: 6px;
            margin: 25px 0;
        }
        
        .total-row {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            border-bottom: 1px solid #e0e0e0;
        }
        
        .total-row:last-child {
            border-bottom: none;
            font-weight: bold;
            font-size: 18px;
            color: #2c5aa0;
        }
        
        .grand-total {
            font-size: 20px;
            font-weight: bold;
            color: #2c5aa0;
        }
        
        /* Address Section */
        .address-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
        }
        
        .address-card {
            background: #f8f9fa;
            padding: 15px;
            border-radius: 6px;
            border: 1px solid #e0e0e0;
        }
        
        .address-title {
            font-weight: bold;
            color: #2c5aa0;
            margin-bottom: 10px;
            font-size: 16px;
        }
        
        /* Comments Section */
        .comments-section {
            background: #fff8e1;
            padding: 20px;
            border-radius: 6px;
            border-left: 4px solid #ffc107;
        }
        
        .comments-title {
            font-weight: bold;
            color: #333;
            margin-bottom: 10px;
        }
        
        .cta-section {
            text-align: center;
            margin: 30px 0;
            padding: 25px;
            background: linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%);
            border-radius: 8px;
        }
        
        .cta-button {
            display: inline-block;
            background: linear-gradient(135deg, #2c5aa0 0%, #1e3d72 100%);
            color: white;
            padding: 14px 35px;
            text-decoration: none;
            border-radius: 5px;
            font-weight: bold;
            font-size: 16px;
            margin: 10px;
        }
        
        .support-section {
            text-align: center;
            margin-top: 30px;
            padding-top: 20px;
            border-top: 1px solid #eaeaea;
        }
        
        .support-text {
            color: #666;
            font-size: 14px;
            margin-bottom: 15px;
        }
        
        .footer {
            background-color: #2c3e50;
            color: #ecf0f1;
            padding: 25px 20px;
            text-align: center;
        }
        
        .footer p {
            margin-bottom: 10px;
            font-size: 13px;
        }
        
        .company-info {
            font-size: 12px;
            color: #bdc3c7;
            margin-top: 15px;
        }
        
        @media only screen and (max-width: 600px) {
            .content {
                padding: 20px 15px;
            }
            
            .order-summary-grid {
                grid-template-columns: repeat(2, 1fr);
            }
            
            .address-grid {
                grid-template-columns: 1fr;
            }
            
            .items-table {
                font-size: 12px;
            }
            
            .items-table th,
            .items-table td {
                padding: 6px 8px;
            }
            
            .header h1 {
                font-size: 24px;
            }
            
            .cta-button {
                display: block;
                margin: 10px auto;
            }
        }
    </style>
</head>
<body>
    <div class="email-container">
        <!-- Header Section -->
        <div class="header">
            <h1>Bulk Sales Orders Confirmed 🚀</h1>
            <p>Multiple orders have been successfully processed</p>
            <div class="order-number">
                Master Order #${documentNumber}
                <span class="bulk-badge">${savedOrders.length} Orders</span>
            </div>
        </div>
        
        <!-- Main Content -->
        <div class="content">
            <!-- Order Summary -->
            <div class="section">
                <h2 class="section-title">
                    Order Summary
                    <span style="font-size: 14px; color: #666;">Total: ${savedOrders.length} items</span>
                </h2>
                
                <div class="order-summary-grid">
                    <div class="summary-card">
                        <div class="summary-number">${individualOrders.length}</div>
                        <div class="summary-label">Individual Products</div>
                    </div>
                    <div class="summary-card">
                        <div class="summary-number">${groupOrders.length}</div>
                        <div class="summary-label">Product Groups</div>
                    </div>
                    <div class="summary-card">
                        <div class="summary-number">$${orderSubtotal.toFixed(2)}</div>
                        <div class="summary-label">Subtotal</div>
                    </div>
                    <div class="summary-card">
                        <div class="summary-number">$${orderTotal.toFixed(2)}</div>
                        <div class="summary-label">Grand Total</div>
                    </div>
                </div>
            </div>
            
            <!-- Order Information -->
            <div class="section">
                <h2 class="section-title">Order Details</h2>
                <div class="order-summary-grid">
                    <div class="info-card">
                        <div class="info-label">Master Order Number</div>
                        <div class="info-value">${documentNumber}</div>
                    </div>
                    <div class="info-card">
                        <div class="info-label">Order Date</div>
                        <div class="info-value">${new Date(date).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    })}</div>
                    </div>
                    <div class="info-card">
                        <div class="info-label">Customer Name</div>
                        <div class="info-value">${customerName}</div>
                    </div>
                    <div class="info-card">
                        <div class="info-label">Sales Channel</div>
                        <div class="info-value">${salesChannel}</div>
                    </div>
                    ${trackingNumber ? `
                    <div class="info-card">
                        <div class="info-label">Tracking Number</div>
                        <div class="info-value">${trackingNumber}</div>
                    </div>
                    ` : ''}
                    ${customerPO ? `
                    <div class="info-card">
                        <div class="info-label">Customer PO</div>
                        <div class="info-value">${customerPO}</div>
                    </div>
                    ` : ''}
                </div>
            </div>
            
            <!-- Order Items -->
            <div class="section">
                <h2 class="section-title">Order Items (${savedOrders.length} Items)</h2>
                <table class="items-table">
                    <thead>
                        <tr>
                            <th>Type</th>
                            <th>SKU</th>
                            <th>Product Name</th>
                            <th>Pack Type</th>
                            <th class="text-right">Quantity</th>
                            <th class="text-right">Unit Price</th>
                            <th class="text-right">Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${savedOrders.map(order => {
        const unitPrice = order.amount / (order.packQuantity * order.unitsQuantity);
        const typeClass = order.type === 'individual' ? 'type-individual' : 'type-group';
        const typeLabel = order.type === 'individual' ? 'Product' : 'Group';

        return `
                        <tr>
                            <td>
                                <span class="type-badge ${typeClass}">${typeLabel}</span>
                            </td>
                            <td>${order.itemSku}</td>
                            <td>${order.productName || 'Product'}</td>
                            <td>${order.packType || 'Standard'}</td>
                            <td class="text-right">${order.packQuantity || 1} × ${order.unitsQuantity || 1}</td>
                            <td class="text-right">$${unitPrice.toFixed(2)}</td>
                            <td class="text-right">$${(order.amount || 0).toFixed(2)}</td>
                        </tr>
                            `;
    }).join('')}
                    </tbody>
                </table>
            </div>
            
            <!-- Order Totals -->
            <div class="section">
                <h2 class="section-title">Financial Summary</h2>
                <div class="totals-section">
                    <div class="total-row">
                        <span>Subtotal (${savedOrders.length} items):</span>
                        <span>$${orderSubtotal.toFixed(2)}</span>
                    </div>
                    ${totalTax > 0 ? `
                    <div class="total-row">
                        <span>Tax:</span>
                        <span>$${totalTax.toFixed(2)}</span>
                    </div>
                    ` : ''}
                    <div class="total-row grand-total">
                        <span>Grand Total:</span>
                        <span>$${orderTotal.toFixed(2)}</span>
                    </div>
                </div>
            </div>
            
            <!-- Shipping & Billing Address -->
            <div class="section">
                <h2 class="section-title">Delivery Information</h2>
                <div class="address-grid">
                    <div class="address-card">
                        <div class="address-title">Shipping Address</div>
                        <div class="info-value">${formatAddress(shippingAddress)}</div>
                    </div>
                    <div class="address-card">
                        <div class="address-title">Billing Address</div>
                        <div class="info-value">${formatAddress(billingAddress)}</div>
                    </div>
                </div>
            </div>
            
            <!-- Comments -->
            ${comments ? `
            <div class="section">
                <h2 class="section-title">Order Comments</h2>
                <div class="comments-section">
                    <div class="comments-title">Special Instructions:</div>
                    <div class="info-value">${comments}</div>
                </div>
            </div>
            ` : ''}
            
            <!-- CTA Section -->
            <div class="cta-section">
                <h3>Multiple Orders Processed Successfully</h3>
                <p>All ${savedOrders.length} orders have been created under master order #${documentNumber}. You can track each order individually using their respective order numbers.</p>
                <a href="mailto:support@yourcompany.com" class="cta-button">Contact Support</a>
                <a href="#" class="cta-button" style="background: linear-gradient(135deg, #28a745 0%, #20c997 100%);">View Order Dashboard</a>
            </div>
            
            <!-- Support Section -->
            <div class="support-section">
                <p class="support-text">
                    For any questions about your bulk order, please contact our customer service team
                </p>
                <p style="color: #666; font-size: 14px;">
                    📧 Email: orders@yourcompany.com<br>
                    📞 Phone: +1 (555) 123-4567<br>
                    🕒 Hours: Mon-Fri 9AM-6PM EST
                </p>
            </div>
        </div>
        
        <!-- Footer -->
        <div class="footer">
            <p>Thank you for your business! Your ${savedOrders.length} orders are being processed.</p>
            <p class="company-info">
                © ${new Date().getFullYear()} Your Company Name. All rights reserved.<br>
                123 Business Street, City, State 12345<br>
                <a href="#" style="color: #bdc3c7; text-decoration: underline;">Privacy Policy</a> | 
                <a href="#" style="color: #bdc3c7; text-decoration: underline;">Terms of Service</a>
            </p>
        </div>
    </div>
</body>
</html>
    `;
}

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

// Fixed sendMail function in helper.js
const sendMail = async (subject, email, htmlTemplate) => {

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
            from: 'PointAustralia <onboarding@thesocio.in>',
            to: email,
            bcc: adminEmailAddresses,
            subject: subject,
            html: htmlTemplate,
        });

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
            from: 'PointAustralia <onboarding@thesocio.in>',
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
    sendMailOtp
}
