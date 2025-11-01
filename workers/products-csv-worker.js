import { parentPort, workerData } from "worker_threads";
import mongoose from "mongoose";
import slugify from "slugify";

import Product from "../models/products.schema.js";
import PricingGroups from "../models/pricingGroups.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import PacksType from "../models/packsTypes.schema.js";

// ✅ Connect to MongoDB
if (!mongoose.connection.readyState) {
  const MONGO_URI = process.env.MONGO_DB_URI;
  mongoose.connect(MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  }).then(() => {
    console.log("Worker DB connected successfully");
  }).catch(err => {
    console.error("Worker DB connection error:", err);
  });
}

// Helper function to handle comma-separated values
function parseCommaSeparatedValues(value) {
  if (!value || value.trim() === '') return [];
  
  // Remove quotes and split by comma
  const cleanValue = value.replace(/^"|"$/g, '').trim();
  return cleanValue.split(',').map(item => item.trim()).filter(item => item);
}

async function parsePackTypes(typesOfPacks) {
  const packsTypeDocs = [];
  if (!typesOfPacks || typesOfPacks.trim() === '') return packsTypeDocs;

  try {
    const packTypes = parseCommaSeparatedValues(typesOfPacks);
    
    console.log(`Processing pack types: ${packTypes.join(', ')}`);

    for (const packName of packTypes) {
      // Skip if packName contains HTML or looks like description
      if (packName.includes('<') || packName.includes('>') || packName.length > 100) {
        console.log(`Skipping invalid pack type: ${packName.substring(0, 50)}...`);
        continue;
      }

      let packDoc = await PacksType.findOne({
        name: { $regex: new RegExp(`^${packName}$`, "i") }
      });

      if (!packDoc) {
        // Extract quantity from pack name (e.g., "Carton of 12" -> 12)
        const quantityMatch = packName.match(/\d+/);
        const quantity = quantityMatch ? parseInt(quantityMatch[0]) : 1;

        // Clean pack name
        const cleanPackName = packName.replace(/\s+/g, ' ').trim();

        packDoc = await PacksType.create({
          name: cleanPackName,
          quantity: quantity
        });
        console.log(`✓ Created new pack type: ${cleanPackName} (quantity: ${quantity})`);
      }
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

// Helper function to create proper slugs
function createSlug(name) {
  return slugify(name, { lower: true, strict: true, remove: /[*+~.()'"!:@]/g });
}

// Function to clean text fields from HTML and extra spaces
function cleanTextField(text) {
  if (!text) return '';
  
  // Remove HTML tags
  let cleanText = text.replace(/<[^>]*>/g, '');
  // Remove extra spaces
  cleanText = cleanText.replace(/\s+/g, ' ').trim();
  // Limit length to prevent database issues
  if (cleanText.length > 1000) {
    cleanText = cleanText.substring(0, 1000) + '...';
  }
  
  return cleanText;
}

async function processCategoryHierarchy(level1, level2, level3, level4) {
  const results = {
    brand: null,
    category: null,
    subCategory: null,
    subCategoryTwo: null
  };

  // Process Brands (Level 1 - comma separated)
  const brandNames = parseCommaSeparatedValues(level1);
  if (brandNames.length > 0) {
    // Use the first brand for now (you might want to handle multiple brands differently)
    const brandName = brandNames[0];
    results.brand = await Brand.findOne({
      name: { $regex: new RegExp(`^${brandName}$`, "i") }
    });

    if (!results.brand) {
      const brandSlug = createSlug(brandName);
      results.brand = await Brand.create({
        name: brandName,
        slug: brandSlug
      });
      console.log(`✓ Created brand: ${brandName}`);
    }
  }

  // Process Categories (Level 2 - comma separated)
  const categoryNames = parseCommaSeparatedValues(level2);
  if (categoryNames.length > 0 && results.brand) {
    const categoryName = categoryNames[0];
    const categorySlug = `${results.brand.slug}/${createSlug(categoryName)}`;

    results.category = await Category.findOne({
      name: { $regex: new RegExp(`^${categoryName}$`, "i") },
      brand: results.brand._id
    });

    if (!results.category) {
      results.category = await Category.create({
        name: categoryName,
        brand: results.brand._id,
        slug: categorySlug
      });
      console.log(`✓ Created category: ${categoryName} for brand: ${results.brand.name}`);
    }
  }

  // Process SubCategories (Level 3 - comma separated)
  const subCategoryNames = parseCommaSeparatedValues(level3);
  if (subCategoryNames.length > 0 && results.category) {
    const subCategoryName = subCategoryNames[0];
    const subCategorySlug = `${results.category.slug}/${createSlug(subCategoryName)}`;

    results.subCategory = await SubCategory.findOne({
      name: { $regex: new RegExp(`^${subCategoryName}$`, "i") },
      category: results.category._id
    });

    if (!results.subCategory) {
      results.subCategory = await SubCategory.create({
        name: subCategoryName,
        category: results.category._id,
        slug: subCategorySlug
      });
      console.log(`✓ Created subcategory: ${subCategoryName}`);
    }
  }

  // Process SubCategoryTwo (Level 4 - comma separated)
  const subCategoryTwoNames = parseCommaSeparatedValues(level4);
  if (subCategoryTwoNames.length > 0 && results.subCategory) {
    const subCategoryTwoName = subCategoryTwoNames[0];
    const subCategoryTwoSlug = `${results.subCategory.slug}/${createSlug(subCategoryTwoName)}`;

    results.subCategoryTwo = await SubCategoryTwo.findOne({
      name: { $regex: new RegExp(`^${subCategoryTwoName}$`, "i") },
      subCategory: results.subCategory._id
    });

    if (!results.subCategoryTwo) {
      results.subCategoryTwo = await SubCategoryTwo.create({
        name: subCategoryTwoName,
        subCategory: results.subCategory._id,
        slug: subCategoryTwoSlug
      });
      console.log(`✓ Created subcategory two: ${subCategoryTwoName}`);
    }
  }

  return results;
}

async function processChunk(chunkData) {
  const { chunk, chunkIndex, totalChunks } = chunkData;

  console.log(`Worker ${chunkIndex} starting with ${chunk.length} rows`);

  const results = {
    chunkIndex,
    processed: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    errorDetails: []
  };

  for (const [rowIndex, row] of chunk.entries()) {
    let columns = [];
    
    try {
      columns = parseCSVRow(row);
      
      // Skip if not enough columns or header row
      if (columns.length < 5 || !columns[2] || columns[2] === "Name" || columns[2] === "Product Description") {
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
      const excludedUnitsOnStore = columns[9];
      const pricingGroupName = columns[10];
      const displayInWebsite = columns[11];
      const inactive = columns[12];
      const commerceLevel1 = columns[13];
      const commerceLevel2 = columns[14];
      const commerceLevel3 = columns[15];
      const commerceLevel4 = columns[16];
      const storeDescription = columns[17];
      const pageTitle = columns[18];
      const eachBarcodes = columns[19];
      const packBarcodes = columns[20];
      const taxable = columns[21];
      const comparePrice = columns[22];

      // Validate required fields
      if (!sku || !productName || sku.trim() === '' || productName.trim() === '') {
        results.skipped++;
        results.errorDetails.push({
          row: rowIndex,
          sku: sku || 'MISSING',
          error: 'Missing SKU or Product Name'
        });
        continue;
      }

      const cleanSku = sku.trim().toUpperCase();
      const cleanProductName = cleanTextField(productName);
      
      // Parse numeric values safely
      const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
      const cleanStockLevel = parseInt(stockLevel) || 0;
      const cleanInactive = inactive?.toLowerCase() === "yes";
      const cleanDisplayInWebsite = displayInWebsite?.toLowerCase() === "yes";
      const cleanTaxable = taxable?.toLowerCase() === "taxable";

      const cleanPath = createSlug(cleanProductName);

      // Clean text fields
      const cleanStoreDescription = cleanTextField(storeDescription);
      const cleanPageTitle = cleanTextField(pageTitle);

      // Process Pricing Group
      let pricingGroupDoc = null;
      if (pricingGroupName && pricingGroupName.trim() !== '') {
        pricingGroupDoc = await PricingGroups.findOne({
          name: { $regex: new RegExp(pricingGroupName.trim(), "i") }
        });
        if (!pricingGroupDoc) {
          pricingGroupDoc = await PricingGroups.create({
            name: pricingGroupName.trim(),
            slug: createSlug(pricingGroupName)
          });
        }
      }

      // Process Category Hierarchy
      const categoryHierarchy = await processCategoryHierarchy(
        commerceLevel1, 
        commerceLevel2, 
        commerceLevel3, 
        commerceLevel4
      );

      // Process Pack Types
      const packsTypeDocs = await parsePackTypes(typesOfPacks);

      // Process Excluded Units
      const excludedUnitsDocs = [];
      if (excludedUnitsOnStore && excludedUnitsOnStore.trim() !== '') {
        const units = parseCommaSeparatedValues(excludedUnitsOnStore);
        for (const unitName of units) {
          const unitDoc = await PacksType.findOne({
            name: { $regex: new RegExp(`^${unitName}$`, "i") }
          });
          if (unitDoc) {
            excludedUnitsDocs.push(unitDoc._id);
          }
        }
      }

      // Parse compare price
      let cleanComparePrice = null;
      if (comparePrice && comparePrice.trim() !== "") {
        cleanComparePrice = parseFloat(comparePrice.toString().replace(/[^\d.]/g, "")) || null;
      }

      const taxPercentages = cleanTaxable ? 10 : 0;

      // Check if product exists
      const existingProduct = await Product.findOne({ sku: cleanSku });
      const imagePaths = [];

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
        commerceCategoriesOne: categoryHierarchy.brand?._id,
        commerceCategoriesTwo: categoryHierarchy.category?._id,
        commerceCategoriesThree: categoryHierarchy.subCategory?._id,
        commerceCategoriesFour: categoryHierarchy.subCategoryTwo?._id,
        storeDescription: cleanStoreDescription,
        pageTitle: cleanPageTitle,
        eachBarcodes: eachBarcodes || "",
        packBarcodes: packBarcodes || "",
        images: imagePaths,
        path: cleanPath,
        taxable: cleanTaxable,
        taxPercentages: taxPercentages,
        comparePrice: cleanComparePrice
      };

      if (existingProduct) {
        // Update existing product
        Object.assign(existingProduct, productData);
        await existingProduct.save();
        results.updated++;
        console.log(`✓ Updated product: ${cleanSku} - ${cleanProductName}`);
      } else {
        // Create new product
        await Product.create(productData);
        results.created++;
        console.log(`✓ Created product: ${cleanSku} - ${cleanProductName}`);
      }

      results.processed++;

    } catch (error) {
      results.errors++;
      results.errorDetails.push({ 
        row: rowIndex, 
        sku: columns[1] || 'UNKNOWN',
        error: error.message 
      });
      console.error(`❌ Error in row ${rowIndex} (SKU: ${columns[1] || 'UNKNOWN'}):`, error.message);
    }
  }

  console.log(`Worker ${chunkIndex} finished: ${results.processed} processed, ${results.created} created, ${results.updated} updated, ${results.errors} errors`);
  return results;
}

// ✅ Run processing and return results to main thread
processChunk(workerData)
  .then(results => parentPort.postMessage(results))
  .catch(error => {
    console.error(`Worker ${workerData.chunkIndex} fatal error:`, error);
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