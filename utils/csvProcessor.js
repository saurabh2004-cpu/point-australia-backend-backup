import { Worker } from "worker_threads";
import path from "path";
import os from "os";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class CSVProcessor {
    constructor() {
        this.numWorkers = Math.max(1, os.cpus().length - 1);
        console.log(`CSVProcessor initialized with workers: ${this.numWorkers}`);
    }

    splitCSV(filePath) {
        console.log("=== STARTING PROCESS FILE ===");
        console.log("Current file directory (__dirname):", __dirname);
        console.log("Current working directory:", process.cwd());

        const fileData = fs.readFileSync(filePath, "utf8");
        const lines = fileData.split(/\r?\n/);
        console.log("Total lines in file:", lines.length);

        // Skip header rows (first 3 lines)
        const header = lines[0];
        const dataRows = lines.slice(3).filter(row => row.trim() && !row.startsWith(',,,'));
        console.log("Data rows after filtering:", dataRows.length);

        const workersCount = this.numWorkers;
        const chunkSize = Math.ceil(dataRows.length / workersCount);

        const chunks = [];
        for (let i = 0; i < dataRows.length; i += chunkSize) {
            chunks.push(dataRows.slice(i, i + chunkSize));
        }

        console.log(`Split ${dataRows.length} rows into ${chunks.length} chunks`);
        return { header, chunks };
    }

    async processFile(filePath) {
        const { chunks } = this.splitCSV(filePath);
        const workerPath = path.resolve(__dirname, "../workers/products-csv-worker.js");

        console.log("Worker path:", workerPath);

        if (!fs.existsSync(workerPath)) {
            throw new Error(`❌ Worker file not found at path: ${workerPath}`);
        }

        const results = [];
        const errors = [];
        
        const promises = chunks.map((chunk, index) => {
            return new Promise((resolve, reject) => {
                const worker = new Worker(workerPath, {
                    workerData: { 
                        chunk, 
                        chunkIndex: index,
                        totalChunks: chunks.length 
                    },
                });

                worker.on("message", (msg) => {
                    console.log(`Worker ${index} finished: ${msg.processed} processed, ${msg.created} created, ${msg.updated} updated, ${msg.errors} errors`);
                    results.push(msg);
                    
                    // Collect errors
                    if (msg.errorDetails && msg.errorDetails.length > 0) {
                        errors.push(...msg.errorDetails.map(err => ({
                            ...err,
                            chunk: index
                        })));
                    }
                    
                    resolve(msg);
                });

                worker.on("error", (err) => {
                    console.error(`Worker ${index} error:`, err);
                    errors.push({
                        chunk: index,
                        error: err.message,
                        type: 'worker_error'
                    });
                    reject(err);
                });

                worker.on("exit", (code) => {
                    if (code !== 0) {
                        console.error(`Worker ${index} exited with code ${code}`);
                        errors.push({
                            chunk: index,
                            error: `Worker exited with code ${code}`,
                            type: 'worker_exit'
                        });
                    }
                });
            });
        });

        await Promise.allSettled(promises);
        
        // Calculate totals
        const totals = {
            totalProcessed: 0,
            totalCreated: 0,
            totalUpdated: 0,
            totalSkipped: 0,
            totalErrors: 0,
            chunksProcessed: results.length,
            errors: errors
        };

        results.forEach(result => {
            totals.totalProcessed += result.processed || 0;
            totals.totalCreated += result.created || 0;
            totals.totalUpdated += result.updated || 0;
            totals.totalSkipped += result.skipped || 0;
            totals.totalErrors += result.errors || 0;
        });

        console.log("=== IMPORT SUMMARY ===");
        console.log(`Chunks processed: ${totals.chunksProcessed}`);
        console.log(`Total rows processed: ${totals.totalProcessed}`);
        console.log(`Products created: ${totals.totalCreated}`);
        console.log(`Products updated: ${totals.totalUpdated}`);
        console.log(`Rows skipped: ${totals.totalSkipped}`);
        console.log(`Errors: ${totals.totalErrors}`);
        
        if (totals.errors.length > 0) {
            console.log("=== ERROR DETAILS ===");
            totals.errors.forEach(err => {
                console.log(`Chunk ${err.chunk}, Row ${err.row || 'N/A'}, SKU: ${err.sku || 'N/A'}, Error: ${err.error}`);
            });
        }

        return totals;
    }
}

export default CSVProcessor;