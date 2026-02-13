// import { parentPort, workerData } from "worker_threads";
// import mongoose from "mongoose";
// import slugify from "slugify";
// import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";

// import Product from "../models/products.schema.js";
// import PricingGroups from "../models/pricingGroups.schema.js";
// import Brand from "../models/brand.schema.js";
// import Category from "../models/category.schema.js";
// import SubCategory from "../models/subCategory.schema.js";
// import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
// import PacksType from "../models/packsTypes.schema.js";

// // ✅ AWS S3 Configuration
// const s3 = new S3Client({
//   region: process.env.AWS_REGION,
//   credentials: {
//     accessKeyId: process.env.AWS_ACCESS_KEY_ID,
//     secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
//   },
// });

// // ✅ Connect to MongoDB (each worker runs in its own thread)
// if (!mongoose.connection.readyState) {
//   const MONGO_URI = process.env.MONGO_DB_URI;
//   mongoose.connect(MONGO_URI, {
//     useNewUrlParser: true,
//     useUnifiedTopology: true
//   }).then(() => {
//     console.log("Worker DB connected successfully");
//   }).catch(err => {
//     console.error("Worker DB connection error:", err);
//   });
// }

// // ✅ Get Product Images Paths from S3
// const getProductImagesPaths = async (sku) => {
//   try {
//     const prefix = `product-images/${sku}_`;

//     const command = new ListObjectsV2Command({
//       Bucket: process.env.S3_BUCKET_NAME,
//       Prefix: prefix,
//     });

//     const response = await s3.send(command);
//     const objects = response.Contents || [];

//     // Extract just the filenames (remove the folder prefix)
//     const imagePaths = objects.map(obj => obj.Key.replace("product-images/", ""));

//     console.log(`Found ${imagePaths.length} images for SKU: ${sku}`);
//     if (imagePaths.length > 0) {
//       console.log(`Images for ${sku}:`, imagePaths);
//     }

//     return imagePaths;
//   } catch (err) {
//     console.error(`Error listing images for SKU ${sku}:`, err);
//     // Return empty array instead of throwing to avoid stopping the import
//     return [];
//   }
// }

// // Helper function to handle comma-separated values
// function parseCommaSeparatedValues(value) {
//   if (!value || value.trim() === '') return [];

//   // Remove quotes and split by comma
//   const cleanValue = value.replace(/^"|"$/g, '').trim();
//   return cleanValue.split(',').map(item => item.trim()).filter(item => item);
// }

// async function parsePackTypes(typesOfPacks) {
//   const packsTypeDocs = [];
//   if (!typesOfPacks || typesOfPacks.trim() === '') return packsTypeDocs;

//   try {
//     const packTypes = parseCommaSeparatedValues(typesOfPacks);

//     console.log(`Processing pack types: ${packTypes.join(', ')}`);

//     for (const packName of packTypes) {
//       // Skip if packName contains HTML or looks like description
//       if (packName.includes('<') || packName.includes('>') || packName.length > 100) {
//         console.log(`Skipping invalid pack type: ${packName.substring(0, 50)}...`);
//         continue;
//       }

//       let packDoc = await PacksType.findOne({
//         name: { $regex: new RegExp(`^${packName}$`, "i") }
//       });

//       if (!packDoc) {
//         // Extract quantity from pack name (e.g., "Carton of 12" -> 12)
//         const quantityMatch = packName.match(/\d+/);
//         const quantity = quantityMatch ? parseInt(quantityMatch[0]) : 1;

//         // Clean pack name
//         const cleanPackName = packName.replace(/\s+/g, ' ').trim();

//         packDoc = await PacksType.create({
//           name: cleanPackName,
//           quantity: quantity
//         });
//         console.log(`✓ Created new pack type: ${cleanPackName} (quantity: ${quantity})`);
//       }
//       packsTypeDocs.push(packDoc._id);
//     }
//   } catch (error) {
//     console.error("Error parsing pack types:", error);
//   }

//   return packsTypeDocs;
// }

// function parseCSVRow(row) {
//   const columns = [];
//   let currentColumn = "";
//   let inQuotes = false;

//   for (let i = 0; i < row.length; i++) {
//     const char = row[i];

//     if (char === '"') {
//       inQuotes = !inQuotes;
//     } else if (char === ',' && !inQuotes) {
//       columns.push(currentColumn.trim());
//       currentColumn = "";
//     } else {
//       currentColumn += char;
//     }
//   }
//   columns.push(currentColumn.trim());
//   return columns;
// }

// // Helper function to create proper slugs
// function createSlug(name) {
//   return slugify(name, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g });
// }

// // Function to clean text fields from HTML and extra spaces
// function cleanTextField(text) {
//   if (!text) return '';

//   // Remove HTML tags
//   let cleanText = text.replace(/<[^>]*>/g, '');
//   // Remove extra spaces
//   cleanText = cleanText.replace(/\s+/g, ' ').trim();
//   // Limit length to prevent database issues
//   if (cleanText.length > 1000) {
//     cleanText = cleanText.substring(0, 1000) + '...';
//   }

//   return cleanText;
// }

// function validateRowData(columns) {
//   if (columns.length < 5) {
//     return { valid: false, reason: 'Not enough columns' };
//   }

//   const sku = columns[1]?.trim();
//   const productName = columns[2]?.trim();

//   if (!sku || sku === '' || !productName || productName === '') {
//     return { valid: false, reason: 'Missing SKU or Product Name' };
//   }

