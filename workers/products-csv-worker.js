import { parentPort, workerData } from "worker_threads";
import mongoose from "mongoose";

import Product from "../models/products.schema.js";
import PricingGroups from "../models/pricingGroups.schema.js";
import Brand from "../models/brand.schema.js";
import Category from "../models/category.schema.js";
import SubCategory from "../models/subCategory.schema.js";
import SubCategoryTwo from "../models/subCategoryTwo.schema.js";
import PacksType from "../models/packsTypes.schema.js";

// ✅ Connect to MongoDB (each worker runs in its own thread)
if (!mongoose.connection.readyState) {
  const MONGO_URI = process.env.MONGO_DB_URI ;
  mongoose.connect(MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  }).then(() => {
    console.log("Worker DB connected successfully");
  }).catch(err => {
    console.error("Worker DB connection error:", err);
  });
}

async function parsePackTypes(typesOfPacks) {
  const packsTypeDocs = [];
  if (!typesOfPacks) return packsTypeDocs;

  try {
    const cleanTypes = typesOfPacks.replace(/^"|"$/g, '');
    const packTypes = cleanTypes.split(',').map(p => p.trim()).filter(p => p);

    for (const packName of packTypes) {
      let packDoc = await PacksType.findOne({
        name: { $regex: new RegExp(`^${packName}$`, "i") }
      });

      if (!packDoc) {
        const quantityMatch = packName.match(/\d+/);
        const quantity = quantityMatch ? parseInt(quantityMatch[0]) : 1;

        packDoc = await PacksType.create({
          name: packName,
          quantity
        });
        console.log(`Created new pack type: ${packName}`);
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

async function processChunk(chunkData) {
  const { chunk, chunkIndex } = chunkData;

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
    try {
      const columns = parseCSVRow(row);
      if (columns.length < 5 || !columns[2] || columns[2] === "Name") {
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

      if (!sku || !productName) {
        results.skipped++;
        continue;
      }

      const cleanSku = sku.trim().toUpperCase();
      const cleanProductName = productName.trim();
      const cleanEachPrice = parseFloat(eachPrice?.toString().replace(/[^\d.]/g, "")) || 0;
      const cleanStockLevel = parseInt(stockLevel) || 0;
      const cleanInactive = inactive?.toLowerCase() === "yes";
      const cleanDisplayInWebsite = displayInWebsite?.toLowerCase() === "yes";
      const cleanTaxable = taxable?.toLowerCase() === "taxable";

      const cleanPath = cleanProductName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

      let pricingGroupDoc = null;
      if (pricingGroupName) {
        pricingGroupDoc = await PricingGroups.findOne({
          name: { $regex: new RegExp(pricingGroupName.trim(), "i") }
        });
        if (!pricingGroupDoc) {
          pricingGroupDoc = await PricingGroups.create({
            name: pricingGroupName.trim(),
            slug: pricingGroupName.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          });
        }
      }

      let brandDoc = null;
      if (commerceLevel1) {
        brandDoc = await Brand.findOne({
          name: { $regex: new RegExp(commerceLevel1.trim(), "i") }
        });
        if (!brandDoc) {
          brandDoc = await Brand.create({
            name: commerceLevel1.trim(),
            slug: commerceLevel1.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          });
        }
      }

      let categoryDoc = null;
      if (commerceLevel2) {
        categoryDoc = await Category.findOne({
          name: { $regex: new RegExp(commerceLevel2.trim(), "i") }
        });
        if (!categoryDoc) {
          categoryDoc = await Category.create({
            name: commerceLevel2.trim(),
            slug: commerceLevel2.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          });
        }
      }

      let subCategoryDoc = null;
      if (commerceLevel3) {
        subCategoryDoc = await SubCategory.findOne({
          name: { $regex: new RegExp(commerceLevel3.trim(), "i") }
        });
        if (!subCategoryDoc) {
          subCategoryDoc = await SubCategory.create({
            name: commerceLevel3.trim(),
            slug: commerceLevel3.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          });
        }
      }

      let subCategoryTwoDoc = null;
      if (commerceLevel4) {
        subCategoryTwoDoc = await SubCategoryTwo.findOne({
          name: { $regex: new RegExp(commerceLevel4.trim(), "i") }
        });
        if (!subCategoryTwoDoc) {
          subCategoryTwoDoc = await SubCategoryTwo.create({
            name: commerceLevel4.trim(),
            slug: commerceLevel4.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          });
        }
      }

      const packsTypeDocs = await parsePackTypes(typesOfPacks);

      const excludedUnitsDocs = [];
      if (excludedUnitsOnStore) {
        const units = excludedUnitsOnStore.split(",").map(u => u.trim()).filter(u => u);
        for (const unitName of units) {
          const unitDoc = await PacksType.findOne({
            name: { $regex: new RegExp(unitName, "i") }
          });
          if (!unitDoc) {
            const newUnitDoc = await PacksType.create({
              name: unitName,
              quantity: unitName
            });
            excludedUnitsDocs.push(newUnitDoc._id);
          } else {
            excludedUnitsDocs.push(unitDoc._id);
          }
        }
      }

      let cleanComparePrice = null;
      if (comparePrice && comparePrice.trim() !== "") {
        cleanComparePrice = parseFloat(comparePrice.toString().replace(/[^\d.]/g, "")) || null;
      }

      const taxPercentages = cleanTaxable ? 10 : 0;

      const existingProduct = await Product.findOne({ sku: cleanSku });
      const imagePaths = []; // you can fill later

      if (existingProduct) {
        existingProduct.internalId = internalId || "";
        existingProduct.ProductName = cleanProductName;
        existingProduct.eachPrice = cleanEachPrice;
        existingProduct.type = type || "Inventory Item";
        existingProduct.primaryUnitsType = primaryUnitsType || "";
        existingProduct.pricingGroup = pricingGroupDoc?._id;
        existingProduct.sellingUOMUnit = sellingUOMUnit || "";
        existingProduct.stockLevel = cleanStockLevel;
        existingProduct.typesOfPacks = packsTypeDocs;
        existingProduct.excludedUnitsOnStore = excludedUnitsDocs;
        existingProduct.displayInWebsite = cleanDisplayInWebsite;
        existingProduct.inactive = cleanInactive;
        existingProduct.commerceCategoriesOne = brandDoc?._id;
        existingProduct.commerceCategoriesTwo = categoryDoc?._id;
        existingProduct.commerceCategoriesThree = subCategoryDoc?._id;
        existingProduct.commerceCategoriesFour = subCategoryTwoDoc?._id;
        existingProduct.storeDescription = storeDescription || "";
        existingProduct.pageTitle = pageTitle || "";
        existingProduct.eachBarcodes = eachBarcodes || "";
        existingProduct.packBarcodes = packBarcodes || "";
        existingProduct.images = imagePaths;
        existingProduct.path = cleanPath;
        existingProduct.taxable = cleanTaxable;
        existingProduct.taxPercentages = taxPercentages;
        existingProduct.comparePrice = cleanComparePrice;
        await existingProduct.save();
        results.updated++;
      } else {
        await Product.create({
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
          commerceCategoriesOne: brandDoc?._id,
          commerceCategoriesTwo: categoryDoc?._id,
          commerceCategoriesThree: subCategoryDoc?._id,
          commerceCategoriesFour: subCategoryTwoDoc?._id,
          storeDescription: storeDescription || "",
          pageTitle: pageTitle || "",
          eachBarcodes: eachBarcodes || "",
          packBarcodes: packBarcodes || "",
          images: imagePaths,
          path: cleanPath,
          taxable: cleanTaxable,
          taxPercentages: taxPercentages,
          comparePrice: cleanComparePrice
        });
        results.created++;
      }

      results.processed++;
    } catch (error) {
      results.errors++;
      results.errorDetails.push({ row: rowIndex, error: error.message });
    }
  }

  return results;
}

// ✅ Run processing and return results to main thread
processChunk(workerData)
  .then(results => parentPort.postMessage(results))
  .catch(error => {
    parentPort.postMessage({
      chunkIndex: workerData.chunkIndex,
      errors: 1,
      errorDetails: [{ error: error.message }],
      processed: 0,
      created: 0,
      updated: 0,
      skipped: workerData.chunk.length
    });
  });
