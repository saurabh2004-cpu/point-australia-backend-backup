import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// Fix for __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load env vars
dotenv.config({ path: join(__dirname, '../.env') });

import Product from '../models/products.schema.js';
import BestSeller from '../models/bestSellingProducts.schema.js';

const connectDb = async () => {
    try {
        await mongoose.connect(process.env.MONGO_DB_URI);
        console.log("MongoDB connected");
    } catch (error) {
        console.error("DB Connection Error:", error);
        process.exit(1);
    }
};

const verifyBestSellerSort = async () => {
    try {
        console.log("Starting Verification...");

        // ---------------------------------------------------------
        // SIMULATED AGGREGATION PIPELINE (From searchProducts)
        // ---------------------------------------------------------

        const limitNum = 20;
        const pageNum = 1;
        const skip = 0;
        const searchTerm = ""; // Test without search first

        const matchStage = {
            inactive: { $ne: true }
        };

        const pipeline = [];

        // Match
        pipeline.push({ $match: matchStage });

        // Lookup BestSeller
        pipeline.push(
            {
                $lookup: {
                    from: 'bestsellers',
                    localField: '_id',
                    foreignField: 'product',
                    as: 'bestsellerInfo'
                }
            },
            {
                $addFields: {
                    isBestSeller: { $gt: [{ $size: "$bestsellerInfo" }, 0] },
                    sellingQuantity: {
                        $ifNull: [{ $arrayElemAt: ["$bestsellerInfo.sellingQuantity", 0] }, 0]
                    }
                }
            }
        );

        // Sort
        pipeline.push({
            $sort: {
                isBestSeller: -1,
                sellingQuantity: -1,
                createdAt: -1
            }
        });

        // Pagination Facet
        pipeline.push({
            $facet: {
                metadata: [{ $count: "total" }],
                data: [
                    { $skip: skip },
                    { $limit: limitNum },
                    {
                        $project: {
                            ProductName: 1,
                            sku: 1,
                            isBestSeller: 1,
                            sellingQuantity: 1
                        }
                    }
                ]
            }
        });

        console.log("Running Aggregation...");
        const results = await Product.aggregate(pipeline);

        const data = results[0].data;
        const metadata = results[0].metadata[0];

        console.log(`Total Docs: ${metadata ? metadata.total : 0}`);
        console.log(`Returned Docs: ${data.length}`);

        console.log("\n--- Top Results ---");
        data.forEach((p, i) => {
            console.log(`${i + 1}. [${p.isBestSeller ? 'BS' : 'Reg'}] Qty: ${p.sellingQuantity} - ${p.ProductName} (${p._id})`);
        });

        // ---------------------------------------------------------
        // VERIFICATION LOGIC
        // ---------------------------------------------------------

        console.log("\n--- Verification Checks ---");

        let passed = true;
        let previousIsBestSeller = true;
        let previousQty = Infinity;

        for (let i = 0; i < data.length; i++) {
            const p = data[i];

            // Check 1: BestSellers come before Regular
            if (!p.isBestSeller && previousIsBestSeller === false) {
                // All good
            } else if (p.isBestSeller && !previousIsBestSeller) {
                console.error(`FAIL: BestSeller found after Regular product at index ${i}`);
                passed = false;
            }

            // Check 2: Sort order within BestSellers
            if (p.isBestSeller) {
                if (p.sellingQuantity > previousQty) {
                    console.error(`FAIL: Quantity mismatch at index ${i}. Prev: ${previousQty}, Curr: ${p.sellingQuantity}`);
                    passed = false;
                }
                previousQty = p.sellingQuantity;
            }

            previousIsBestSeller = p.isBestSeller;
        }

        // Check 3: Duplicates
        const ids = data.map(p => p._id.toString());
        const uniqueIds = new Set(ids);
        if (uniqueIds.size !== ids.length) {
            console.error(`FAIL: Duplicate products found!`);
            passed = false;
        }

        if (passed) {
            console.log("SUCCESS: Verification Passed!");
        } else {
            console.log("FAILURE: Verification Failed.");
        }

    } catch (error) {
        console.error("Verification Error:", error);
    } finally {
        await mongoose.connection.close();
    }
};

await connectDb();
await verifyBestSellerSort();