//   if (sku === 'Name' || sku === 'Product Description' || productName === 'Name') {
//     return { valid: false, reason: 'Header row' };
//   }

//   return { valid: true };
// }

// async function processCategoryHierarchy(level1, level2, level3, level4) {
//   const results = {
//     brand: null,
//     category: null,
//     subCategory: null,
//     subCategoryTwo: null
//   };

//   try {
//     // Process Brands (Level 1)
//     const brandNames = parseCommaSeparatedValues(level1);
//     if (brandNames.length > 0) {
//       const brandName = brandNames[0];
//       results.brand = await Brand.findOne({
//         name: { $regex: new RegExp(`^${brandName}$`, "i") }
//       });

//       // If brand doesn't exist, create it
//       if (!results.brand) {
//         try {
//           results.brand = await Brand.create({
//             name: brandName,
//             slug: createSlug(brandName)
//           });
//           console.log(`✓ Created brand: ${brandName}`);
//         } catch (error) {
//           // If brand creation fails (duplicate), try to find it again
//           if (error.code === 11000) {
//             results.brand = await Brand.findOne({
//               name: { $regex: new RegExp(`^${brandName}$`, "i") }
//             });
//             console.log(`✓ Found existing brand after conflict: ${brandName}`);
//           } else {
//             console.log(`⚠️ Brand creation failed for "${brandName}", but continuing`);
//             // Don't throw - continue with null brand
//           }
//         }
//       }
//     }

//     // Process Categories (Level 2) - MUST have brand
//     const categoryNames = parseCommaSeparatedValues(level2);
//     if (categoryNames.length > 0 && results.brand) {
//       const categoryName = categoryNames[0];

//       // Try to find existing category first with proper brand reference
//       results.category = await Category.findOne({
//         name: { $regex: new RegExp(`^${categoryName}$`, "i") },
//         brand: results.brand._id
//       });

//       // If category doesn't exist, create it with proper brand reference
//       if (!results.category) {
//         try {
//           const categorySlug = `${results.brand.slug}/${createSlug(categoryName)}`;
//           results.category = await Category.create({
//             name: categoryName,
//             brand: results.brand._id,
//             slug: categorySlug
//           });
//           console.log(`✓ Created category: ${categoryName} for brand: ${results.brand.name}`);
//         } catch (error) {
//           console.log(`⚠️ Category creation failed for "${categoryName}": ${error.message}`);
//           // Try to find existing category again
//           results.category = await Category.findOne({
//             name: { $regex: new RegExp(`^${categoryName}$`, "i") },
//             brand: results.brand._id
//           });
//         }
//       }
//     }

//     // Process SubCategories (Level 3) - MUST have category
//     const subCategoryNames = parseCommaSeparatedValues(level3);
//     if (subCategoryNames.length > 0 && results.category) {
//       const subCategoryName = subCategoryNames[0];

//       // Try to find existing subcategory first with proper category reference
//       results.subCategory = await SubCategory.findOne({
//         name: { $regex: new RegExp(`^${subCategoryName}$`, "i") },
//         category: results.category._id
//       });

//       // If subcategory doesn't exist, create it with proper category reference
//       if (!results.subCategory) {
//         try {
//           const subCategorySlug = `${results.category.slug}/${createSlug(subCategoryName)}`;
//           results.subCategory = await SubCategory.create({
//             name: subCategoryName,
//             category: results.category._id,
//             slug: subCategorySlug
//           });
//           console.log(`✓ Created subcategory: ${subCategoryName} for category: ${results.category.name}`);
//         } catch (error) {
//           console.log(`⚠️ Subcategory creation failed for "${subCategoryName}": ${error.message}`);
//           // Try to find existing subcategory again
//           results.subCategory = await SubCategory.findOne({
//             name: { $regex: new RegExp(`^${subCategoryName}$`, "i") },
//             category: results.category._id
//           });
//         }
//       }
//     }

//     // Process SubCategoryTwo (Level 4) - MUST have subCategory
//     const subCategoryTwoNames = parseCommaSeparatedValues(level4);
//     if (subCategoryTwoNames.length > 0 && results.subCategory) {
//       const subCategoryTwoName = subCategoryTwoNames[0];

//       // DEBUG: Check what field name SubCategoryTwo schema uses for parent reference
//       console.log(`DEBUG: Creating SubCategoryTwo "${subCategoryTwoName}" with parent subCategory:`, results.subCategory._id);

//       // Try to find existing subcategory two first
//       results.subCategoryTwo = await SubCategoryTwo.findOne({
//         name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") },
//         subCategory: results.subCategory._id  // Using 'subCategory' as field name
//       });

//       // If subcategory two doesn't exist, create it
//       if (!results.subCategoryTwo) {
//         try {
//           const subCategoryTwoSlug = `${results.subCategory.slug}/${createSlug(subCategoryTwoName)}`;

//           // Create with proper parent reference - try different field names
//           const subCategoryTwoData = {
//             name: subCategoryTwoName,
//             slug: subCategoryTwoSlug
//           };

//           // Try different possible field names for the parent reference
//           if (results.subCategory && results.subCategory._id) {
//             // Try the most common field names
//             subCategoryTwoData.subCategory = results.subCategory._id;
//             // Alternative field names that might be used:
//             // subCategoryTwoData.parentSubCategory = results.subCategory._id;
//             // subCategoryTwoData.subCategoryParent = results.subCategory._id;
//             // subCategoryTwoData.category = results.subCategory._id; // if it references category directly
//           }

