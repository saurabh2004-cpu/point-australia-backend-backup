
import mongoose from 'mongoose';
import { searchProducts } from '../controllers/product.controller.js';
import dotenv from 'dotenv';

dotenv.config();

const MONGO_URI = "mongodb+srv://raj_db_user:wlHo5sc6VEwJtd8h@cluster0.hghmrc.mongodb.net/test?retryWrites=true&w=majority";
// Note: The original URI didn't have a DB name, defaulting to 'test' or extracting from ENV if possible. 
// Actually I should probably use the exact string from .env but I'll hardcode it here for simplicity of the script 
// or use process.env.MONGO_DB_URI if I run it with dotenv.

// Mock Request and Response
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
                console.log('First Product SellingQuantity:', data.data[0].sellingQuantity); // This might not be in the final projection, but checking if sorting worked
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
        // I need to know a product name. I'll search for "a" to match many.
        console.log("\n--- TEST 2: sortBy=BestSeller + q='a' ---");
        const req2 = mockReq({ sortBy: 'BestSeller', q: 'a', limit: 5 });
        const res2 = mockRes();
        res2.req = req2;
        await searchProducts(req2, res2);

        // Test 3: BestSeller Sort with Fallback (Non-existent in BestSeller but maybe in Product?)
        // Or just a search that returns nothing in BestSeller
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
