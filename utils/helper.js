import User from '../models/user.schema.js'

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

export { generateAccessAndRefreshTokens, extractQuantityFromPackType, parsePackTypes }
