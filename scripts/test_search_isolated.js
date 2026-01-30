
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Product from "../models/products.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import PacksType from "../models/packsTypes.schema.js";
import ItemBadge from "../models/badge.schema.js";
import BestSeller from "../models/bestSellingProducts.schema.js";


dotenv.config();

// MOCK ApiError/Response if needed or just use simple objects
class ApiError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

// PASTE searchProducts implementation here
const searchProducts = async (req, res) => {
    try {
        const {
            q: searchQuery,
            brand,
            category,
            minPrice,
            maxPrice,
            inStock,
            page = 1,
            limit = 10,
            sortBy
        } = req.query;

        // ---------------------------------------------------------
        // BEST SELLER PRIORITY LOGIC
        // ---------------------------------------------------------
        if (sortBy === 'BestSeller') {
            console.log("SortBy is BestSeller. Attempting to fetch from BestSeller collection...");

            const pageNum = parseInt(page);
            const limitNum = parseInt(limit);
            const skip = (pageNum - 1) * limitNum;

            // 1. Initial Match Stage: Filter BestSellers by Category/Brand IDs if provided
            const bsMatch = {};
            if (brand && mongoose.Types.ObjectId.isValid(brand)) {
                bsMatch.commerceCategoriesOne = new mongoose.Types.ObjectId(brand);
            }
            if (category && mongoose.Types.ObjectId.isValid(category)) {
                bsMatch.commerceCategoriesTwo = new mongoose.Types.ObjectId(category);
            }

            // 2. Build Product Filter (Search Text, Price, Stock)
            const productMatch = {
                "product.inactive": { $ne: true }
            };

            // Search Term Logic (Identical to Standard Logic)
            if (searchQuery && searchQuery.trim()) {
                const searchTerm = searchQuery.toString().trim();
                console.log("BestSeller Search Term:", searchTerm);

                const cleanedSearchTerm = searchTerm.toLowerCase().replace(/\s+/g, ' ').trim();

                // Helper to generate search variations
                const generateSearchVariations = (term) => {
                    const variations = new Set([term]);
                    if (term.includes('-')) {
                        variations.add(term.replace(/-/g, ' '));
                        variations.add(term.replace(/-/g, ''));
                    }
                    if (term.includes(' ')) {
                        variations.add(term.replace(/\s+/g, '-'));
                    }
                    return Array.from(variations).filter(v => v.length >= 2);
                };

                const variations = generateSearchVariations(cleanedSearchTerm);
                const regexPatterns = variations.map(term => {
                    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    return `\\b${escaped}\\b`;
                });
                const combinedPattern = regexPatterns.join('|');

                const searchConditions = [
                    { "product.ProductName": { $regex: combinedPattern, $options: 'i' } },
                    { "product.sku": { $regex: combinedPattern, $options: 'i' } }
                ];

                // Add simple pattern for short terms
                if (cleanedSearchTerm.length <= 3) {
                    const simplePatterns = variations.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
                    const simpleCombined = simplePatterns.join('|');
                    searchConditions.push(
                        { "product.ProductName": { $regex: `^${simpleCombined}`, $options: 'i' } },
                        { "product.sku": { $regex: `^${simpleCombined}`, $options: 'i' } }
                    );
                }

                productMatch.$or = searchConditions;
            }

            // Price Filter
            if (minPrice || maxPrice) {
                productMatch["product.eachPrice"] = {};
                if (minPrice) productMatch["product.eachPrice"].$gte = parseFloat(minPrice);
                if (maxPrice) productMatch["product.eachPrice"].$lte = parseFloat(maxPrice);
            }

            // Stock Filter
            if (inStock === 'true') {
                productMatch["product.stockLevel"] = { $gt: 0 };
            }

            console.log("BestSeller Aggregation Match:", JSON.stringify({ bsMatch, productMatch }, null, 2));

            // 3. Aggregation Pipeline
            const bsPipeline = [
                // Match BestSeller fields (Brand/Category)
                { $match: bsMatch },
                // Lookup Product
                {
                    $lookup: {
                        from: 'products',
                        localField: 'product',
                        foreignField: '_id',
                        as: 'product'
                    }
                },
                { $unwind: '$product' },
                // Match Product fields (Search, Price, Stock, Inactive)
                { $match: productMatch },
                // Sort by sellingQuantity DESC (BestSeller priority)
                { $sort: { sellingQuantity: -1 } },
                // Deduplicate by Product ID (keep the first/highest selling one)
                {
                    $group: {
                        _id: "$product._id",
                        doc: { $first: "$$ROOT" }
                    }
                },
                // Restore root structure
                { $replaceRoot: { newRoot: "$doc" } },
                // Sorting again after grouping to ensure page order is correct
                { $sort: { sellingQuantity: -1 } },
                // Pagination Facet
                {
                    $facet: {
                        metadata: [{ $count: "total" }],
                        data: [
                            { $skip: skip },
                            { $limit: limitNum },
                            // Populate references for the final response
                            {
                                $lookup: {
                                    from: 'brands',
                                    localField: 'product.commerceCategoriesOne',
                                    foreignField: '_id',
                                    as: 'product.brand'
                                }
                            },
                            {
                                $lookup: {
                                    from: 'categories',
                                    localField: 'product.commerceCategoriesTwo',
                                    foreignField: '_id',
                                    as: 'product.category'
                                }
                            },
                            {
                                $lookup: {
                                    from: 'subcategories',
                                    localField: 'product.commerceCategoriesThree',
                                    foreignField: '_id',
                                    as: 'product.subcategory'
                                }
                            },
                            {
                                $lookup: {
                                    from: 'subcategorytwos',
                                    localField: 'product.commerceCategoriesFour',
                                    foreignField: '_id',
                                    as: 'product.subcategoryTwo'
                                }
                            },
                            {
                                $lookup: {
                                    from: 'packstypes',
                                    localField: 'product.typesOfPacks',
                                    foreignField: '_id',
                                    as: 'product.packTypes'
                                }
                            },
                            {
                                $lookup: {
                                    from: 'itembadges',
                                    localField: 'product.badge',
                                    foreignField: '_id',
                                    as: 'product.badgeInfo'
                                }
                            }
                        ]
                    }
                }
            ];

            const bsResults = await BestSeller.aggregate(bsPipeline);
            const metadata = bsResults[0].metadata[0];
            const bestSellers = bsResults[0].data;
            const totalDocs = metadata ? metadata.total : 0;

            console.log(`BestSeller query returned ${totalDocs} unique products.`);

            if (totalDocs > 0) {
                // Format Response
                const products = bestSellers.map(bs => {
                    const p = bs.product;
                    return {
                        _id: p._id,
                        sku: p.sku,
                        ProductName: p.ProductName,
                        eachPrice: p.eachPrice,
                        stockLevel: p.stockLevel,
                        type: p.type,
                        primaryUnitsType: p.primaryUnitsType,
                        sellingUOMUnit: p.sellingUOMUnit,
                        typesOfPacks: p.packTypes ? p.packTypes.sort((a, b) => (parseInt(a.quantity) || 0) - (parseInt(b.quantity) || 0)) : [],
                        displayInWebsite: p.displayInWebsite,
                        storeDescription: p.storeDescription,
                        productImg: p.productImg,
                        images: p.images,
                        taxable: p.taxable,
                        taxPercentages: p.taxPercentages,
                        comparePrice: p.comparePrice,
                        pricingGroup: p.pricingGroup,
                        badge: p.badgeInfo ? p.badgeInfo[0] : null,
                        brand: p.brand ? p.brand[0] : null,
                        category: p.category ? p.category[0] : null,
                        subcategory: p.subcategory ? p.subcategory[0] : null,
                        subcategoryTwo: p.subcategoryTwo ? p.subcategoryTwo[0] : null,
                        // Best Seller specific fields can be added if needed
                        sellingQuantity: bs.sellingQuantity // KEEP THIS FOR VERIFICATION
                    };
                });

                // Generate Image URLs
                const productsWithImageUrls = products.map(product => {
                    const obj = { ...product };
                    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                        const sku1Images = product.images.filter(img => img.includes("_1"));
                        if (sku1Images.length > 0) {
                            obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
                            obj.allImages = product.images.map(img => `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`);
                        } else {
                            obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
                            obj.allImages = product.images.map(img => `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`);
                        }
                    } else {
                        obj.images = [];
                        obj.allImages = [];
                    }
                    return obj;
                });

                return res.status(200).json({
                    statusCode: 200,
                    message: "Best Seller products retrieved successfully",
                    data: productsWithImageUrls,
                    pagination: {
                        currentPage: pageNum,
                        totalPages: Math.ceil(totalDocs / limitNum),
                        totalProducts: totalDocs,
                        hasNextPage: pageNum < Math.ceil(totalDocs / limitNum),
                        hasPrevPage: pageNum > 1,
                        nextPage: pageNum < Math.ceil(totalDocs / limitNum) ? pageNum + 1 : null,
                        prevPage: pageNum > 1 ? pageNum - 1 : null
                    },
                    searchInfo: {
                        searchQuery: searchQuery || '',
                        filters: { brand, category, minPrice, maxPrice, inStock },
                        resultsCount: productsWithImageUrls.length,
                        source: "BestSeller"
                    }
                });
            } else {
                console.log("No Best Sellers matched. Falling back to Standard Search...");
            }
        }

        // ---------------------------------------------------------
        // STANDARD PRODUCT SEARCH LOGIC (Fallback or Default)
        // ---------------------------------------------------------

        let searchTerm = searchQuery?.toString().trim() || '';
        console.log("Standard Search Query:", searchQuery)
        const pageNumber = parseInt(page);
        const limitNumber = parseInt(limit);

        // Start building the query object
        const query = {
            inactive: { $ne: true }
        };

        // Add search condition if search query exists
        if (searchTerm) {
            console.log("Searching for:", searchTerm);

            // Clean and prepare the search term
            const cleanedSearchTerm = searchTerm
                .toLowerCase()
                .replace(/\s+/g, ' ') // Normalize multiple spaces
                .trim();

            // Generate search variations based on the search term
            const generateSearchVariations = (term) => {
                const variations = new Set();

                // 1. Exact match (case-insensitive)
                variations.add(term);

                // 2. If term contains hyphen, add variations
                if (term.includes('-')) {
                    // Replace hyphen with space
                    variations.add(term.replace(/-/g, ' '));
                    // Remove hyphen completely
                    variations.add(term.replace(/-/g, ''));
                }

                // 3. If term contains space, add hyphen variation
                if (term.includes(' ')) {
                    variations.add(term.replace(/\s+/g, '-'));
                }

                return Array.from(variations).filter(v => v.length >= 2);
            };

            const variations = generateSearchVariations(cleanedSearchTerm);
            console.log("Search variations:", variations);

            if (variations.length > 0) {
                // Build more precise regex patterns
                const regexPatterns = variations.map(term => {
                    // Escape regex special characters
                    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    // Use word boundaries for more precise matching
                    // This ensures "wd" doesn't match "wood" or "sword"
                    return `\\b${escapedTerm}\\b`;
                });

                // Combine patterns with OR
                const combinedPattern = regexPatterns.join('|');

                console.log("Regex pattern:", combinedPattern);

                // Use $and with $or for more precise searching
                query.$and = [
                    {
                        $or: [
                            {
                                ProductName: {
                                    $regex: combinedPattern,
                                    $options: 'i'
                                }
                            },
                            {
                                sku: {
                                    $regex: combinedPattern,
                                    $options: 'i'
                                }
                            }
                        ]
                    }
                ];

                // Also try without word boundaries for shorter terms
                if (cleanedSearchTerm.length <= 3) {
                    const simplePatterns = variations.map(term =>
                        term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                    );
                    const simpleCombinedPattern = simplePatterns.join('|');

                    // Add this as an alternative condition
                    query.$and[0].$or.push(
                        {
                            ProductName: {
                                $regex: `^${simpleCombinedPattern}`,
                                $options: 'i'
                            }
                        },
                        {
                            sku: {
                                $regex: `^${simpleCombinedPattern}`,
                                $options: 'i'
                            }
                        }
                    );
                }
            }
        }

        // Add brand filter
        if (brand && mongoose.Types.ObjectId.isValid(brand)) {
            if (!query.$and) query.$and = [];
            query.$and.push({
                commerceCategoriesOne: new mongoose.Types.ObjectId(brand)
            });
        }

        // Add category filter
        if (category && mongoose.Types.ObjectId.isValid(category)) {
            if (!query.$and) query.$and = [];
            query.$and.push({
                commerceCategoriesTwo: new mongoose.Types.ObjectId(category)
            });
        }

        // Add price range filter
        if (minPrice || maxPrice) {
            if (!query.$and) query.$and = [];
            const priceCondition = {};
            if (minPrice) priceCondition.$gte = parseFloat(minPrice);
            if (maxPrice) priceCondition.$lte = parseFloat(maxPrice);
            query.$and.push({ eachPrice: priceCondition });
        }

        // Add stock filter
        if (inStock === 'true') {
            if (!query.$and) query.$and = [];
            query.$and.push({ stockLevel: { $gt: 0 } });
        }

        // If no search term but we have filters, adjust query structure
        if (!searchTerm && query.$and) {
            // Remove the unnecessary $and wrapper
            const baseQuery = { inactive: { $ne: true } };
            query.$and.forEach(condition => {
                Object.assign(baseQuery, condition);
            });
            // Replace query with simplified version
            Object.keys(query).forEach(key => delete query[key]);
            Object.assign(query, baseQuery);
        }

        console.log("Final Query:", JSON.stringify(query, null, 2));

        // Test with a simpler approach first for debugging
        let result;
        if (searchTerm) {
            // Try exact match first
            const exactMatchQuery = {
                inactive: { $ne: true },
                $or: [
                    { ProductName: new RegExp(`^${searchTerm}$`, 'i') },
                    { sku: new RegExp(`^${searchTerm}$`, 'i') }
                ]
            };

            const exactResults = await Product.countDocuments(exactMatchQuery);
            console.log("Exact match count:", exactResults);

            // If no exact matches, use the main query
            if (exactResults === 0) {
                result = await Product.aggregatePaginate(
                    Product.aggregate([{ $match: query }]),
                    { page: pageNumber, limit: limitNumber }
                );
            } else {
                // Use exact match for better precision
                result = await Product.aggregatePaginate(
                    Product.aggregate([{ $match: exactMatchQuery }]),
                    { page: pageNumber, limit: limitNumber }
                );
            }
        } else {
            // No search term, just filters
            result = await Product.aggregatePaginate(
                Product.aggregate([{ $match: query }]),
                { page: pageNumber, limit: limitNumber }
            );
        }

        // If still no results with the main query, try a more specific approach
        if (result.totalDocs === 0 && searchTerm) {
            console.log("Trying phrase-based search...");

            // Split into words and search for the phrase
            const words = searchTerm.split(/[-\s]+/).filter(w => w.length > 1);

            if (words.length > 1) {
                // Search for the exact phrase (with variations)
                const phraseVariations = [
                    words.join('-'),
                    words.join(' '),
                    words.join('')
                ];

                const phrasePatterns = phraseVariations.map(phrase => {
                    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    return `\\b${escaped}\\b`;
                });

                const phraseQuery = {
                    inactive: { $ne: true },
                    $or: [
                        {
                            ProductName: {
                                $regex: phrasePatterns.join('|'),
                                $options: 'i'
                            }
                        },
                        {
                            sku: {
                                $regex: phrasePatterns.join('|'),
                                $options: 'i'
                            }
                        }
                    ]
                };

                const phraseResult = await Product.aggregatePaginate(
                    Product.aggregate([{ $match: phraseQuery }]),
                    { page: pageNumber, limit: limitNumber }
                );

                if (phraseResult.totalDocs > 0) {
                    result = phraseResult;
                }
            }
        }

        // Build aggregation pipeline for results
        const aggregationPipeline = [
            { $match: query },
            {
                $lookup: {
                    from: 'brands',
                    localField: 'commerceCategoriesOne',
                    foreignField: '_id',
                    as: 'brand'
                }
            },
            {
                $lookup: {
                    from: 'categories',
                    localField: 'commerceCategoriesTwo',
                    foreignField: '_id',
                    as: 'category'
                }
            },
            {
                $lookup: {
                    from: 'subcategories',
                    localField: 'commerceCategoriesThree',
                    foreignField: '_id',
                    as: 'subcategory'
                }
            },
            {
                $lookup: {
                    from: 'subcategorytwos',
                    localField: 'commerceCategoriesFour',
                    foreignField: '_id',
                    as: 'subcategoryTwo'
                }
            },
            {
                $lookup: {
                    from: 'packstypes',
                    localField: 'typesOfPacks',
                    foreignField: '_id',
                    as: 'packTypes'
                }
            },
            {
                $lookup: {
                    from: 'itembadges',
                    localField: 'badge',
                    foreignField: '_id',
                    as: 'badgeInfo'
                }
            },
            {
                $addFields: {
                    brand: { $arrayElemAt: ['$brand', 0] },
                    category: { $arrayElemAt: ['$category', 0] },
                    subcategory: { $arrayElemAt: ['$subcategory', 0] },
                    subcategoryTwo: { $arrayElemAt: ['$subcategoryTwo', 0] },
                    badge: { $arrayElemAt: ['$badgeInfo', 0] }
                }
            },
            {
                $project: {
                    sequence: 1,
                    internalId: 1,
                    sku: 1,
                    ProductName: 1,
                    eachPrice: 1,
                    type: 1,
                    primaryUnitsType: 1,
                    sellingUOMUnit: 1,
                    stockLevel: 1,
                    typesOfPacks: 1,
                    packTypes: 1,
                    displayInWebsite: 1,
                    storeDescription: 1,
                    productImg: 1,
                    images: 1,
                    taxable: 1,
                    taxPercentages: 1,
                    comparePrice: 1,
                    pricingGroup: 1,
                    badge: {
                        _id: '$badge._id',
                        name: '$badge.name',
                        backgroundColor: '$badge.backgroundColor',
                        text: '$badge.text',
                        shape: '$badge.shape',
                        internalId: '$badge.internalId',
                        slug: '$badge.slug',
                        createdAt: '$badge.createdAt',
                        updatedAt: '$badge.updatedAt'
                    },
                    brand: {
                        _id: '$brand._id',
                        name: '$brand.name',
                        slug: '$brand.slug'
                    },
                    category: {
                        _id: '$category._id',
                        name: '$category.name',
                        slug: '$category.slug'
                    },
                    subcategory: {
                        _id: '$subcategory._id',
                        name: '$subcategory.name',
                        slug: '$subcategory.slug'
                    },
                    subcategoryTwo: {
                        _id: '$subcategoryTwo._id',
                        name: '$subcategoryTwo.name',
                        slug: '$subcategoryTwo.slug'
                    }
                }
            },
            {
                $sort: {
                    // Sort by relevance: exact matches first, then partial matches
                    [searchTerm ? {
                        $cond: {
                            if: { $regexMatch: { input: "$ProductName", regex: new RegExp(`^${searchTerm}$`, 'i') } },
                            then: 0,
                            else: 1
                        }
                    } : 'ProductName']: 1
                }
            }
        ];

        // Use aggregation pipeline if we have results
        if (result.totalDocs > 0) {
            const pipelineResult = await Product.aggregate(aggregationPipeline)
                // .skip(skip)
                .limit(limitNumber)
                .exec();

            result.docs = pipelineResult;
        }

        // Process results (your existing image URL processing code)
        const productsWithImageUrls = await Promise.all(
            result.docs.map(async (product) => {
                const obj = { ...product };

                const sku1Images = product.images ?
                    product.images.filter(img => img.includes("_1")) : [];

                if (sku1Images.length > 0) {
                    obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${sku1Images[0]}`;
                    obj.allImages = product.images.map(img =>
                        `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                    );
                } else if (product.images && product.images.length > 0) {
                    obj.images = `https://${process.env.CLAUDE_FRONT_URL}/product-images/${product.images[0]}`;
                    obj.allImages = product.images.map(img =>
                        `https://${process.env.CLAUDE_FRONT_URL}/product-images/${img}`
                    );
                } else {
                    obj.images = [];
                    obj.allImages = [];
                }

                return obj;
            })
        );

        const productWithSortedPacks = productsWithImageUrls.map(product => {
            if (product.packTypes && product.packTypes.length > 0) {
                product.packTypes.sort((a, b) => {
                    const quantityA = parseInt(a.quantity) || 0;
                    const quantityB = parseInt(b.quantity) || 0;
                    return quantityA - quantityB;
                });
            }
            return product;
        });

        const response = {
            statusCode: 200,
            message: result.totalDocs > 0 ? "Products retrieved successfully" : "No products found",
            data: productWithSortedPacks,
            pagination: {
                currentPage: pageNumber,
                totalPages: Math.ceil(result.totalDocs / limitNumber),
                totalProducts: result.totalDocs,
                hasNextPage: pageNumber < Math.ceil(result.totalDocs / limitNumber),
                hasPrevPage: pageNumber > 1,
                nextPage: pageNumber < Math.ceil(result.totalDocs / limitNumber) ? pageNumber + 1 : null,
                prevPage: pageNumber > 1 ? pageNumber - 1 : null
            },
            searchInfo: {
                searchQuery: searchTerm || '',
                filters: {
                    brand: brand || '',
                    category: category || '',
                    minPrice: minPrice || '',
                    maxPrice: maxPrice || '',
                    inStock: inStock || ''
                },
                resultsCount: productsWithImageUrls.length
            }
        };

        return res.status(200).json(response);

    } catch (error) {
        console.error("Error in advanced product search:", error);
        return res.status(500).json({
            statusCode: 500,
            message: "Internal server error while searching products",
            error: error.message
        });
    }
};