//           results.subCategoryTwo = await SubCategoryTwo.create(subCategoryTwoData);
//           console.log(`✓ Created subcategory two: ${subCategoryTwoName} with parent: ${results.subCategory.name}`);

//         } catch (error) {
//           console.log(`⚠️ SubCategoryTwo creation failed for "${subCategoryTwoName}": ${error.message}`);
//           console.log(`DEBUG: Error details:`, error);

//           // Try alternative field names for finding existing
//           let existingSubCategoryTwo = await SubCategoryTwo.findOne({
//             name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") },
//             subCategory: results.subCategory._id
//           });

//           if (!existingSubCategoryTwo) {
//             // Try alternative field names
//             existingSubCategoryTwo = await SubCategoryTwo.findOne({
//               name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") },
//               parentSubCategory: results.subCategory._id
//             });
//           }

//           if (!existingSubCategoryTwo) {
//             existingSubCategoryTwo = await SubCategoryTwo.findOne({
//               name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") },
//               subCategoryParent: results.subCategory._id
//             });
//           }

//           if (!existingSubCategoryTwo) {
//             existingSubCategoryTwo = await SubCategoryTwo.findOne({
//               name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") },
//               category: results.subCategory._id
//             });
//           }

//           results.subCategoryTwo = existingSubCategoryTwo;
//         }
//       }
//     }

//   } catch (error) {
//     console.error("Unexpected error in processCategoryHierarchy:", error.message);
//   }

//   return results;
// }

// async function processChunk(chunkData) {
//   const { chunk, chunkIndex, totalChunks } = chunkData;

//   console.log(`Worker ${chunkIndex} starting with ${chunk.length} rows`);

//   const results = {
//     chunkIndex,
//     processed: 0,
//     created: 0,
//     updated: 0,
//     skipped: 0,
//     errors: 0,
//     errorDetails: []
//   };

//   for (const [rowIndex, row] of chunk.entries()) {
//     let columns = [];

//     try {
//       columns = parseCSVRow(row);

//       // Validate row before processing
//       const validation = validateRowData(columns);
//       if (!validation.valid) {
//         results.skipped++;
//         results.errorDetails.push({
//           row: rowIndex,
//           sku: columns[1] || 'UNKNOWN',
//           error: `Skipped: ${validation.reason}`
//         });
//         continue;
//       }

//       const internalId = columns[0];
//       const sku = columns[1];
//       const productName = columns[2];
//       const eachPrice = columns[3];
//       const type = columns[4];
//       const primaryUnitsType = columns[5];
//       const sellingUOMUnit = columns[6];
//       const stockLevel = columns[7];
//       const typesOfPacks = columns[8];
//       const excludedUnitsOnStore = columns[9];
//       const pricingGroupName = columns[10];
//       const displayInWebsite = columns[11];
//       const inactive = columns[12];
//       const commerceLevel1 = columns[13];
//       const commerceLevel2 = columns[14];
//       const commerceLevel3 = columns[15];
//       const commerceLevel4 = columns[16];
//       const storeDescription = columns[17];
//       const pageTitle = columns[18];
//       const eachBarcodes = columns[19];
//       const packBarcodes = columns[20];
//       const taxable = columns[21];
//       const comparePrice = columns[22];

//       // Validate required fields
//       if (!sku || !productName || sku.trim() === '' || productName.trim() === '') {
//         results.skipped++;
//         results.errorDetails.push({
//           row: rowIndex,
//           sku: sku || 'MISSING',
//           error: 'Missing SKU or Product Name'
//         });
//         continue;
//       }

//       const cleanSku = sku.trim().toUpperCase();
//       const cleanProductName = cleanTextField(productName);

//       // Parse numeric values safely
//       const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
//       const cleanStockLevel = parseInt(stockLevel) || 0;
//       const cleanInactive = inactive?.toLowerCase() === "yes";
//       const cleanDisplayInWebsite = displayInWebsite?.toLowerCase() === "yes";
//       const cleanTaxable = taxable?.toLowerCase() === "taxable";

//       const cleanPath = createSlug(cleanProductName);

//       // Clean text fields
//       const cleanStoreDescription = cleanTextField(storeDescription);
//       const cleanPageTitle = cleanTextField(pageTitle);

//       // Process Category Hierarchy
//       let categoryHierarchy;
//       try {
//         console.log(`\n=== Processing categories for SKU: ${cleanSku} ===`);
//         console.log(`Brand: ${commerceLevel1}, Category: ${commerceLevel2}, SubCategory: ${commerceLevel3}, SubCategoryTwo: ${commerceLevel4}`);

//         categoryHierarchy = await processCategoryHierarchy(
//           commerceLevel1, 
//           commerceLevel2, 
//           commerceLevel3, 
//           commerceLevel4
//         );

//         // Log the hierarchy results
//         console.log(`✓ Category hierarchy for ${cleanSku}:`);
//         console.log(`  Brand: ${categoryHierarchy.brand?.name || 'None'}`);
//         console.log(`  Category: ${categoryHierarchy.category?.name || 'None'}`);
//         console.log(`  SubCategory: ${categoryHierarchy.subCategory?.name || 'None'}`);
//         console.log(`  SubCategoryTwo: ${categoryHierarchy.subCategoryTwo?.name || 'None'}`);

//       } catch (categoryError) {
//         console.log(`⚠️ Category processing had issues for SKU ${cleanSku}: ${categoryError.message}`);
//         categoryHierarchy = {
//           brand: null,
//           category: null, 
//           subCategory: null,
//           subCategoryTwo: null
//         };
//       }

//       // Process Pricing Group
//       let pricingGroupDoc = null;
//       if (pricingGroupName && pricingGroupName.trim() !== '') {
//         try {
//           pricingGroupDoc = await PricingGroups.findOne({
//             name: { $regex: new RegExp(pricingGroupName.trim(), "i") }
//           });
//           if (!pricingGroupDoc) {
//             pricingGroupDoc = await PricingGroups.create({
//               name: pricingGroupName.trim(),
//               slug: createSlug(pricingGroupName)
//             });
//           }
//         } catch (pricingError) {
//           console.log(`⚠️ Pricing group creation failed for SKU ${cleanSku}, but continuing`);
//         }
//       }

//       // Process Pack Types
//       const packsTypeDocs = await parsePackTypes(typesOfPacks);

//       // Process Excluded Units
//       const excludedUnitsDocs = [];
//       if (excludedUnitsOnStore && excludedUnitsOnStore.trim() !== '') {
//         const units = parseCommaSeparatedValues(excludedUnitsOnStore);
//         for (const unitName of units) {
//           const unitDoc = await PacksType.findOne({
//             name: { $regex: new RegExp(`^${unitName}$`, "i") }
//           });
//           if (unitDoc) {
//             excludedUnitsDocs.push(unitDoc._id);
//           }
//         }
//       }

//       // Parse compare price
//       let cleanComparePrice = null;
//       if (comparePrice && comparePrice.trim() !== "") {
//         cleanComparePrice = parseFloat(comparePrice.toString().replace(/[^\d.]/g, "")) || null;
//       }

//       const taxPercentages = cleanTaxable ? 10 : 0;

//       // ✅ Get Product Images from S3
//       console.log(`🔍 Fetching images for SKU: ${cleanSku}`);
//       const imagePaths = await getProductImagesPaths(cleanSku);
//       console.log(`📸 Found ${imagePaths.length} images for ${cleanSku}:`, imagePaths);

//       // Check if product exists
//       const existingProduct = await Product.findOne({ sku: cleanSku });

//       const productData = {
//         internalId: internalId || "",
//         sku: cleanSku,
//         ProductName: cleanProductName,
//         eachPrice: cleanEachPrice,
//         type: type || "Inventory Item",
//         primaryUnitsType: primaryUnitsType || "",
//         pricingGroup: pricingGroupDoc?._id,
//         sellingUOMUnit: sellingUOMUnit || "",
//         stockLevel: cleanStockLevel,
//         typesOfPacks: packsTypeDocs,
//         excludedUnitsOnStore: excludedUnitsDocs,
//         displayInWebsite: cleanDisplayInWebsite,
//         inactive: cleanInactive,
//         commerceCategoriesOne: categoryHierarchy.brand?._id,
//         commerceCategoriesTwo: categoryHierarchy.category?._id,
//         commerceCategoriesThree: categoryHierarchy.subCategory?._id,
//         commerceCategoriesFour: categoryHierarchy.subCategoryTwo?._id,
//         storeDescription: cleanStoreDescription,
//         pageTitle: cleanPageTitle,
//         eachBarcodes: eachBarcodes || "",
//         packBarcodes: packBarcodes || "",
//         images: imagePaths, // ✅ Now using the S3 image paths
//         path: cleanPath,
//         taxable: cleanTaxable,
//         taxPercentages: taxPercentages,
//         comparePrice: cleanComparePrice
//       };

//       if (existingProduct) {
//         // Update existing product
//         Object.assign(existingProduct, productData);
//         await existingProduct.save();
//         results.updated++;
//         console.log(`✓ Updated product: ${cleanSku} - ${cleanProductName} with ${imagePaths.length} images`);
//       } else {
//         // Create new product
//         await Product.create(productData);
//         results.created++;
//         console.log(`✓ Created product: ${cleanSku} - ${cleanProductName} with ${imagePaths.length} images`);
//       }

//       results.processed++;

//     } catch (error) {
//       results.errors++;
//       results.errorDetails.push({ 
//         row: rowIndex, 
//         sku: columns[1] || 'UNKNOWN',
//         error: error.message 
//       });
//       console.error(`❌ Fatal error in row ${rowIndex} (SKU: ${columns[1] || 'UNKNOWN'}):`, error.message);
//     }
//   }

//   console.log(`Worker ${chunkIndex} finished: ${results.processed} processed, ${results.created} created, ${results.updated} updated, ${results.errors} errors`);
//   return results;
// }

// // ✅ Run processing and return results to main thread
// processChunk(workerData)
//   .then(results => parentPort.postMessage(results))
//   .catch(error => {
//     console.error(`Worker ${workerData.chunkIndex} fatal error:`, error);
//     parentPort.postMessage({
//       chunkIndex: workerData.chunkIndex,
//       errors: 1,
//       errorDetails: [{ error: error.message }],
//       processed: 0,
//       created: 0,
//       updated: 0,
//       skipped: workerData.chunk?.length || 0
//     });
//   });



import { parentPort, workerData } from "worker_threads";
import mongoose from "mongoose";
import slugify from "slugify";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";

import Product from "../models/products.schema.js";
import PricingGroups from "../models/pricingGroups.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import PacksType from "../models/packsTypes.schema.js";