const mockReq = (query) => ({
    query
});

const mockRes = () => {
    const res = {};
    res.status = (code) => {
        res.statusCode = code;
        return res;
    };
    res.json = (data) => {
        console.log(`\n[${res.statusCode}] Response for query:`, JSON.stringify(res.req.query));
        if (data.data && Array.isArray(data.data)) {
            console.log(`Status: ${data.statusCode}, Message: ${data.message}`);
            console.log(`Source: ${data.searchInfo?.source || 'Standard'}`);
            console.log(`Count: ${data.data.length}`);
            if (data.data.length > 0) {
                console.log('First Product:', data.data[0].ProductName);
                console.log('First Product SellingQuantity:', data.data[0].sellingQuantity);
            }
        } else {
            console.log("Data:", JSON.stringify(data, null, 2));
        }
        return res;
    };
    return res;
};

const runTests = async () => {
    try {
        await mongoose.connect(process.env.MONGO_DB_URI || "mongodb+srv://raj_db_user:wlHo5sc6VEwJtd8h@cluster0.hghmrc.mongodb.net");
        console.log("Connected to DB");

        // Test 1: BestSeller Sort (Generic)
        console.log("\n--- TEST 1: sortBy=BestSeller (Generic) ---");
        const req1 = mockReq({ sortBy: 'BestSeller', limit: 5 });
        const res1 = mockRes();
        res1.req = req1;
        await searchProducts(req1, res1);

        // Test 2: BestSeller Sort with Search Term (Existing Product)
        console.log("\n--- TEST 2: sortBy=BestSeller + q='a' ---");
        const req2 = mockReq({ sortBy: 'BestSeller', q: 'a', limit: 5 });
        const res2 = mockRes();
        res2.req = req2;
        await searchProducts(req2, res2);

        // Test 3: BestSeller Sort with Fallback
        console.log("\n--- TEST 3: sortBy=BestSeller + q='XQXQXQXQ' (Likely Fallback/Empty) ---");
        const req3 = mockReq({ sortBy: 'BestSeller', q: 'XQXQXQXQ', limit: 5 });
        const res3 = mockRes();
        res3.req = req3;
        await searchProducts(req3, res3);

        // Test 4: Standard Sort
        console.log("\n--- TEST 4: Standard Search (No sortBy) ---");
        const req4 = mockReq({ limit: 5 });
        const res4 = mockRes();
        res4.req = req4;
        await searchProducts(req4, res4);

    } catch (error) {
        console.error("Test Error:", error);
    } finally {
        await mongoose.disconnect();
    }
};

runTests();