// ✅ AWS S3 Configuration with timeout
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
  maxAttempts: 2,
  requestTimeout: 3000 // 3 second timeout
});

// ✅ CACHING
const cache = {
  brands: new Map(),
  categories: new Map(),
  subCategories: new Map(),
  subCategoryTwos: new Map(),
  pricingGroups: new Map(),
  packTypes: new Map(),
  existingProducts: new Map(),
  s3Images: null // Will hold ALL S3 images as a Map
};

let mongoConnection = null;

async function connectDB() {
  if (!mongoose.connection.readyState) {
    const MONGO_URI = process.env.MONGO_DB_URI;
    mongoConnection = await mongoose.connect(MONGO_URI, {
      maxPoolSize: 10,
      minPoolSize: 2,
      socketTimeoutMS: 45000,
      serverSelectionTimeoutMS: 10000,
    });
    console.log(`Worker ${workerData.chunkIndex} DB connected`);
  }
  return mongoConnection;
}

async function cleanup() {
  try {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.close();
      console.log(`Worker ${workerData.chunkIndex} MongoDB closed`);
    }
  } catch (error) {
    console.error(`Worker ${workerData.chunkIndex} cleanup error:`, error);
  }
}

// ✅ CRITICAL OPTIMIZATION: Fetch ALL S3 images once at the start
async function fetchAllS3ImagesOnce() {
  if (cache.s3Images) return cache.s3Images; // Already fetched

  console.log(`Worker ${workerData.chunkIndex}: Fetching ALL S3 images (ONE-TIME OPERATION)...`);
  const imageMap = new Map();

  try {
    let continuationToken = null;
    let totalObjects = 0;

    // Paginate through ALL objects in product-images folder
    do {
      const command = new ListObjectsV2Command({
        Bucket: process.env.S3_BUCKET_NAME,
        Prefix: "product-images/",
        MaxKeys: 1000, // Get 1000 objects per request
        ContinuationToken: continuationToken
      });

      const response = await s3.send(command);
      const objects = response.Contents || [];
      totalObjects += objects.length;

      // Build a map: SKU -> [image1.jpg, image2.jpg, ...]
      for (const obj of objects) {
        const filename = obj.Key.replace("product-images/", "");
        if (!filename || filename === '') continue;

        const sku = filename.split('_')[0].toUpperCase(); // Extract SKU from filename

        if (!imageMap.has(sku)) {
          imageMap.set(sku, []);
        }
        imageMap.get(sku).push(filename);
      }

      continuationToken = response.IsTruncated ? response.NextContinuationToken : null;
    } while (continuationToken);

    console.log(`Worker ${workerData.chunkIndex}: ✅ Fetched ${totalObjects} S3 objects for ${imageMap.size} unique SKUs`);
    cache.s3Images = imageMap;
    return imageMap;

  } catch (err) {
    console.error(`Worker ${workerData.chunkIndex}: ❌ Error fetching S3 images:`, err.message);
    cache.s3Images = new Map(); // Empty map on error
    return cache.s3Images;
  }
}

// ✅ Get images from cache (instant lookup)
function getProductImagesFromCache(sku) {
  if (!cache.s3Images) return [];
  return cache.s3Images.get(sku.toUpperCase()) || [];
}

function parseCommaSeparatedValues(value) {
  if (!value || value.trim() === '') return [];
  const cleanValue = value.replace(/^"|"$/g, '').trim();
  return cleanValue.split(',').map(item => item.trim()).filter(item => item);
}

async function parsePackTypes(typesOfPacks) {
  const packsTypeDocs = [];
  if (!typesOfPacks || typesOfPacks.trim() === '') return packsTypeDocs;

  try {
    const packTypes = parseCommaSeparatedValues(typesOfPacks);

    for (const packName of packTypes) {
      if (packName.includes('<') || packName.includes('>') || packName.length > 100) continue;

      const cacheKey = packName.toLowerCase();
      if (cache.packTypes.has(cacheKey)) {
        packsTypeDocs.push(cache.packTypes.get(cacheKey));
        continue;
      }

      let packDoc = await PacksType.findOne({
        name: { $regex: new RegExp(`^${packName}$`, "i") }
      });

      if (!packDoc) {
        const quantityMatch = packName.match(/\d+/);
        const quantity = quantityMatch ? parseInt(quantityMatch[0]) : 1;
        const cleanPackName = packName.replace(/\s+/g, ' ').trim();
        packDoc = await PacksType.create({ name: cleanPackName, quantity });
      }

      cache.packTypes.set(cacheKey, packDoc._id);
      packsTypeDocs.push(packDoc._id);
    }
  } catch (error) {
    console.error("Error parsing pack types:", error);
  }

  return packsTypeDocs;
}

function parseCSVRow(row) {
  const columns = [];
  let currentColumn = "";
  let inQuotes = false;

  for (let i = 0; i < row.length; i++) {
    const char = row[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      columns.push(currentColumn.trim());
      currentColumn = "";
    } else {
      currentColumn += char;
    }
  }
  columns.push(currentColumn.trim());
  return columns;
}

function createSlug(name) {
  return slugify(name, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g });
}

function cleanTextField(text) {
  if (!text) return '';
  let cleanText = text.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  if (cleanText.length > 1000) cleanText = cleanText.substring(0, 1000) + '...';
  return cleanText;
}

function validateRowData(columns) {
  if (columns.length < 5) return { valid: false, reason: 'Not enough columns' };

  const sku = columns[1]?.trim();
  const productName = columns[2]?.trim();

  if (!sku || sku === '' || !productName || productName === '') {
    return { valid: false, reason: 'Missing SKU or Product Name' };
  }

  if (sku === 'Name' || sku === 'Product Description' || productName === 'Name') {
    return { valid: false, reason: 'Header row' };
  }

  return { valid: true };
}

// ✅ OPTIMIZED: Process category hierarchy with caching
async function processCategoryHierarchy(level1, level2, level3, level4) {
  const results = { brand: null, category: null, subCategory: null, subCategoryTwo: null };

  try {
    // Process Brand with caching
    const brandNames = parseCommaSeparatedValues(level1);
    if (brandNames.length > 0) {
      const brandName = brandNames[0];
      const brandKey = brandName.toLowerCase();

      if (cache.brands.has(brandKey)) {
        results.brand = cache.brands.get(brandKey);
      } else {
        results.brand = await Brand.findOne({ name: { $regex: new RegExp(`^${brandName}$`, "i") } });

        if (!results.brand) {
          try {
            results.brand = await Brand.create({ name: brandName, slug: createSlug(brandName) });
          } catch (error) {
            if (error.code === 11000) {
              results.brand = await Brand.findOne({ name: { $regex: new RegExp(`^${brandName}$`, "i") } });
            }
          }
        }

        if (results.brand) cache.brands.set(brandKey, results.brand);
      }
    }

    // Process Category with caching
    const categoryNames = parseCommaSeparatedValues(level2);
    if (categoryNames.length > 0 && results.brand) {
      const categoryName = categoryNames[0];
      const categoryKey = `${results.brand._id}_${categoryName.toLowerCase()}`;

      if (cache.categories.has(categoryKey)) {
        results.category = cache.categories.get(categoryKey);
      } else {
        results.category = await Category.findOne({
          name: { $regex: new RegExp(`^${categoryName}$`, "i") },
          brand: results.brand._id
        });

        if (!results.category) {
          try {
            const categorySlug = `${results.brand.slug}/${createSlug(categoryName)}`;
            results.category = await Category.create({
              name: categoryName,
              brand: results.brand._id,
              slug: categorySlug
            });
          } catch (error) {
            results.category = await Category.findOne({
              name: { $regex: new RegExp(`^${categoryName}$`, "i") },
              brand: results.brand._id
            });
          }
        }

        if (results.category) cache.categories.set(categoryKey, results.category);
      }
    }

    // Process SubCategory with caching
    const subCategoryNames = parseCommaSeparatedValues(level3);
    if (subCategoryNames.length > 0 && results.category) {
      const subCategoryName = subCategoryNames[0];
      const subCategoryKey = `${results.category._id}_${subCategoryName.toLowerCase()}`;

      if (cache.subCategories.has(subCategoryKey)) {
        results.subCategory = cache.subCategories.get(subCategoryKey);
      } else {
        results.subCategory = await SubCategory.findOne({
          name: { $regex: new RegExp(`^${subCategoryName}$`, "i") },
          category: results.category._id
        });

        if (!results.subCategory) {
          try {
            const subCategorySlug = `${results.category.slug}/${createSlug(subCategoryName)}`;
            results.subCategory = await SubCategory.create({
              name: subCategoryName,
              category: results.category._id,
              slug: subCategorySlug
            });
          } catch (error) {
            results.subCategory = await SubCategory.findOne({
              name: { $regex: new RegExp(`^${subCategoryName}$`, "i") },
              category: results.category._id
            });
          }
        }

        if (results.subCategory) cache.subCategories.set(subCategoryKey, results.subCategory);
      }
    }

    // Process SubCategoryTwo with caching
    const subCategoryTwoNames = parseCommaSeparatedValues(level4);
    if (subCategoryTwoNames.length > 0 && results.subCategory) {
      const subCategoryTwoName = subCategoryTwoNames[0];
      const subCategoryTwoKey = `${results.subCategory._id}_${subCategoryTwoName.toLowerCase()}`;

      if (cache.subCategoryTwos.has(subCategoryTwoKey)) {
        results.subCategoryTwo = cache.subCategoryTwos.get(subCategoryTwoKey);
      } else {
        results.subCategoryTwo = await SubCategoryTwo.findOne({
          name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") },
          subCategory: results.subCategory._id
        });

        if (!results.subCategoryTwo) {
          try {
            const subCategoryTwoSlug = `${results.subCategory.slug}/${createSlug(subCategoryTwoName)}`;
            results.subCategoryTwo = await SubCategoryTwo.create({
              name: subCategoryTwoName,
              subCategory: results.subCategory._id,
              slug: subCategoryTwoSlug
            });
          } catch (error) {
            // Try alternative field names
            const queries = [
              { name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") }, subCategory: results.subCategory._id },
              { name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") }, parentSubCategory: results.subCategory._id },
              { name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") }, category: results.subCategory._id }
            ];

            for (const query of queries) {
              results.subCategoryTwo = await SubCategoryTwo.findOne(query);
              if (results.subCategoryTwo) break;
            }
          }
        }

        if (results.subCategoryTwo) cache.subCategoryTwos.set(subCategoryTwoKey, results.subCategoryTwo);
      }
    }

  } catch (error) {
    console.error("Error in processCategoryHierarchy:", error.message);
  }

  return results;
}

// ✅ CRITICAL: Pre-load existing products to avoid repeated queries
async function preloadExistingProducts(skus) {
  console.log(`Worker ${workerData.chunkIndex}: Pre-loading ${skus.length} existing products...`);

  try {
    const existingProducts = await Product.find(
      { sku: { $in: skus } },
      { sku: 1, _id: 1 } // Only fetch SKU and ID
    ).lean();

    for (const product of existingProducts) {
      cache.existingProducts.set(product.sku, product._id);
    }

    console.log(`Worker ${workerData.chunkIndex}: ✅ Pre-loaded ${existingProducts.length} existing products`);
  } catch (error) {
    console.error(`Worker ${workerData.chunkIndex}: Error pre-loading products:`, error);
  }
}

async function processChunk(chunkData) {
  const { chunk, chunkIndex, totalChunks } = chunkData;

  console.log(`\n🚀 Worker ${chunkIndex} starting with ${chunk.length} rows`);

  const results = {
    chunkIndex,
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    errorDetails: []
  };

  // Connect to DB
  await connectDB();

  // ✅ STEP 1: Fetch ALL S3 images ONCE (this is the game-changer!)
  await fetchAllS3ImagesOnce();

  // ✅ STEP 2: Pre-load all existing products for this chunk
  const allSkus = chunk.map(row => {
    const columns = parseCSVRow(row);
    return columns[1]?.trim().toUpperCase();
  }).filter(Boolean);

  await preloadExistingProducts(allSkus);

  // ✅ STEP 3: Prepare bulk operations
  const bulkOps = [];
  const BULK_BATCH_SIZE = 100; // Process 100 products at a time

  console.log(`Worker ${chunkIndex}: Processing ${chunk.length} rows...`);

  for (const [rowIndex, row] of chunk.entries()) {
    let columns = [];

    try {
      columns = parseCSVRow(row);

      const validation = validateRowData(columns);
      if (!validation.valid) {
        results.skipped++;
        continue;
      }

      const internalId = columns[0];
      const sku = columns[1];
      const productName = columns[2];
      const eachPrice = columns[3];
      const type = columns[4];
      const primaryUnitsType = columns[5];
      const sellingUOMUnit = columns[6];
      const stockLevel = columns[7];
      const typesOfPacks = columns[8];

      // Process Default Pack Type  
      let defaultPackTypeId = null;
      const defaultPackTypeName = columns[9]?.trim();

      if (defaultPackTypeName && defaultPackTypeName !== '') {
        const cacheKey = defaultPackTypeName.toLowerCase();
        if (cache.packTypes.has(cacheKey)) {
          defaultPackTypeId = cache.packTypes.get(cacheKey);
        } else {
          try {
            const packDoc = await PacksType.findOne({
              name: { $regex: new RegExp(`^${defaultPackTypeName}$`, "i") }
            });

            if (packDoc) {
              cache.packTypes.set(cacheKey, packDoc._id);
              defaultPackTypeId = packDoc._id;
            } else {
              // Optional: Create if not exists? For now, we only link if exists as per request "fetch it by the name"
              // If creation is desired, it can be added here similar to parsePackTypes
              console.log(`⚠️ Default Pack Type not found: ${defaultPackTypeName}`);
            }
          } catch (error) {
            console.error(`Error looking up default pack type ${defaultPackTypeName}:`, error.message);
          }
        }
      }

      const excludedUnitsOnStore = columns[10];
      const pricingGroupName = columns[11];
      const displayInWebsite = columns[12];
      const inactive = columns[13];
      const commerceLevel1 = columns[14];
      const commerceLevel2 = columns[15];
      const commerceLevel3 = columns[16];
      const commerceLevel4 = columns[17];
      const storeDescription = columns[18];
      const pageTitle = columns[19];
      const eachBarcodes = columns[20];
      const packBarcodes = columns[21];
      const taxable = columns[22];
      const comparePrice = columns[23];

      if (!sku || !productName || sku.trim() === '' || productName.trim() === '') {
        results.skipped++;
        continue;
      }

      const cleanSku = sku.trim().toUpperCase();
      const cleanProductName = cleanTextField(productName);
      const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
      const cleanStockLevel = parseInt(stockLevel) || 0;
      const cleanInactive = inactive?.toLowerCase() === "yes";
      const cleanDisplayInWebsite = displayInWebsite?.toLowerCase() === "yes";
      const cleanTaxable = taxable?.toLowerCase() === "taxable";
      const cleanPath = createSlug(cleanProductName);
      const cleanStoreDescription = cleanTextField(storeDescription);
      const cleanPageTitle = cleanTextField(pageTitle);

      // Process Category Hierarchy (with caching)
      const categoryHierarchy = await processCategoryHierarchy(
        commerceLevel1, commerceLevel2, commerceLevel3, commerceLevel4
      );

      // Process Pricing Group (with caching)
      let pricingGroupDoc = null;
      if (pricingGroupName && pricingGroupName.trim() !== '') {
        const pricingKey = pricingGroupName.trim().toLowerCase();

        if (cache.pricingGroups.has(pricingKey)) {
          pricingGroupDoc = cache.pricingGroups.get(pricingKey);
        } else {
          pricingGroupDoc = await PricingGroups.findOne({
            name: { $regex: new RegExp(pricingGroupName.trim(), "i") }
          });
          if (!pricingGroupDoc) {
            try {
              pricingGroupDoc = await PricingGroups.create({
                name: pricingGroupName.trim(),
                slug: createSlug(pricingGroupName)
              });
            } catch (error) {
              // Ignore
            }
          }

          if (pricingGroupDoc) cache.pricingGroups.set(pricingKey, pricingGroupDoc);
        }
      }

      // Process Pack Types
      const packsTypeDocs = await parsePackTypes(typesOfPacks);

      // Process Excluded Units
      const excludedUnitsDocs = [];
      if (excludedUnitsOnStore && excludedUnitsOnStore.trim() !== '') {
        const units = parseCommaSeparatedValues(excludedUnitsOnStore);
        for (const unitName of units) {
          const cacheKey = unitName.toLowerCase();
          if (cache.packTypes.has(cacheKey)) {
            excludedUnitsDocs.push(cache.packTypes.get(cacheKey));
          } else {
            const unitDoc = await PacksType.findOne({
              name: { $regex: new RegExp(`^${unitName}$`, "i") }
            });
            if (unitDoc) {
              cache.packTypes.set(cacheKey, unitDoc._id);
              excludedUnitsDocs.push(unitDoc._id);
            }
          }
        }
      }

      let cleanComparePrice = null;
      if (comparePrice && comparePrice.trim() !== "") {
        cleanComparePrice = parseFloat(comparePrice.toString().replace(/[^\d.]/g, "")) || null;
      }

      const taxPercentages = cleanTaxable ? 10 : 0;

      // ✅ Get images from CACHE (instant - no S3 API call!)
      const imagePaths = getProductImagesFromCache(cleanSku);

      const productData = {
        internalId: internalId || "",
        sku: cleanSku,
        ProductName: cleanProductName,
        eachPrice: cleanEachPrice,
        type: type || "Inventory Item",
        primaryUnitsType: primaryUnitsType || "",
        pricingGroup: pricingGroupDoc?._id,
        sellingUOMUnit: sellingUOMUnit || "",
        stockLevel: cleanStockLevel,
        typesOfPacks: packsTypeDocs,
        excludedUnitsOnStore: excludedUnitsDocs,
        displayInWebsite: cleanDisplayInWebsite,
        inactive: cleanInactive,
        commerceCategoriesOne: categoryHierarchy.brand?._id
          ? [categoryHierarchy.brand._id]
          : [],

        commerceCategoriesTwo: categoryHierarchy.category?._id
          ? [categoryHierarchy.category._id]
          : [],

        commerceCategoriesThree: categoryHierarchy.subCategory?._id
          ? [categoryHierarchy.subCategory._id]
          : [],

        commerceCategoriesFour: categoryHierarchy.subCategoryTwo?._id
          ? [categoryHierarchy.subCategoryTwo._id]
          : [],

        storeDescription: cleanStoreDescription,
        pageTitle: cleanPageTitle,
        eachBarcodes: eachBarcodes || "",
        packBarcodes: packBarcodes || "",
        images: imagePaths, // ✅ From cache - instant!
        path: cleanPath,
        taxable: cleanTaxable,
        taxPercentages: taxPercentages,
        comparePrice: cleanComparePrice,
        defaultPackType: defaultPackTypeId
      };

      // ✅ Check if product exists (from cache)
      const existsInDB = cache.existingProducts.has(cleanSku);

      if (existsInDB) {
        // Update operation
        bulkOps.push({
          updateOne: {
            filter: { sku: cleanSku },
            update: { $set: productData },
            upsert: false
          }
        });
        results.updated++;
      } else {
        // Insert operation
        bulkOps.push({
          insertOne: {
            document: productData
          }
        });
        results.created++;
      }

      results.processed++;

      // ✅ Execute bulk operations in batches
      if (bulkOps.length >= BULK_BATCH_SIZE) {
        try {
          await Product.bulkWrite(bulkOps, { ordered: false });
          console.log(`Worker ${chunkIndex}: Saved batch of ${bulkOps.length} products (${results.processed}/${chunk.length})`);
          bulkOps.length = 0; // Clear array
        } catch (error) {
          console.error(`Worker ${chunkIndex}: Bulk write error:`, error.message);
          results.errors += bulkOps.length;
          bulkOps.length = 0;
        }
      }

    } catch (error) {
      results.errors++;
      results.errorDetails.push({
        row: rowIndex,
        sku: columns[1] || 'UNKNOWN',
        error: error.message
      });
    }
  }

  // ✅ Execute remaining bulk operations
  if (bulkOps.length > 0) {
    try {
      await Product.bulkWrite(bulkOps, { ordered: false });
      console.log(`Worker ${chunkIndex}: Saved final batch of ${bulkOps.length} products`);
    } catch (error) {
      console.error(`Worker ${chunkIndex}: Final bulk write error:`, error.message);
      results.errors += bulkOps.length;
    }
  }

  console.log(`\n✅ Worker ${chunkIndex} COMPLETED: ${results.processed} processed, ${results.created} created, ${results.updated} updated, ${results.errors} errors`);

  await cleanup();

  return results;
}

// ✅ Run processing
processChunk(workerData)
  .then(async (results) => {
    await cleanup();
    parentPort.postMessage(results);
  })
  .catch(async (error) => {
    console.error(`Worker ${workerData.chunkIndex} fatal error:`, error);
    await cleanup();
    parentPort.postMessage({
      chunkIndex: workerData.chunkIndex,
      errors: 1,
      errorDetails: [{ error: error.message }],
      processed: 0,
      created: 0,
      updated: 0,
      skipped: workerData.chunk?.length || 0
    });
  });